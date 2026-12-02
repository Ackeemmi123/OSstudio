/* ------------------------------------------------------------------------ */
/* Forms: spam no longer uses up a site's hour. A message caught by the     */
/* spam field, or an empty one, is answered without taking one of the 20    */
/* sends an hour, and the month's count holds only messages that were       */
/* mailed to the client.                                                    */
/* ------------------------------------------------------------------------ */

/* Where a live site's form sends the visitor back to, without taking a send. Null when the form is not live. Service role only. */
create function public.find_form_site(p_key text) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('siteUrl', coalesce('https://' || domain, deployment_url))
  from public.site_publications where form_key = p_key and status = 'live'
  limit 1;
$$;

/* As in 20261130000100_maintenance.sql, without the month's count: that now follows a mailed message. */
create or replace function public.take_form_send(p_key text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_row public.site_publications;
begin
  select * into v_row from public.site_publications where form_key = p_key and status = 'live';
  if v_row.id is null then return null; end if;
  if (select count(*) from public.site_form_sends where form_key = p_key and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('limited', true);
  end if;
  insert into public.site_form_sends (form_key) values (p_key);
  delete from public.site_form_sends where created_at < now() - interval '2 days';
  return jsonb_build_object('limited', false, 'recipient', v_row.form_recipient, 'siteName', v_row.site_name,
    'siteUrl', coalesce('https://' || v_row.domain, v_row.deployment_url), 'studioId', v_row.studio_id);
end;
$$;

/* A message the client was mailed, counted for the month's report. Only a live form counts. Service role only. */
create function public.count_form_sent(p_key text) returns void
  language sql security definer set search_path = '' as $$
  insert into public.site_form_monthly (form_key, month, count)
  select p_key, date_trunc('month', now() at time zone 'Europe/Helsinki')::date, 1
  where exists (select 1 from public.site_publications where form_key = p_key and status = 'live')
  on conflict (form_key, month) do update set count = public.site_form_monthly.count + 1;
$$;

revoke all on function public.find_form_site(text), public.count_form_sent(text) from public, anon, authenticated;
grant execute on function public.find_form_site(text), public.count_form_sent(text) to service_role;
