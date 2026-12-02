/* ------------------------------------------------------------------------ */
/* The client app, part 4: the client's own photos.                         */
/*                                                                          */
/* A photo a client adds in the app, for an offer or a shop product. Each   */
/* has a description (its alternative text on the site) and the client's    */
/* confirmation, kept as written with who gave it and when: "I have the     */
/* right to use this photo, and the people in it agreed".                   */
/*                                                                          */
/* Files live in the private bucket "client-photos" at                      */
/* {studio}/{client}/{photo}.{ext}. Only the server's service role stores   */
/* and reads them, after checking the file's bytes. As everywhere in the    */
/* client app, a request names no client: the functions take the session    */
/* token and find the client themselves.                                    */
/* ------------------------------------------------------------------------ */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('client-photos', 'client-photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table public.client_photos (
  id uuid primary key,
  studio_id uuid not null,
  client_id uuid not null,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size int not null check (byte_size between 1 and 3145728),
  width int not null check (width between 200 and 2560),
  height int not null check (height between 200 and 2560),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  -- What the photo shows, in the client's words and language.
  description text not null check (char_length(description) between 1 and 160 and description !~ '[<>[:cntrl:]]'),
  -- The confirmation the client ticked, word for word as it was shown to them.
  consent text not null check (char_length(consent) between 10 and 400),
  -- Who ticked it: {"kind":"client","userId":…,"email":…,"role":…}.
  consented_by jsonb not null check (jsonb_typeof(consented_by) = 'object'),
  consented_at timestamptz not null default now(),
  uploaded_by uuid references public.client_users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade
);
create index client_photos_client on public.client_photos (client_id, created_at desc);

revoke all on public.client_photos from public, anon, authenticated, service_role;
grant select on public.client_photos to authenticated;
alter table public.client_photos enable row level security;
create policy "members read" on public.client_photos for select to authenticated using (private.is_member(studio_id));

/*
 * A signed-in client user adds a photo the server has checked: its measured
 * type and size, its description and the confirmation. Returns where the
 * server is to store the file. Raises 42501 not signed in, 22023 something
 * is missing or not right (the code in the detail), 54000 the day's limit
 * of 30 photos. Service role only.
 */
create function public.client_add_photo(p_token text, p_photo jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_id uuid;
  v_type text := p_photo ->> 'mimeType';
  v_description text := p_photo ->> 'description';
  v_consent text := p_photo ->> 'consent';
  v_path text;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_photo) is distinct from 'object' or coalesce(p_photo ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'The photo is not right.' using errcode = '22023', detail = 'shape';
  end if;
  v_id := (p_photo ->> 'id')::uuid;
  -- The confirmation is a tick and the words it stood beside. Without both there is no photo.
  if p_photo -> 'agreed' is distinct from 'true'::jsonb or v_consent is null or char_length(v_consent) not between 10 and 400 then
    raise exception 'The photo needs your confirmation.' using errcode = '22023', detail = 'consent';
  end if;
  if v_description is null or v_description <> btrim(v_description) or char_length(v_description) not between 1 and 160 then
    raise exception 'The photo needs a short description.' using errcode = '22023', detail = 'description';
  end if;
  if v_description ~ '[<>[:cntrl:]]' then
    raise exception 'The description has characters it cannot have.' using errcode = '22023', detail = 'characters';
  end if;
  if v_type is null or v_type not in ('image/jpeg', 'image/png', 'image/webp')
     or jsonb_typeof(p_photo -> 'byteSize') is distinct from 'number' or jsonb_typeof(p_photo -> 'width') is distinct from 'number'
     or jsonb_typeof(p_photo -> 'height') is distinct from 'number' or coalesce(p_photo ->> 'sha256', '') !~ '^[0-9a-f]{64}$' then
    raise exception 'The photo is not right.' using errcode = '22023', detail = 'shape';
  end if;
  if (p_photo ->> 'byteSize')::numeric not between 1 and 3145728 then
    raise exception 'The photo is too large.' using errcode = '22023', detail = 'too_large';
  end if;
  if (p_photo ->> 'width')::numeric not between 200 and 2560 or (p_photo ->> 'height')::numeric not between 200 and 2560 then
    raise exception 'The photo is too small or too large.' using errcode = '22023', detail = 'dimensions';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('client_photos:' || v_user.client_id::text, 0));
  if (select count(*) from public.client_photos where client_id = v_user.client_id
        and (created_at at time zone 'Europe/Helsinki')::date = (now() at time zone 'Europe/Helsinki')::date) >= 30 then
    raise exception 'That is all the photos the app takes today. Try again tomorrow.' using errcode = '54000';
  end if;
  v_path := v_user.studio_id::text || '/' || v_user.client_id::text || '/' || v_id::text || '.'
    || case v_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png' else 'webp' end;
  insert into public.client_photos (id, studio_id, client_id, storage_path, mime_type, byte_size, width, height, sha256, description, consent, consented_by, uploaded_by)
  values (v_id, v_user.studio_id, v_user.client_id, v_path, v_type, (p_photo ->> 'byteSize')::int, (p_photo ->> 'width')::int,
    (p_photo ->> 'height')::int, p_photo ->> 'sha256', v_description, v_consent, private.client_actor(v_user), v_user.id);
  insert into public.client_changes (studio_id, client_id, actor, action, detail)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user), 'photo.added',
    jsonb_build_object('photo', v_id, 'description', v_description, 'consent', v_consent));
  return jsonb_build_object('id', v_id, 'storagePath', v_path);
end;
$$;

/* Where one of the signed-in user's own client's photos is stored, or null: for showing it in the app. Service role only. */
create function public.client_photo(p_token text, p_photo uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('storagePath', p.storage_path, 'mimeType', p.mime_type)
    from public.client_photos p
    where p.id = p_photo and p.client_id = (private.client_session_user(p_token)).client_id;
$$;

revoke all on function public.client_add_photo(text, jsonb), public.client_photo(text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.client_add_photo(text, jsonb), public.client_photo(text, uuid) to service_role;
