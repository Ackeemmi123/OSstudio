/* ------------------------------------------------------------------------ */
/* The client app, fixes after the red team: the order of two publishes.    */
/*                                                                          */
/* Three holes, all of the same kind: something was read, the site was      */
/* built for a minute, and the result was recorded without looking again.   */
/*   1. A studio publish recorded a site built with content the client had  */
/*      changed or undone meanwhile.                                        */
/*   2. A client's change read the live content before it had the client's  */
/*      lock, so it could be built on content from before another publish.  */
/*   3. An open publish was recorded after the studio had turned the        */
/*      client's publishing, or the client app, off.                        */
/* Each function below is the one from migrations 200 to 700 with the       */
/* marked lines added; nothing else in them changed.                        */
/* ------------------------------------------------------------------------ */

/*
 * As in 20261203000200, and: when the publication says which client content
 * it was built with ("content_version_id", null for none), it is recorded
 * only while that is still what the client's site shows. Otherwise 55006,
 * and the server builds again with the content that is live now. Takes the
 * client's lock, so a client's own publish is recorded either before this
 * one looks or after it is done.
 *
 * A server whose client app is switched off sends no "content_version_id"
 * and is recorded as before.
 */
create or replace function public.record_site_publication(p_publication jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_project uuid := (p_publication ->> 'project_id')::uuid;
  v_client uuid := (p_publication ->> 'client_id')::uuid;
  v_version uuid := nullif(p_publication ->> 'content_version_id', '')::uuid;
begin
  -- Added: the client's lock, then the look at what is live for the client now.
  perform pg_advisory_xact_lock(hashtextextended('client_publish:' || v_client::text, 0));
  if p_publication ? 'content_version_id'
     and v_version is distinct from (select a.live_version_id from public.client_apps a where a.client_id = v_client) then
    raise exception 'The client changed their content while the site was being built.' using errcode = '55006';
  end if;
  update public.site_publications set status = 'previous' where project_id = v_project and status = 'live';
  insert into public.site_publications (id, studio_id, client_id, project_id, spec_id, spec_version, approved_build_id,
    hosting_project, deployment_id, deployment_url, domain, form_key, form_recipient, site_name, status, published_by, content_version_id)
  values ((p_publication ->> 'id')::uuid, (p_publication ->> 'studio_id')::uuid, v_client, v_project,
    (p_publication ->> 'spec_id')::uuid, (p_publication ->> 'spec_version')::int, (p_publication ->> 'approved_build_id')::uuid,
    p_publication ->> 'hosting_project', p_publication ->> 'deployment_id', p_publication ->> 'deployment_url',
    nullif(p_publication ->> 'domain', ''), p_publication ->> 'form_key', nullif(p_publication ->> 'form_recipient', ''),
    p_publication ->> 'site_name', 'live', p_publication -> 'published_by',
    -- Only a version of this same client's content.
    (select v.id from public.client_content_versions v where v.id = v_version and v.client_id = v_client));
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), (p_publication ->> 'studio_id')::uuid, 'client', v_client, 'site_spec.published',
    left(format('Published version %s of the website%s', p_publication ->> 'spec_version',
      coalesce(' on ' || nullif(p_publication ->> 'domain', ''), '')), 500), '{"kind":"system"}'::jsonb);
end;
$$;

/*
 * As in 20261203000500, and: the client's lock is taken before the live
 * content is read. Before, a change that arrived while another publish (or
 * an Undo) was being recorded read the content from before it, waited for
 * the lock in the gate, and then stored "the old content plus its own
 * kind": the other publish was silently taken back, or an undone change
 * came back. Now it waits first and reads what is live after it.
 * The gate takes the same lock again, which the same transaction may.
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
  -- Added: the client's lock before anything of the client's is read.
  perform pg_advisory_xact_lock(hashtextextended('client_publish:' || v_user.client_id::text, 0));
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

/*
 * As in 20261203000700, and: a publish is recorded only while the client
 * app and the client's publishing are still on (0A000 otherwise). Before,
 * both were looked at only when a publish opened, so a change opened a
 * second before the studio pulled the switch landed a minute after it. The
 * server then closes the publish and points the hosting back, as for any
 * publish that is not recorded.
 */
create or replace function public.finish_client_publish(p_publish uuid, p_deployment jsonb, p_ms int) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  v_publish public.client_publishes;
  v_app public.client_apps;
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
  -- Added: the switches, as they are now. The row is locked, so a switch pulled at this moment waits and is then the later of the two.
  select * into v_app from public.client_apps where client_id = v_publish.client_id for update;
  if not coalesce(v_app.enabled, false) then
    raise exception 'The client app was turned off for this client while the change was being built.' using errcode = '0A000';
  end if;
  if not v_app.publishing_enabled then
    raise exception 'Publishing was turned off for this client while the change was being built.' using errcode = '0A000';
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
