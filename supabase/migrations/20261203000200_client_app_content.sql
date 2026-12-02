/* ------------------------------------------------------------------------ */
/* The client app, part 2: the client's own content, and the one way it     */
/* reaches the published site.                                              */
/*                                                                          */
/* What a client keeps in the app (today their opening hours) lives beside  */
/* the website spec, never in it. Each change is a new version; the site    */
/* is built from the spec version that is live plus the content version,    */
/* and the publication records both.                                        */
/*                                                                          */
/* A change reaches the site in three steps, and there is no other way:     */
/*   1. start_client_change (or start_client_undo) checks the session, the  */
/*      content, the day's limit and that nothing else is being published,  */
/*      and opens a publish;                                                */
/*   2. the server builds the site and puts it on the hosting;              */
/*   3. finish_client_publish records the publication and moves the client  */
/*      to the new version, or fail_client_publish closes it with nothing   */
/*      changed.                                                            */
/* finish_client_publish takes only a publish that step 1 opened, so no     */
/* content becomes live without step 1's checks.                            */
/* ------------------------------------------------------------------------ */

/* A version of everything the client keeps: {"hours": {...}}. Never changed once written. */
create table public.client_content_versions (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  client_id uuid not null,
  version int not null check (version >= 1),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  -- The version that was live when this one was made; Undo goes back to it. Null: the site showed the spec's own hours.
  previous_version_id uuid references public.client_content_versions (id) on delete set null,
  created_by uuid references public.client_users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (client_id, version),
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade
);

/* The version the published site shows. Null while it shows the spec's own hours. */
alter table public.client_apps add column live_version_id uuid references public.client_content_versions (id) on delete set null;

/* What started a publication, and the client content it was built with. */
alter table public.site_publications
  add column started_by text not null default 'studio' check (started_by in ('studio', 'client')),
  add column content_version_id uuid references public.client_content_versions (id) on delete set null;

/* One publish of client content, from start to finish. At most one is open per client. */
create table public.client_publishes (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  client_id uuid not null,
  user_id uuid references public.client_users (id) on delete set null,
  kind text not null check (kind in ('change', 'undo')),
  -- The live publication the site is rebuilt from. If another is live when the publish finishes, it fails.
  based_on_publication_id uuid not null references public.site_publications (id) on delete cascade,
  from_version_id uuid references public.client_content_versions (id) on delete set null,
  to_version_id uuid references public.client_content_versions (id) on delete set null,
  status text not null default 'publishing' check (status in ('publishing', 'published', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  publication_id uuid references public.site_publications (id) on delete set null,
  -- From the client pressing Publish to the site being live, in milliseconds, as the server measured it.
  duration_ms int check (duration_ms is null or duration_ms >= 0),
  reason text check (reason is null or char_length(reason) <= 300),
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade
);
create unique index client_publishes_one_open on public.client_publishes (client_id) where status = 'publishing';
create index client_publishes_client on public.client_publishes (client_id, started_at desc);

create function private.guard_client_content_version() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 or nullif(current_setting('studio_os.anonymising_client', true), '') = old.client_id::text then
      return old;
    end if;
  elsif pg_trigger_depth() > 1 and (to_jsonb(new) - 'previous_version_id' - 'created_by') = (to_jsonb(old) - 'previous_version_id' - 'created_by') then
    -- A removed user or version clears its reference here; nothing else may change.
    return new;
  end if;
  raise exception 'A version of the client''s content is never changed.' using errcode = '42501';
end;
$$;
create trigger client_content_versions_fixed before update or delete on public.client_content_versions
  for each row execute function private.guard_client_content_version();

revoke all on public.client_content_versions, public.client_publishes from public, anon, authenticated, service_role;
grant select on public.client_content_versions, public.client_publishes to authenticated;
alter table public.client_content_versions enable row level security;
alter table public.client_publishes enable row level security;
create policy "members read" on public.client_content_versions for select to authenticated using (private.is_member(studio_id));
create policy "members read" on public.client_publishes for select to authenticated using (private.is_member(studio_id));

/* ------------------------------------------------------------------------ */
/* The checks. The app runs the same ones first, to explain in words        */
/* (src/lib/client-app/hours.ts); these are the ones nothing gets around.   */
/* Each returns a short code for what is wrong, or null.                    */
/* ------------------------------------------------------------------------ */

create function private.jsonb_keys(p_object jsonb) returns text[]
  language sql immutable set search_path = '' as $$
  select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(p_object) k;
$$;

/* {"open": "HH:MM", "close": "HH:MM"}, closing after opening. */
create function private.client_day_hours_problem(p_value jsonb) returns text
  language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_value) is distinct from 'object' or private.jsonb_keys(p_value) <> array['close', 'open'] then return 'shape'; end if;
  if jsonb_typeof(p_value -> 'open') <> 'string' or jsonb_typeof(p_value -> 'close') <> 'string'
     or (p_value ->> 'open') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (p_value ->> 'close') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return 'time';
  end if;
  if (p_value ->> 'close')::time <= (p_value ->> 'open')::time then return 'order'; end if;
  return null;
end;
$$;

create function private.client_hours_problem(p_hours jsonb) returns text
  language plpgsql stable set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Europe/Helsinki')::date;
  v_day text;
  v_item jsonb;
  v_problem text;
  v_from date;
  v_to date;
begin
  if jsonb_typeof(p_hours) is distinct from 'object' or private.jsonb_keys(p_hours) <> array['exceptions', 'week'] then return 'shape'; end if;
  if jsonb_typeof(p_hours -> 'week') <> 'object' or jsonb_typeof(p_hours -> 'exceptions') <> 'array' then return 'shape'; end if;
  if private.jsonb_keys(p_hours -> 'week') <> array['fri', 'mon', 'sat', 'sun', 'thu', 'tue', 'wed'] then return 'shape'; end if;
  foreach v_day in array array['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] loop
    if jsonb_typeof(p_hours -> 'week' -> v_day) <> 'null' then
      v_problem := private.client_day_hours_problem(p_hours -> 'week' -> v_day);
      if v_problem is not null then return v_problem; end if;
    end if;
  end loop;
  if jsonb_array_length(p_hours -> 'exceptions') > 20 then return 'too_many'; end if;
  for v_item in select * from jsonb_array_elements(p_hours -> 'exceptions') loop
    if jsonb_typeof(v_item) <> 'object' or not (private.jsonb_keys(v_item) <@ array['from', 'hours', 'note', 'to']) or not (v_item ? 'hours') then return 'shape'; end if;
    if jsonb_typeof(v_item -> 'from') is distinct from 'string' or jsonb_typeof(v_item -> 'to') is distinct from 'string'
       or (v_item ->> 'from') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (v_item ->> 'to') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      return 'date';
    end if;
    begin
      v_from := (v_item ->> 'from')::date;
      v_to := (v_item ->> 'to')::date;
    exception when others then
      return 'date';
    end;
    if v_to < v_from then return 'dates_order'; end if;
    if v_from - v_today > 366 then return 'too_far'; end if;
    if v_to - v_from > 366 then return 'too_long'; end if;
    if jsonb_typeof(v_item -> 'hours') <> 'null' then
      v_problem := private.client_day_hours_problem(v_item -> 'hours');
      if v_problem is not null then return v_problem; end if;
    end if;
    if v_item ? 'note' then
      if jsonb_typeof(v_item -> 'note') <> 'string' then return 'shape'; end if;
      if char_length(v_item ->> 'note') > 60 then return 'note_long'; end if;
      -- No markup and nothing invisible in the note.
      if (v_item ->> 'note') ~ '[<>[:cntrl:]]' then return 'note_characters'; end if;
    end if;
  end loop;
  return null;
end;
$$;

/* Everything the client keeps. Today exactly {"hours": ...}; a new kind of content gets its own key and its own check here. */
create function private.client_content_problem(p_content jsonb) returns text
  language plpgsql stable set search_path = '' as $$
begin
  if jsonb_typeof(p_content) is distinct from 'object' or private.jsonb_keys(p_content) <> array['hours'] then return 'shape'; end if;
  if pg_column_size(p_content) > 20000 then return 'shape'; end if;
  return private.client_hours_problem(p_content -> 'hours');
end;
$$;

/* ------------------------------------------------------------------------ */
/* The publish                                                               */
/* ------------------------------------------------------------------------ */

/*
 * Before a publish opens, for the signed-in user's own client: publishing
 * is on, nothing else is being published (one left open for ten minutes
 * was cut off and is closed), the day's 20 are not used up, and the client
 * has exactly one live site, whose spec still exists. Returns that site's
 * live publication. Holds a lock for the client until the transaction ends,
 * so two requests at once are answered one after the other.
 */
create function private.client_publish_gate(p_user public.client_users) returns public.site_publications
  language plpgsql security definer set search_path = '' as $$
declare
  v_live public.site_publications;
  v_stale public.client_publishes;
begin
  perform pg_advisory_xact_lock(hashtextextended('client_publish:' || p_user.client_id::text, 0));
  if not coalesce((select publishing_enabled from public.client_apps where client_id = p_user.client_id), false) then
    raise exception 'Publishing is turned off for this client.' using errcode = '0A000';
  end if;
  for v_stale in select * from public.client_publishes where client_id = p_user.client_id and status = 'publishing' and started_at < now() - interval '10 minutes' loop
    update public.client_publishes set status = 'failed', finished_at = now(), reason = 'cut_off' where id = v_stale.id;
    insert into public.client_changes (studio_id, client_id, actor, action, detail)
    values (v_stale.studio_id, v_stale.client_id, '{"kind":"system"}'::jsonb, 'publish.failed', jsonb_build_object('publish', v_stale.id, 'reason', 'cut_off'));
  end loop;
  if exists (select 1 from public.client_publishes where client_id = p_user.client_id and status = 'publishing') then
    raise exception 'A change is being published. Wait until it is done.' using errcode = '55006';
  end if;
  if (select count(*) from public.client_publishes where client_id = p_user.client_id
        and (started_at at time zone 'Europe/Helsinki')::date = (now() at time zone 'Europe/Helsinki')::date) >= 20 then
    raise exception 'That is all the changes the site takes today. Try again tomorrow.' using errcode = '54000';
  end if;
  if (select count(*) from public.site_publications where client_id = p_user.client_id and status = 'live') <> 1 then
    raise exception 'This client does not have one published site.' using errcode = 'P0002';
  end if;
  select * into v_live from public.site_publications where client_id = p_user.client_id and status = 'live';
  if v_live.spec_id is null or not exists (select 1 from public.site_specs where id = v_live.spec_id) then
    raise exception 'This client does not have one published site.' using errcode = 'P0002';
  end if;
  return v_live;
end;
$$;

/* What the server needs to build and publish an open publish: the live spec, the content to draw, and where the site is. */
create function private.client_publish_context(p_publish public.client_publishes, p_live public.site_publications) returns jsonb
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
    -- Who approved the site on its review link, when that record is still kept.
    'approval', (select jsonb_build_object('name', a.approver_name, 'on', to_char(a.created_at, 'YYYY-MM-DD')) from public.site_approvals a where a.build_id = p_live.approved_build_id),
    'publishedOn', to_char(p_live.created_at, 'YYYY-MM-DD'),
    'images', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'storagePath', a.storage_path, 'mimeType', a.mime_type, 'status', a.status,
        'width', a.width, 'height', a.height, 'sourceNote', a.source_note, 'rightsBasis', a.rights_basis, 'licenceNote', a.licence_note,
        'identifiablePeople', a.identifiable_people)) from public.site_assets a where a.client_id = p_publish.client_id), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'storagePath', d.storage_path, 'deleted', d.deleted_at is not null))
        from public.site_documents d where d.client_id = p_publish.client_id), '[]'::jsonb));
$$;

/*
 * A signed-in client user changes the client's content. Checks everything,
 * stores the new version and opens a publish; returns what the server needs
 * to build it. Raises: 42501 not signed in, 22023 the content is not right
 * (the code in the detail), 0A000 publishing is off, 55006 a publish is
 * open, 54000 the day's limit, P0002 no published site. Service role only.
 */
create function public.start_client_change(p_token text, p_content jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_live public.site_publications;
  v_problem text;
  v_current uuid;
  v_version public.client_content_versions;
  v_publish public.client_publishes;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  v_problem := private.client_content_problem(p_content);
  if v_problem is not null then
    raise exception 'The content is not right.' using errcode = '22023', detail = v_problem;
  end if;
  v_live := private.client_publish_gate(v_user);
  select live_version_id into v_current from public.client_apps where client_id = v_user.client_id;
  if v_current is not null and (select content from public.client_content_versions where id = v_current) = p_content then
    raise exception 'Nothing has changed.' using errcode = '22023', detail = 'unchanged';
  end if;
  insert into public.client_content_versions (studio_id, client_id, version, content, previous_version_id, created_by)
  values (v_user.studio_id, v_user.client_id,
    coalesce((select max(version) from public.client_content_versions where client_id = v_user.client_id), 0) + 1,
    p_content, v_current, v_user.id)
  returning * into v_version;
  insert into public.client_publishes (studio_id, client_id, user_id, kind, based_on_publication_id, from_version_id, to_version_id)
  values (v_user.studio_id, v_user.client_id, v_user.id, 'change', v_live.id, v_current, v_version.id)
  returning * into v_publish;
  return private.client_publish_context(v_publish, v_live);
end;
$$;

/*
 * A signed-in client user undoes the latest change: the site goes back to
 * the version that was live before it. Only when the latest thing published
 * from the app was a change and it is still what the site shows. Raises as
 * start_client_change does, and P0001 when there is nothing to undo.
 */
create function public.start_client_undo(p_token text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_live public.site_publications;
  v_current uuid;
  v_last public.client_publishes;
  v_publish public.client_publishes;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  v_live := private.client_publish_gate(v_user);
  select live_version_id into v_current from public.client_apps where client_id = v_user.client_id;
  select * into v_last from public.client_publishes where client_id = v_user.client_id and status = 'published' order by finished_at desc, started_at desc limit 1;
  if v_current is null or v_last.id is null or v_last.kind <> 'change' or v_last.to_version_id is distinct from v_current then
    raise exception 'There is nothing to undo.' using errcode = 'P0001';
  end if;
  insert into public.client_publishes (studio_id, client_id, user_id, kind, based_on_publication_id, from_version_id, to_version_id)
  values (v_user.studio_id, v_user.client_id, v_user.id, 'undo', v_live.id, v_current,
    (select previous_version_id from public.client_content_versions where id = v_current))
  returning * into v_publish;
  return private.client_publish_context(v_publish, v_live);
end;
$$;

/*
 * The site of an open publish is on the hosting: records the publication
 * (started by the client, with its content version), moves the client to
 * that version, and writes the log. `p_deployment`: {hosting_project,
 * deployment_id}. Refuses a publish that is not open, a deployment outside
 * the site's own hosting project, and a publish whose site was published
 * anew meanwhile (55006): the server then puts the hosting back. Service
 * role only.
 */
create function public.finish_client_publish(p_publish uuid, p_deployment jsonb, p_ms int) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  v_publish public.client_publishes;
  v_live public.site_publications;
  v_user public.client_users;
  v_id uuid := gen_random_uuid();
  v_before jsonb;
  v_after jsonb;
begin
  -- The client's lock first, as when a publish opens, then the publish itself.
  perform pg_advisory_xact_lock(hashtextextended('client_publish:' || client_id::text, 0)) from public.client_publishes where id = p_publish;
  select * into v_publish from public.client_publishes where id = p_publish for update;
  if v_publish.id is null or v_publish.status <> 'publishing' then
    raise exception 'This publish is not open.' using errcode = 'P0002';
  end if;
  select * into v_live from public.site_publications where id = v_publish.based_on_publication_id and status = 'live' for update;
  if v_live.id is null then
    raise exception 'The site was published anew while this change was being built.' using errcode = '55006';
  end if;
  -- Only ever the site's own project on the hosting: a deployment anywhere else is not this site.
  if coalesce(p_deployment ->> 'hosting_project', '') <> v_live.hosting_project or coalesce(p_deployment ->> 'deployment_id', '') = '' then
    raise exception 'The deployment is not in this site''s project on the hosting.' using errcode = '22023';
  end if;
  select * into v_user from public.client_users where id = v_publish.user_id;
  select content into v_before from public.client_content_versions where id = v_publish.from_version_id;
  select content into v_after from public.client_content_versions where id = v_publish.to_version_id;

  update public.site_publications set status = 'previous' where id = v_live.id;
  insert into public.site_publications (id, studio_id, client_id, project_id, spec_id, spec_version, approved_build_id,
    hosting_project, deployment_id, deployment_url, domain, form_key, form_recipient, site_name, status, published_by, started_by, content_version_id)
  values (v_id, v_live.studio_id, v_live.client_id, v_live.project_id, v_live.spec_id, v_live.spec_version, v_live.approved_build_id,
    v_live.hosting_project, p_deployment ->> 'deployment_id', v_live.deployment_url, v_live.domain, v_live.form_key,
    v_live.form_recipient, v_live.site_name, 'live',
    jsonb_build_object('kind', 'client', 'name', 'The client, in the client app', 'clientUserId', v_publish.user_id), 'client', v_publish.to_version_id);
  update public.client_apps set live_version_id = v_publish.to_version_id, updated_at = now() where client_id = v_publish.client_id;
  update public.client_publishes set status = 'published', finished_at = now(), publication_id = v_id, duration_ms = greatest(coalesce(p_ms, 0), 0) where id = v_publish.id;
  insert into public.client_changes (studio_id, client_id, actor, action, before, after, detail)
  values (v_publish.studio_id, v_publish.client_id,
    case when v_user.id is null then '{"kind":"system"}'::jsonb else private.client_actor(v_user) end,
    case v_publish.kind when 'undo' then 'change.undone' else 'content.published' end, v_before, v_after,
    jsonb_build_object('publish', v_publish.id, 'publication', v_id, 'ms', greatest(coalesce(p_ms, 0), 0)));
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), v_publish.studio_id, 'client', v_publish.client_id, 'client_app.published',
    case v_publish.kind when 'undo' then 'The client undid their latest change in the client app, and the site was published again'
      else 'The client changed the opening hours in the client app, and the site was published' end, '{"kind":"system"}'::jsonb);
  return v_id;
end;
$$;

/*
 * An open publish did not reach the site: closes it with the reason, and
 * nothing else changes. Returns the deployment that is live for the site
 * now, so the server can point the hosting back at it if its own deployment
 * got that far. Service role only.
 */
create function public.fail_client_publish(p_publish uuid, p_reason text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_publish public.client_publishes;
  v_user public.client_users;
  v_live jsonb;
begin
  select * into v_publish from public.client_publishes where id = p_publish for update;
  if v_publish.id is null then return null; end if;
  select jsonb_build_object('hostingProject', l.hosting_project, 'deploymentId', l.deployment_id) into v_live
    from public.site_publications b join public.site_publications l on l.project_id = b.project_id and l.status = 'live'
    where b.id = v_publish.based_on_publication_id;
  if v_publish.status <> 'publishing' then return v_live; end if;
  select * into v_user from public.client_users where id = v_publish.user_id;
  update public.client_publishes set status = 'failed', finished_at = now(), reason = left(coalesce(p_reason, ''), 300) where id = v_publish.id;
  insert into public.client_changes (studio_id, client_id, actor, action, detail)
  values (v_publish.studio_id, v_publish.client_id,
    case when v_user.id is null then '{"kind":"system"}'::jsonb else private.client_actor(v_user) end,
    'publish.failed', jsonb_build_object('publish', v_publish.id, 'reason', left(coalesce(p_reason, ''), 300)));
  return v_live;
end;
$$;

/* ------------------------------------------------------------------------ */
/* What the app shows                                                        */
/* ------------------------------------------------------------------------ */

/* Everything the app's screens show the signed-in user about their own client. Null when the session is not good. Service role only. */
create function public.client_app_state(p_token text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_app public.client_apps;
  v_live public.site_publications;
  v_spec jsonb;
  v_last public.client_publishes;
begin
  if v_user.id is null then return null; end if;
  select * into v_app from public.client_apps where client_id = v_user.client_id;
  if (select count(*) from public.site_publications where client_id = v_user.client_id and status = 'live') = 1 then
    select * into v_live from public.site_publications where client_id = v_user.client_id and status = 'live';
    select spec into v_spec from public.site_specs where id = v_live.spec_id;
  end if;
  select * into v_last from public.client_publishes where client_id = v_user.client_id and status = 'published' order by finished_at desc, started_at desc limit 1;
  return jsonb_build_object(
    'user', jsonb_build_object('email', v_user.email, 'role', v_user.role),
    'client', (select c.name from public.clients c where c.id = v_user.client_id),
    'studio', (select coalesce(nullif(s.brand ->> 'name', ''), s.name) from public.studios s where s.id = v_user.studio_id),
    'studioEmail', (select nullif(s.brand ->> 'email', '') from public.studios s where s.id = v_user.studio_id),
    'site', case when v_live.id is null or v_spec is null then null else jsonb_build_object(
      'url', coalesce('https://' || v_live.domain, v_live.deployment_url),
      'locale', v_spec -> 'locales' ->> 'default',
      'locales', v_spec -> 'locales' -> 'available',
      -- The hours the spec itself gives, as text, to start the client's week from.
      'specHours', jsonb_path_query_first(v_spec, '$.pages[*].sections[*] ? (@.kind == "contact").hours')) end,
    'publishingEnabled', v_app.publishing_enabled,
    'publishing', exists (select 1 from public.client_publishes where client_id = v_user.client_id and status = 'publishing' and started_at > now() - interval '10 minutes'),
    'hours', (select v.content -> 'hours' from public.client_content_versions v where v.id = v_app.live_version_id),
    'canUndo', coalesce(v_app.live_version_id is not null and v_last.kind = 'change' and v_last.to_version_id = v_app.live_version_id, false),
    'changes', coalesce((select jsonb_agg(recent.item order by recent.happened desc) from (
        select jsonb_build_object('kind', p.kind, 'status', p.status, 'at', coalesce(p.finished_at, p.started_at),
          'by', (select u.email from public.client_users u where u.id = p.user_id)) as item, coalesce(p.finished_at, p.started_at) as happened
        from public.client_publishes p where p.client_id = v_user.client_id and p.status <> 'publishing'
        order by coalesce(p.finished_at, p.started_at) desc limit 5) recent), '[]'::jsonb),
    'staff', case when v_user.role = 'owner' then
      (select jsonb_build_object('email', u.email) from public.client_users u where u.client_id = v_user.client_id and u.role = 'staff' and u.removed_at is null) end);
end;
$$;

/* ------------------------------------------------------------------------ */
/* The studio's side                                                         */
/* ------------------------------------------------------------------------ */

/* An owner or member turns a client's publishing off at once, or on again. Signing in and looking still work. */
create function public.set_client_publishing(p_client uuid, p_enabled boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_studio uuid;
  v_before boolean;
begin
  select studio_id into v_studio from public.clients where id = p_client and anonymised_at is null;
  if v_studio is null or not private.can_write(v_studio) then
    raise exception 'This client does not exist, or you cannot change it.' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'Say whether publishing is on or off.' using errcode = '22023';
  end if;
  select publishing_enabled into v_before from public.client_apps where client_id = p_client;
  if v_before is null then
    raise exception 'This client does not have the client app.' using errcode = 'P0002';
  end if;
  if v_before = p_enabled then return; end if;
  update public.client_apps set publishing_enabled = p_enabled, updated_at = now() where client_id = p_client;
  insert into public.client_changes (studio_id, client_id, actor, action, before, after)
  values (v_studio, p_client, private.calling_member(v_studio), 'publishing.switched', to_jsonb(v_before), to_jsonb(p_enabled));
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), v_studio, 'client', p_client, 'client_app.publishing',
    case when p_enabled then 'Turned the client''s publishing in the client app on' else 'Turned the client''s publishing in the client app off' end,
    private.calling_member(v_studio));
end;
$$;

/* As in 20261122000100_site_publications.sql, and: the publication records the client content it was built with. */
create or replace function public.record_site_publication(p_publication jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_project uuid := (p_publication ->> 'project_id')::uuid;
begin
  update public.site_publications set status = 'previous' where project_id = v_project and status = 'live';
  insert into public.site_publications (id, studio_id, client_id, project_id, spec_id, spec_version, approved_build_id,
    hosting_project, deployment_id, deployment_url, domain, form_key, form_recipient, site_name, status, published_by, content_version_id)
  values ((p_publication ->> 'id')::uuid, (p_publication ->> 'studio_id')::uuid, (p_publication ->> 'client_id')::uuid, v_project,
    (p_publication ->> 'spec_id')::uuid, (p_publication ->> 'spec_version')::int, (p_publication ->> 'approved_build_id')::uuid,
    p_publication ->> 'hosting_project', p_publication ->> 'deployment_id', p_publication ->> 'deployment_url',
    nullif(p_publication ->> 'domain', ''), p_publication ->> 'form_key', nullif(p_publication ->> 'form_recipient', ''),
    p_publication ->> 'site_name', 'live', p_publication -> 'published_by',
    -- Only a version of this same client's content.
    (select v.id from public.client_content_versions v where v.id = nullif(p_publication ->> 'content_version_id', '')::uuid and v.client_id = (p_publication ->> 'client_id')::uuid));
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), (p_publication ->> 'studio_id')::uuid, 'client', (p_publication ->> 'client_id')::uuid, 'site_spec.published',
    left(format('Published version %s of the website%s', p_publication ->> 'spec_version',
      coalesce(' on ' || nullif(p_publication ->> 'domain', ''), '')), 500), '{"kind":"system"}'::jsonb);
end;
$$;

/*
 * As in 20261122000100_site_publications.sql, and: the client's content goes
 * back with the site, to the version the restored publication was built
 * with, so the app shows what the site shows.
 */
create or replace function public.restore_site_publication(p_publication uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_row public.site_publications;
begin
  select * into v_row from public.site_publications where id = p_publication;
  if v_row.id is null then
    raise exception 'This publication does not exist.' using errcode = 'P0002';
  end if;
  update public.site_publications set status = 'previous' where project_id = v_row.project_id and status = 'live';
  update public.site_publications set status = 'live' where id = p_publication;
  update public.client_apps set live_version_id = v_row.content_version_id, updated_at = now()
    where client_id = v_row.client_id and live_version_id is distinct from v_row.content_version_id;
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), v_row.studio_id, 'client', v_row.client_id, 'site_spec.published',
    left(format('Restored version %s of the website', v_row.spec_version), 500), '{"kind":"system"}'::jsonb);
end;
$$;

revoke all on function private.guard_client_content_version(), private.jsonb_keys(jsonb), private.client_day_hours_problem(jsonb),
  private.client_hours_problem(jsonb), private.client_content_problem(jsonb), private.client_publish_gate(public.client_users),
  private.client_publish_context(public.client_publishes, public.site_publications) from public, anon, authenticated, service_role;
revoke all on function public.start_client_change(text, jsonb), public.start_client_undo(text), public.finish_client_publish(uuid, jsonb, int),
  public.fail_client_publish(uuid, text), public.client_app_state(text), public.set_client_publishing(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.start_client_change(text, jsonb), public.start_client_undo(text), public.finish_client_publish(uuid, jsonb, int),
  public.fail_client_publish(uuid, text), public.client_app_state(text) to service_role;
grant execute on function public.set_client_publishing(uuid, boolean) to authenticated;
