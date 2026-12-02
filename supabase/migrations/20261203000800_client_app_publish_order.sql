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
