/* ------------------------------------------------------------------------ */
/* The client app, part 5: offers and news, and notes on shop products.     */
/*                                                                          */
/* A content version may now hold, beside "hours":                          */
/*   "offers":   up to three offers that have not ended, each with a first  */
/*               and a last day, the language the client wrote in, and its  */
/*               words per language (a title, a short text, and the         */
/*               description of its photo);                                 */
/*   "products": the client's notes on shop products, by the spec's product */
/*               id: their own photo and short text, and "sold out today".  */
/*                                                                          */
/* The way to the site is still the one of part 2 (start_client_change →    */
/* build → finish_client_publish). What changes here:                       */
/*   - the checks know the new kinds, and that a photo is the same client's;*/
/*   - a change names only the kinds it changes; the others are kept;       */
/*   - what has run out (an ended offer, yesterday's "sold out") is dropped */
/*     from the new version.                                                */
/* ------------------------------------------------------------------------ */

/* A short text a client wrote: a string, trimmed, not empty, at most p_max characters, no markup and nothing invisible. */
create function private.client_text_problem(p_value jsonb, p_max int) returns text
  language plpgsql immutable set search_path = '' as $$
declare
  v_text text;
begin
  if jsonb_typeof(p_value) is distinct from 'string' then return 'shape'; end if;
  v_text := p_value #>> '{}';
  if v_text = '' or v_text <> btrim(v_text) then return 'shape'; end if;
  if char_length(v_text) > p_max then return 'long'; end if;
  if v_text ~ '[<>[:cntrl:]\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]' then return 'characters'; end if;
  return null;
end;
$$;

/* A photo of this client (client_photos), by its id as a JSON string. */
create function private.client_owns_photo(p_value jsonb, p_client uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select jsonb_typeof(p_value) = 'string'
    and (p_value #>> '{}') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and exists (select 1 from public.client_photos p where p.id = (p_value #>> '{}')::uuid and p.client_id = p_client);
$$;

create function private.client_offers_problem(p_offers jsonb, p_client uuid) returns text
  language plpgsql stable set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Europe/Helsinki')::date;
  v_offer jsonb;
  v_words jsonb;
  v_locale text;
  v_problem text;
  v_from date;
  v_to date;
  v_ids text[] := '{}';
begin
  if jsonb_typeof(p_offers) is distinct from 'array' then return 'shape'; end if;
  if jsonb_array_length(p_offers) > 3 then return 'too_many'; end if;
  for v_offer in select * from jsonb_array_elements(p_offers) loop
    if jsonb_typeof(v_offer) <> 'object' or not (private.jsonb_keys(v_offer) <@ array['from', 'id', 'language', 'photo', 'to', 'words'])
       or not (v_offer ?& array['from', 'id', 'language', 'to', 'words']) then return 'shape'; end if;
    if jsonb_typeof(v_offer -> 'id') <> 'string' or (v_offer ->> 'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (v_offer ->> 'id') = any (v_ids) then return 'shape'; end if;
    v_ids := v_ids || (v_offer ->> 'id');
    if jsonb_typeof(v_offer -> 'from') <> 'string' or jsonb_typeof(v_offer -> 'to') <> 'string'
       or (v_offer ->> 'from') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (v_offer ->> 'to') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      return 'date';
    end if;
    begin
      v_from := (v_offer ->> 'from')::date;
      v_to := (v_offer ->> 'to')::date;
    exception when others then
      return 'date';
    end;
    if v_to < v_from then return 'dates_order'; end if;
    if v_to < v_today then return 'ended'; end if;
    if v_from - v_today > 366 then return 'too_far'; end if;
    if v_to - v_from > 366 then return 'too_long'; end if;
    if v_offer ? 'photo' and not private.client_owns_photo(v_offer -> 'photo', p_client) then return 'photo'; end if;
    v_words := v_offer -> 'words';
    if jsonb_typeof(v_offer -> 'language') <> 'string' or (v_offer ->> 'language') not in ('fi', 'sv', 'en')
       or jsonb_typeof(v_words) <> 'object' or not (private.jsonb_keys(v_words) <@ array['en', 'fi', 'sv'])
       or not (v_words ? (v_offer ->> 'language')) then return 'shape'; end if;
    for v_locale in select * from jsonb_object_keys(v_words) loop
      if jsonb_typeof(v_words -> v_locale) <> 'object' or not (private.jsonb_keys(v_words -> v_locale) <@ array['alt', 'text', 'title'])
         or not (v_words -> v_locale ? 'title') then return 'shape'; end if;
      v_problem := private.client_text_problem(v_words -> v_locale -> 'title', 80);
      if v_problem is not null then return 'title_' || v_problem; end if;
      if v_words -> v_locale ? 'text' then
        v_problem := private.client_text_problem(v_words -> v_locale -> 'text', 300);
        if v_problem is not null then return 'text_' || v_problem; end if;
      end if;
      -- A photo has its description in every language the offer has, and there is none without a photo.
      if (v_offer ? 'photo') <> (v_words -> v_locale ? 'alt') then return 'alt_missing'; end if;
      if v_words -> v_locale ? 'alt' then
        v_problem := private.client_text_problem(v_words -> v_locale -> 'alt', 160);
        if v_problem is not null then return 'alt_' || v_problem; end if;
      end if;
    end loop;
  end loop;
  return null;
end;
$$;

create function private.client_products_problem(p_products jsonb, p_client uuid) returns text
  language plpgsql stable set search_path = '' as $$
declare
  v_today text := to_char((now() at time zone 'Europe/Helsinki')::date, 'YYYY-MM-DD');
  v_id text;
  v_note jsonb;
  v_words jsonb;
  v_locale text;
  v_problem text;
  v_count int := 0;
begin
  if jsonb_typeof(p_products) is distinct from 'object' then return 'shape'; end if;
  for v_id, v_note in select * from jsonb_each(p_products) loop
    v_count := v_count + 1;
    if v_count > 200 then return 'too_many'; end if;
    if v_id !~ '^[a-z][a-z0-9_-]{0,63}$' or jsonb_typeof(v_note) <> 'object' or v_note = '{}'::jsonb
       or not (private.jsonb_keys(v_note) <@ array['language', 'photo', 'soldOutOn', 'words']) then return 'shape'; end if;
    -- "Sold out today" is for today, in Finland, and no other day.
    if v_note ? 'soldOutOn' and (jsonb_typeof(v_note -> 'soldOutOn') <> 'string' or (v_note ->> 'soldOutOn') <> v_today) then return 'sold_out_day'; end if;
    if v_note ? 'photo' and not private.client_owns_photo(v_note -> 'photo', p_client) then return 'photo'; end if;
    if (v_note ? 'words') <> (v_note ? 'language') then return 'shape'; end if;
    if v_note ? 'photo' and not (v_note ? 'words') then return 'alt_missing'; end if;
    if v_note ? 'words' then
      v_words := v_note -> 'words';
      if jsonb_typeof(v_note -> 'language') <> 'string' or (v_note ->> 'language') not in ('fi', 'sv', 'en')
         or jsonb_typeof(v_words) <> 'object' or not (private.jsonb_keys(v_words) <@ array['en', 'fi', 'sv'])
         or not (v_words ? (v_note ->> 'language')) then return 'shape'; end if;
      for v_locale in select * from jsonb_object_keys(v_words) loop
        if jsonb_typeof(v_words -> v_locale) <> 'object' or v_words -> v_locale = '{}'::jsonb
           or not (private.jsonb_keys(v_words -> v_locale) <@ array['alt', 'text']) then return 'shape'; end if;
        if v_words -> v_locale ? 'text' then
          v_problem := private.client_text_problem(v_words -> v_locale -> 'text', 300);
          if v_problem is not null then return 'text_' || v_problem; end if;
        end if;
        if (v_note ? 'photo') <> (v_words -> v_locale ? 'alt') then return 'alt_missing'; end if;
        if v_words -> v_locale ? 'alt' then
          v_problem := private.client_text_problem(v_words -> v_locale -> 'alt', 160);
          if v_problem is not null then return 'alt_' || v_problem; end if;
        end if;
      end loop;
    end if;
  end loop;
  return null;
end;
$$;

/* Everything a client keeps: any of "hours", "offers" and "products", each with its own check. Replaces the check of part 2. */
drop function private.client_content_problem(jsonb);
create function private.client_content_problem(p_content jsonb, p_client uuid) returns text
  language plpgsql stable set search_path = '' as $$
declare
  v_problem text;
begin
  if jsonb_typeof(p_content) is distinct from 'object' or p_content = '{}'::jsonb
     or not (private.jsonb_keys(p_content) <@ array['hours', 'offers', 'products']) then return 'shape'; end if;
  if pg_column_size(p_content) > 60000 then return 'shape'; end if;
  if p_content ? 'hours' then
    v_problem := private.client_hours_problem(p_content -> 'hours');
    if v_problem is not null then return v_problem; end if;
  end if;
  if p_content ? 'offers' then
    v_problem := private.client_offers_problem(p_content -> 'offers', p_client);
    if v_problem is not null then return v_problem; end if;
  end if;
  if p_content ? 'products' then
    v_problem := private.client_products_problem(p_content -> 'products', p_client);
    if v_problem is not null then return v_problem; end if;
  end if;
  return null;
end;
$$;

/* A real calendar date written YYYY-MM-DD ("2026-02-30" is not one). */
create function private.client_is_date(p_text text) returns boolean
  language plpgsql immutable set search_path = '' as $$
begin
  if p_text is null or p_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
  perform p_text::date;
  return true;
exception when others then
  return false;
end;
$$;

/*
 * The content without what has run out on p_today: offers whose last day has
 * passed, and "sold out" marks of earlier days (a note that was only the
 * mark goes with it). Opening-hours exceptions are left as they are: every
 * build leaves the past ones out, and the hours form drops them.
 */
create function private.client_content_tidy(p_content jsonb, p_today date) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  v_out jsonb := p_content;
  v_today text := to_char(p_today, 'YYYY-MM-DD');
  v_id text;
  v_note jsonb;
  v_products jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p_content) is distinct from 'object' then return p_content; end if;
  if jsonb_typeof(p_content -> 'offers') = 'array' then
    v_out := jsonb_set(v_out, '{offers}', coalesce((select jsonb_agg(o.offer order by o.place)
      from jsonb_array_elements(p_content -> 'offers') with ordinality as o(offer, place)
      -- Only an offer whose last day is a real date that has passed. Anything else is left for the checks to refuse.
      where not private.client_is_date(o.offer ->> 'to') or (o.offer ->> 'to') >= v_today), '[]'::jsonb));
  end if;
  if jsonb_typeof(p_content -> 'products') = 'object' then
    for v_id, v_note in select * from jsonb_each(p_content -> 'products') loop
      -- Only a mark of an earlier day, and with it a note that was nothing but the mark. Anything else is left for the checks.
      if jsonb_typeof(v_note) = 'object' and private.client_is_date(v_note ->> 'soldOutOn') and (v_note ->> 'soldOutOn') < v_today then
        v_note := v_note - 'soldOutOn';
        if v_note = '{}'::jsonb then continue; end if;
      end if;
      v_products := v_products || jsonb_build_object(v_id, v_note);
    end loop;
    v_out := jsonb_set(v_out, '{products}', v_products);
  end if;
  return v_out;
end;
$$;

/* ------------------------------------------------------------------------ */
/* What was last read from the client's shop (public pages only)            */
/* ------------------------------------------------------------------------ */

create table public.client_shop_reads (
  client_id uuid primary key,
  studio_id uuid not null,
  -- {"domain", "readAt", "currency", "variants": {"<number>": {"price": cents, "available": bool}}}
  read jsonb not null check (jsonb_typeof(read) = 'object' and pg_column_size(read) < 400000),
  updated_at timestamptz not null default now(),
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade
);
revoke all on public.client_shop_reads from public, anon, authenticated, service_role;
grant select on public.client_shop_reads to authenticated;
alter table public.client_shop_reads enable row level security;
create policy "members read" on public.client_shop_reads for select to authenticated using (private.is_member(studio_id));

/* The server read the signed-in user's client's shop: keeps the newest read. Service role only. */
create function public.record_client_shop_read(p_token text, p_read jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_read) is distinct from 'object' or jsonb_typeof(p_read -> 'variants') is distinct from 'object'
     or jsonb_typeof(p_read -> 'domain') is distinct from 'string' then
    raise exception 'The read is not right.' using errcode = '22023';
  end if;
  insert into public.client_shop_reads (client_id, studio_id, read) values (v_user.client_id, v_user.studio_id, p_read)
    on conflict (client_id) do update set read = excluded.read, updated_at = now();
end;
$$;

/* ------------------------------------------------------------------------ */
/* Translation: the client's request, and the note to the studio            */
/* ------------------------------------------------------------------------ */

/*
 * A signed-in client user asks for their text to be translated by the AI
 * model. Written to the log with who asked and when (their own request is
 * the agreement to it), and limited to 40 a day per client (54000). Returns
 * what the server needs to run and account for the call. Service role only.
 */
create function public.client_begin_translation(p_token text, p_languages jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('client_translation:' || v_user.client_id::text, 0));
  if (select count(*) from public.client_changes where client_id = v_user.client_id and action = 'translation.requested'
        and (created_at at time zone 'Europe/Helsinki')::date = (now() at time zone 'Europe/Helsinki')::date) >= 40 then
    raise exception 'That is all the translations for today. Try again tomorrow.' using errcode = '54000';
  end if;
  insert into public.client_changes (studio_id, client_id, actor, action, detail)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user), 'translation.requested',
    jsonb_build_object('languages', case when jsonb_typeof(p_languages) = 'array' then p_languages else '[]'::jsonb end));
  return jsonb_build_object('studioId', v_user.studio_id, 'clientId', v_user.client_id,
    'client', (select c.name from public.clients c where c.id = v_user.client_id));
end;
$$;

/*
 * A translation was left out because it could not be made safely: the
 * studio gets a note in the client's activity, and the log keeps the
 * language and the reason. p_left: [{"language": "sv", "reason": "…"}].
 * Service role only.
 */
create function public.client_note_translation(p_token text, p_left jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_languages text;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_left) is distinct from 'array' or jsonb_array_length(p_left) not between 1 and 3 or pg_column_size(p_left) > 4000 then
    raise exception 'The note is not right.' using errcode = '22023';
  end if;
  select string_agg(distinct l.item ->> 'language', ', ') into v_languages from jsonb_array_elements(p_left) as l(item)
    where (l.item ->> 'language') in ('fi', 'sv', 'en');
  insert into public.client_changes (studio_id, client_id, actor, action, detail)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user), 'translation.left_out', jsonb_build_object('left', p_left));
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), v_user.studio_id, 'client', v_user.client_id, 'client_app.translation',
    left(format('The client app could not translate a text safely into: %s. It is not shown in that language. See the client app''s change log.', coalesce(v_languages, 'a language')), 500),
    '{"kind":"system"}'::jsonb);
end;
$$;

/* ------------------------------------------------------------------------ */
/* The publish, with the new kinds                                          */
/* ------------------------------------------------------------------------ */

/* As in part 2, and: the client's photos, and what was last read from their shop. */
create or replace function private.client_publish_context(p_publish public.client_publishes, p_live public.site_publications) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'publishId', p_publish.id,
    'studioId', p_publish.studio_id,
    'clientId', p_publish.client_id,
    'clientName', (select c.name from public.clients c where c.id = p_publish.client_id),
    'projectId', p_live.project_id,
    'specVersion', p_live.spec_version,
    'spec', (select s.spec from public.site_specs s where s.id = p_live.spec_id),
    'content', (select v.content from public.client_content_versions v where v.id = p_publish.to_version_id),
    'hostingProject', p_live.hosting_project,
    'previousDeploymentId', p_live.deployment_id,
    'domain', p_live.domain,
    'address', coalesce('https://' || p_live.domain, p_live.deployment_url),
    'formKey', p_live.form_key,
    'approval', (select jsonb_build_object('name', a.approver_name, 'on', to_char(a.created_at, 'YYYY-MM-DD')) from public.site_approvals a where a.build_id = p_live.approved_build_id),
    'publishedOn', to_char(p_live.created_at, 'YYYY-MM-DD'),
    'images', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'storagePath', a.storage_path, 'mimeType', a.mime_type, 'status', a.status,
        'width', a.width, 'height', a.height, 'sourceNote', a.source_note, 'rightsBasis', a.rights_basis, 'licenceNote', a.licence_note,
        'identifiablePeople', a.identifiable_people)) from public.site_assets a where a.client_id = p_publish.client_id), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'storagePath', d.storage_path, 'deleted', d.deleted_at is not null))
        from public.site_documents d where d.client_id = p_publish.client_id), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'storagePath', p.storage_path, 'mimeType', p.mime_type, 'width', p.width, 'height', p.height))
        from public.client_photos p where p.client_id = p_publish.client_id), '[]'::jsonb),
    'shopRead', (select r.read from public.client_shop_reads r where r.client_id = p_publish.client_id));
$$;

/*
 * As in part 2, and: p_content names only the kinds it changes ("hours",
 * "offers", "products"); the others are kept from the version that is live.
 * What has run out is dropped from the new version. An empty p_content
 * changes nothing itself, so it publishes only when something has run out.
 */
create or replace function public.start_client_change(p_token text, p_content jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_live public.site_publications;
  v_problem text;
  v_current uuid;
  v_before jsonb;
  v_content jsonb;
  v_version public.client_content_versions;
  v_publish public.client_publishes;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_content) is distinct from 'object' or not (private.jsonb_keys(p_content) <@ array['hours', 'offers', 'products']) then
    raise exception 'The content is not right.' using errcode = '22023', detail = 'shape';
  end if;
  select live_version_id into v_current from public.client_apps where client_id = v_user.client_id;
  select content into v_before from public.client_content_versions where id = v_current;
  v_content := private.client_content_tidy(coalesce(v_before, '{}'::jsonb) || p_content, (now() at time zone 'Europe/Helsinki')::date);
  -- An empty list of offers, or no product notes, is the same as none.
  if private.client_content_plain(v_content) = private.client_content_plain(coalesce(v_before, '{}'::jsonb)) then
    raise exception 'Nothing has changed.' using errcode = '22023', detail = 'unchanged';
  end if;
  v_problem := private.client_content_problem(v_content, v_user.client_id);
  if v_problem is not null then
    raise exception 'The content is not right.' using errcode = '22023', detail = v_problem;
  end if;
  v_live := private.client_publish_gate(v_user);
  insert into public.client_content_versions (studio_id, client_id, version, content, previous_version_id, created_by)
  values (v_user.studio_id, v_user.client_id,
    coalesce((select max(version) from public.client_content_versions where client_id = v_user.client_id), 0) + 1,
    v_content, v_current, v_user.id)
  returning * into v_version;
  insert into public.client_publishes (studio_id, client_id, user_id, kind, based_on_publication_id, from_version_id, to_version_id)
  values (v_user.studio_id, v_user.client_id, v_user.id, 'change', v_live.id, v_current, v_version.id)
  returning * into v_publish;
  return private.client_publish_context(v_publish, v_live);
end;
$$;

/* The content without an empty list of offers and without empty product notes, for telling whether anything changed. */
create function private.client_content_plain(p_content jsonb) returns jsonb
  language sql immutable set search_path = '' as $$
  select p_content - case when p_content -> 'offers' = '[]'::jsonb then 'offers' else '' end
                   - case when p_content -> 'products' = '{}'::jsonb then 'products' else '' end;
$$;

/* Which kinds of content differ between two versions: 'hours', 'offers', 'products'. */
create function private.client_content_changed(p_before jsonb, p_after jsonb) returns jsonb
  language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(k.kind order by k.kind), '[]'::jsonb) from unnest(array['hours', 'offers', 'products']) as k(kind)
    where coalesce(p_before, '{}'::jsonb) -> k.kind is distinct from coalesce(p_after, '{}'::jsonb) -> k.kind;
$$;

/* As in part 2, and: the offers, the product notes, the shop and what was read from it, and what each change changed. */
create or replace function public.client_app_state(p_token text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_app public.client_apps;
  v_live public.site_publications;
  v_spec jsonb;
  v_last public.client_publishes;
  v_content jsonb;
begin
  if v_user.id is null then return null; end if;
  select * into v_app from public.client_apps where client_id = v_user.client_id;
  if (select count(*) from public.site_publications where client_id = v_user.client_id and status = 'live') = 1 then
    select * into v_live from public.site_publications where client_id = v_user.client_id and status = 'live';
    select spec into v_spec from public.site_specs where id = v_live.spec_id;
  end if;
  -- The client's own latest change or Undo; a nightly rebuild (part 7) is not one.
  select * into v_last from public.client_publishes where client_id = v_user.client_id and status = 'published' and kind <> 'refresh' order by finished_at desc, started_at desc limit 1;
  select content into v_content from public.client_content_versions where id = v_app.live_version_id;
  return jsonb_build_object(
    'user', jsonb_build_object('email', v_user.email, 'role', v_user.role),
    'client', (select c.name from public.clients c where c.id = v_user.client_id),
    'studio', (select coalesce(nullif(s.brand ->> 'name', ''), s.name) from public.studios s where s.id = v_user.studio_id),
    'studioEmail', (select nullif(s.brand ->> 'email', '') from public.studios s where s.id = v_user.studio_id),
    'site', case when v_live.id is null or v_spec is null then null else jsonb_build_object(
      'url', coalesce('https://' || v_live.domain, v_live.deployment_url),
      'locale', v_spec -> 'locales' ->> 'default',
      'locales', v_spec -> 'locales' -> 'available',
      'specHours', jsonb_path_query_first(v_spec, '$.pages[*].sections[*] ? (@.kind == "contact").hours'),
      'industry', v_spec -> 'strategy' -> 'industry',
      -- A shop on a platform the app can read, and the products the site sells from it.
      'shop', case when v_spec -> 'shop' ->> 'platform' = 'shopify' and v_spec -> 'shop' ->> 'domain' is not null
        then jsonb_build_object('domain', v_spec -> 'shop' ->> 'domain') end,
      'products', case when v_spec ? 'shop' then jsonb_path_query_array(v_spec, '$.pages[*].sections[*] ? (@.kind == "products").items[*]') end) end,
    'publishingEnabled', v_app.publishing_enabled,
    'publishing', exists (select 1 from public.client_publishes where client_id = v_user.client_id and status = 'publishing' and started_at > now() - interval '10 minutes'),
    'hours', v_content -> 'hours',
    'offers', coalesce(v_content -> 'offers', '[]'::jsonb),
    'products', coalesce(v_content -> 'products', '{}'::jsonb),
    'shopRead', (select r.read from public.client_shop_reads r where r.client_id = v_user.client_id),
    'canUndo', coalesce(v_app.live_version_id is not null and v_last.kind = 'change' and v_last.to_version_id = v_app.live_version_id, false),
    'changes', coalesce((select jsonb_agg(recent.item order by recent.happened desc) from (
        select jsonb_build_object('kind', p.kind, 'status', p.status, 'at', coalesce(p.finished_at, p.started_at),
          'by', (select u.email from public.client_users u where u.id = p.user_id),
          'what', private.client_content_changed((select f.content from public.client_content_versions f where f.id = p.from_version_id),
            (select t.content from public.client_content_versions t where t.id = p.to_version_id))) as item, coalesce(p.finished_at, p.started_at) as happened
        from public.client_publishes p where p.client_id = v_user.client_id and p.status <> 'publishing'
        order by coalesce(p.finished_at, p.started_at) desc limit 5) recent), '[]'::jsonb),
    'staff', case when v_user.role = 'owner' then
      (select jsonb_build_object('email', u.email) from public.client_users u where u.client_id = v_user.client_id and u.role = 'staff' and u.removed_at is null) end);
end;
$$;

revoke all on function private.client_is_date(text), private.client_content_plain(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.client_text_problem(jsonb, int), private.client_owns_photo(jsonb, uuid), private.client_offers_problem(jsonb, uuid),
  private.client_products_problem(jsonb, uuid), private.client_content_problem(jsonb, uuid), private.client_content_tidy(jsonb, date),
  private.client_content_changed(jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.record_client_shop_read(text, jsonb), public.client_begin_translation(text, jsonb), public.client_note_translation(text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.record_client_shop_read(text, jsonb), public.client_begin_translation(text, jsonb), public.client_note_translation(text, jsonb) to service_role;
