/* ------------------------------------------------------------------------ */
/* The client app, part 7: the nightly rebuild.                             */
/*                                                                          */
/* A published site is static, so a line like "Suljettu 24.–26.12.", an     */
/* offer or a "sold out today" mark stayed on it after its last day until   */
/* someone published again. Now the daily job rebuilds and publishes the    */
/* site of a client whose dated content has passed since the site was last  */
/* built. Rules:                                                            */
/*   - only clients with the client app on, and their publishing on;        */
/*   - only when something dated passed since the live build: nothing else  */
/*     is ever republished;                                                 */
/*   - through the same way as a client's change (a publish is opened here, */
/*     built by the server, recorded by finish_client_publish), started by  */
/*     "system" and written to the log;                                     */
/*   - counted apart from the client's 20 changes a day;                    */
/*   - at most one a day per client (three tries if it fails);              */
/*   - if it fails, the publish is closed and the live site stays.          */
/* ------------------------------------------------------------------------ */

alter table public.client_publishes drop constraint client_publishes_kind_check;
alter table public.client_publishes add constraint client_publishes_kind_check check (kind in ('change', 'undo', 'refresh'));
alter table public.site_publications drop constraint site_publications_started_by_check;
alter table public.site_publications add constraint site_publications_started_by_check check (started_by in ('studio', 'client', 'system'));

/*
 * As the gate of part 2, by client. p_counted: a client's own change, which
 * counts towards the 20 a day; a nightly rebuild does not, and is not
 * stopped by them.
 */
create function private.client_publish_gate_for(p_client uuid, p_counted boolean) returns public.site_publications
  language plpgsql security definer set search_path = '' as $$
declare
  v_live public.site_publications;
  v_stale public.client_publishes;
begin
  perform pg_advisory_xact_lock(hashtextextended('client_publish:' || p_client::text, 0));
  if not coalesce((select publishing_enabled from public.client_apps where client_id = p_client), false) then
    raise exception 'Publishing is turned off for this client.' using errcode = '0A000';
  end if;
  for v_stale in select * from public.client_publishes where client_id = p_client and status = 'publishing' and started_at < now() - interval '10 minutes' loop
    update public.client_publishes set status = 'failed', finished_at = now(), reason = 'cut_off' where id = v_stale.id;
    insert into public.client_changes (studio_id, client_id, actor, action, detail)
    values (v_stale.studio_id, v_stale.client_id, '{"kind":"system"}'::jsonb, 'publish.failed', jsonb_build_object('publish', v_stale.id, 'reason', 'cut_off'));
  end loop;
  if exists (select 1 from public.client_publishes where client_id = p_client and status = 'publishing') then
    raise exception 'A change is being published. Wait until it is done.' using errcode = '55006';
  end if;
  if p_counted and (select count(*) from public.client_publishes where client_id = p_client and kind <> 'refresh'
        and (started_at at time zone 'Europe/Helsinki')::date = (now() at time zone 'Europe/Helsinki')::date) >= 20 then
    raise exception 'That is all the changes the site takes today. Try again tomorrow.' using errcode = '54000';
  end if;
  if (select count(*) from public.site_publications where client_id = p_client and status = 'live') <> 1 then
    raise exception 'This client does not have one published site.' using errcode = 'P0002';
  end if;
  select * into v_live from public.site_publications where client_id = p_client and status = 'live';
  if v_live.spec_id is null or not exists (select 1 from public.site_specs where id = v_live.spec_id) then
    raise exception 'This client does not have one published site.' using errcode = 'P0002';
  end if;
  return v_live;
end;
$$;

create or replace function private.client_publish_gate(p_user public.client_users) returns public.site_publications
  language sql security definer set search_path = '' as $$
  select private.client_publish_gate_for(p_user.client_id, true);
$$;

/*
 * What of a client's dated content has passed since its site was last
 * built, or null: an opening-hours exception, an offer, or a "sold out"
 * mark whose last day is on or after the day the live site was built and
 * before p_today (days in Finland). Null too when the client has no client
 * app, no content, or not exactly one live site.
 */
create function private.client_refresh_reason(p_client uuid, p_today date) returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_content jsonb;
  v_built date;
  v_from text;
  v_until text := to_char(p_today, 'YYYY-MM-DD');
begin
  select v.content into v_content from public.client_apps a join public.client_content_versions v on v.id = a.live_version_id where a.client_id = p_client;
  if v_content is null or (select count(*) from public.site_publications where client_id = p_client and status = 'live') <> 1 then return null; end if;
  select (created_at at time zone 'Europe/Helsinki')::date into v_built from public.site_publications where client_id = p_client and status = 'live';
  if v_built >= p_today then return null; end if;
  v_from := to_char(v_built, 'YYYY-MM-DD');
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_content -> 'hours' -> 'exceptions') = 'array' then v_content -> 'hours' -> 'exceptions' else '[]'::jsonb end) e
      where private.client_is_date(e ->> 'to') and (e ->> 'to') >= v_from and (e ->> 'to') < v_until) then return 'hours'; end if;
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_content -> 'offers') = 'array' then v_content -> 'offers' else '[]'::jsonb end) o
      where private.client_is_date(o ->> 'to') and (o ->> 'to') >= v_from and (o ->> 'to') < v_until) then return 'offers'; end if;
  if exists (select 1 from jsonb_each(case when jsonb_typeof(v_content -> 'products') = 'object' then v_content -> 'products' else '{}'::jsonb end) p
      where private.client_is_date(p.value ->> 'soldOutOn') and (p.value ->> 'soldOutOn') >= v_from and (p.value ->> 'soldOutOn') < v_until) then return 'products'; end if;
  return null;
end;
$$;

/* Whether a client may be rebuilt tonight: the app and its publishing are on, and it has not been rebuilt today (or failed three times). */
create function private.client_refresh_allowed(p_client uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.client_apps a join public.clients c on c.id = a.client_id
      where a.client_id = p_client and a.enabled and a.publishing_enabled and c.anonymised_at is null)
    and not exists (select 1 from public.client_publishes p where p.client_id = p_client and p.kind = 'refresh' and p.status <> 'failed'
      and (p.started_at at time zone 'Europe/Helsinki')::date = (now() at time zone 'Europe/Helsinki')::date)
    and (select count(*) from public.client_publishes p where p.client_id = p_client and p.kind = 'refresh' and p.status = 'failed'
      and (p.started_at at time zone 'Europe/Helsinki')::date = (now() at time zone 'Europe/Helsinki')::date) < 3;
$$;

/* The clients whose sites are to be rebuilt tonight, at most 50: [{"clientId", "reason"}]. Service role only. */
create function public.client_refreshes_due() returns jsonb
  language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('clientId', due.client_id, 'reason', due.reason)), '[]'::jsonb) from (
    select a.client_id, private.client_refresh_reason(a.client_id, (now() at time zone 'Europe/Helsinki')::date) as reason
      from public.client_apps a
      where a.enabled and a.publishing_enabled and a.live_version_id is not null and private.client_refresh_allowed(a.client_id)
      order by a.client_id) due
    where due.reason is not null
    limit 50;
$$;

/*
 * Opens the nightly rebuild of one client's site. Checks again that the
 * client has the app and its publishing on and that something dated has
 * passed since the live build (22023 'unchanged' otherwise), then opens a
 * publish like a client's change does, with no user. The content loses what
 * has run out; when only an hours exception passed, the version stays the
 * same and the build simply leaves the exception out. Service role only.
 */
create function public.start_client_refresh(p_client uuid) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_app public.client_apps;
  v_live public.site_publications;
  v_before jsonb;
  v_content jsonb;
  v_to uuid;
  v_publish public.client_publishes;
  v_reason text;
begin
  perform pg_advisory_xact_lock(hashtextextended('client_publish:' || p_client::text, 0));
  select * into v_app from public.client_apps where client_id = p_client;
  if v_app.client_id is null or not private.client_refresh_allowed(p_client) then
    raise exception 'This client''s site is not rebuilt.' using errcode = '0A000';
  end if;
  v_reason := private.client_refresh_reason(p_client, (now() at time zone 'Europe/Helsinki')::date);
  if v_reason is null then
    raise exception 'Nothing has changed.' using errcode = '22023', detail = 'unchanged';
  end if;
  v_live := private.client_publish_gate_for(p_client, false);
  select content into v_before from public.client_content_versions where id = v_app.live_version_id;
  v_content := private.client_content_tidy(v_before, (now() at time zone 'Europe/Helsinki')::date);
  v_to := v_app.live_version_id;
  if v_content is distinct from v_before then
    insert into public.client_content_versions (studio_id, client_id, version, content, previous_version_id, created_by)
    values (v_app.studio_id, p_client, coalesce((select max(version) from public.client_content_versions where client_id = p_client), 0) + 1,
      v_content, v_app.live_version_id, null)
    returning id into v_to;
  end if;
  insert into public.client_publishes (studio_id, client_id, user_id, kind, based_on_publication_id, from_version_id, to_version_id, reason)
  values (v_app.studio_id, p_client, null, 'refresh', v_live.id, v_app.live_version_id, v_to, v_reason)
  returning * into v_publish;
  return private.client_publish_context(v_publish, v_live);
end;
$$;

/* As in part 2, and: Undo looks past nightly rebuilds to the client's own latest change. */
create or replace function public.start_client_undo(p_token text) returns jsonb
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
  select * into v_last from public.client_publishes where client_id = v_user.client_id and status = 'published' and kind <> 'refresh' order by finished_at desc, started_at desc limit 1;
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
 * As in part 2, and: a nightly rebuild is recorded as started by "system",
 * with its own log entry and activity line; and the activity line of a
 * client's change says what was changed.
 */
create or replace function public.finish_client_publish(p_publish uuid, p_deployment jsonb, p_ms int) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  v_publish public.client_publishes;
  v_live public.site_publications;
  v_user public.client_users;
  v_id uuid := gen_random_uuid();
  v_before jsonb;
  v_after jsonb;
  v_what jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('client_publish:' || client_id::text, 0)) from public.client_publishes where id = p_publish;
  select * into v_publish from public.client_publishes where id = p_publish for update;
  if v_publish.id is null or v_publish.status <> 'publishing' then
    raise exception 'This publish is not open.' using errcode = 'P0002';
  end if;
  select * into v_live from public.site_publications where id = v_publish.based_on_publication_id and status = 'live' for update;
  if v_live.id is null then
    raise exception 'The site was published anew while this change was being built.' using errcode = '55006';
  end if;
  if coalesce(p_deployment ->> 'hosting_project', '') <> v_live.hosting_project or coalesce(p_deployment ->> 'deployment_id', '') = '' then
    raise exception 'The deployment is not in this site''s project on the hosting.' using errcode = '22023';
  end if;
  select * into v_user from public.client_users where id = v_publish.user_id;
  select content into v_before from public.client_content_versions where id = v_publish.from_version_id;
  select content into v_after from public.client_content_versions where id = v_publish.to_version_id;
  v_what := private.client_content_changed(v_before, v_after);

  update public.site_publications set status = 'previous' where id = v_live.id;
  insert into public.site_publications (id, studio_id, client_id, project_id, spec_id, spec_version, approved_build_id,
    hosting_project, deployment_id, deployment_url, domain, form_key, form_recipient, site_name, status, published_by, started_by, content_version_id)
  values (v_id, v_live.studio_id, v_live.client_id, v_live.project_id, v_live.spec_id, v_live.spec_version, v_live.approved_build_id,
    v_live.hosting_project, p_deployment ->> 'deployment_id', v_live.deployment_url, v_live.domain, v_live.form_key,
    v_live.form_recipient, v_live.site_name, 'live',
    case when v_publish.kind = 'refresh' then jsonb_build_object('kind', 'system', 'name', 'Studio OS, the nightly rebuild')
      else jsonb_build_object('kind', 'client', 'name', 'The client, in the client app', 'clientUserId', v_publish.user_id) end,
    case when v_publish.kind = 'refresh' then 'system' else 'client' end, v_publish.to_version_id);
  update public.client_apps set live_version_id = v_publish.to_version_id, updated_at = now() where client_id = v_publish.client_id;
  update public.client_publishes set status = 'published', finished_at = now(), publication_id = v_id, duration_ms = greatest(coalesce(p_ms, 0), 0) where id = v_publish.id;
  insert into public.client_changes (studio_id, client_id, actor, action, before, after, detail)
  values (v_publish.studio_id, v_publish.client_id,
    case when v_user.id is null then '{"kind":"system"}'::jsonb else private.client_actor(v_user) end,
    case v_publish.kind when 'undo' then 'change.undone' when 'refresh' then 'site.refreshed' else 'content.published' end, v_before, v_after,
    jsonb_build_object('publish', v_publish.id, 'publication', v_id, 'ms', greatest(coalesce(p_ms, 0), 0))
      || case when v_publish.kind = 'refresh' then jsonb_build_object('passed', v_publish.reason) else '{}'::jsonb end);
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), v_publish.studio_id, 'client', v_publish.client_id, 'client_app.published',
    case v_publish.kind
      when 'undo' then 'The client undid their latest change in the client app, and the site was published again'
      when 'refresh' then 'The site was rebuilt and published by the nightly rebuild, because dated content from the client app had passed'
      else format('The client changed %s in the client app, and the site was published',
        case when v_what = '["hours"]'::jsonb then 'the opening hours' when v_what = '["offers"]'::jsonb then 'the offers'
          when v_what = '["products"]'::jsonb then 'the product notes' else 'their content' end) end,
    '{"kind":"system"}'::jsonb);
  return v_id;
end;
$$;

revoke all on function private.client_publish_gate_for(uuid, boolean), private.client_refresh_reason(uuid, date), private.client_refresh_allowed(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.client_refreshes_due(), public.start_client_refresh(uuid) from public, anon, authenticated, service_role;
grant execute on function public.client_refreshes_due(), public.start_client_refresh(uuid) to service_role;
