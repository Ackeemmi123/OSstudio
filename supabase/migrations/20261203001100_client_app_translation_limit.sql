/* ------------------------------------------------------------------------ */
/* The client app, fixes after the red team: a client's own limit on        */
/* translations.                                                            */
/*                                                                          */
/* A client's translation is a run in the agents' ledger, and the server    */
/* held it to the studio's own limit of 30 agent runs an hour. So a busy    */
/* client could use up the hour for the studio's members, and a busy studio */
/* could leave its clients without translations.                            */
/*                                                                          */
/* The two are now counted apart. The studio's hourly limit counts the runs */
/* its members ask for (src/server/agents/supabase-intake-store.ts). A      */
/* client has its own: 10 translation requests an hour, and 40 a day as     */
/* before, both counted here from the change log, under the client's lock.  */
/* The month's AI budget is still one, for the studio and its clients.      */
/* ------------------------------------------------------------------------ */

/* As in 20261203000500, and: at most 10 requests an hour per client (54000), beside the 40 a day. */
create or replace function public.client_begin_translation(p_token text, p_languages jsonb) returns jsonb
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
    raise exception 'That is all the translations for today. Try again tomorrow.' using errcode = '54000', detail = 'day';
  end if;
  if (select count(*) from public.client_changes where client_id = v_user.client_id and action = 'translation.requested'
        and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'That is all the translations for this hour. Try again later.' using errcode = '54000', detail = 'hour';
  end if;
  insert into public.client_changes (studio_id, client_id, actor, action, detail)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user), 'translation.requested',
    jsonb_build_object('languages', case when jsonb_typeof(p_languages) = 'array' then p_languages else '[]'::jsonb end));
  return jsonb_build_object('studioId', v_user.studio_id, 'clientId', v_user.client_id,
    'client', (select c.name from public.clients c where c.id = v_user.client_id));
end;
$$;
