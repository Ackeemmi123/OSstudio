-- Studio OS: a prospect drafted from its public website is deleted 30 days
-- after the last contact.
--
-- axivo.fi/tietosuoja promises that when no cooperation follows, the website
-- draft made from a company's public pages is deleted within 30 days of the
-- last contact (or at once on request). "Draft from a website"
-- (src/lib/prospect/draft-from-website.ts) reads a prospect's public pages into
-- sources labelled 'Public web page: …' and drafts with the AI from them only
-- (its agent run's trigger says "publicOnly": true). Until now such a client
-- followed the 12-month rule for never-customers, and only the draft link
-- closed after 30 days.
--
-- From this migration, a client that has never been a customer and holds such
-- pages or such a run ends 30 days after its last client activity. The daily
-- private.run_client_retention() then anonymises it with
-- private.anonymise_client(), which already removes everything the draft is
-- made of: the website specs, the built sites (their files through the
-- nightly purge queue), the pages read (client sources), the agent runs'
-- inputs and results, review comments, and the client's own details.
--
-- Unchanged: a hold stops it, a released hold still gives 30 days' notice,
-- and a prospect that becomes a customer (Active) moves to the customer rule.
-- Activity by a person (a call note, a status change) moves the date, as for
-- every client. At once on request, as before (docs/retention.md):
--   select private.anonymise_client('<client id>', true);
--
-- Only the date changes: no table, column or data changes.

-- Whether a client is a prospect drafted from its public website. Security
-- definer so every member sees the same date (as client_is_anonymised).
-- Sources cannot be changed or removed by the app and agent runs are written
-- by the server only, so the mark cannot be taken off by hand.
create function private.is_website_prospect(p_client uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select exists (select 1 from public.client_sources s
                    where s.client_id = p_client and starts_with(s.label, 'Public web page: '))
        or exists (select 1 from public.agent_runs r
                    where r.client_id = p_client and r.task_type = 'design.site_draft' and r."trigger" ->> 'publicOnly' = 'true')
  $$;
revoke all on function private.is_website_prospect(uuid) from public, anon, service_role;
grant execute on function private.is_website_prospect(uuid) to authenticated;

-- As in 20261029000200_client_retention.sql, with the 30 days for a prospect
-- drafted from its public website.
create or replace function private.client_retention_ends(p_client public.clients) returns timestamptz
  language sql stable set search_path = ''
  as $$
    select case when p_client.anonymised_at is null and p_client.retention_hold_reason is null then
      greatest(
        case when p_client.became_customer_at is null
             then a.last_activity + case when private.is_website_prospect(p_client.id) then interval '30 days' else interval '12 months' end
             else least(p_client.archived_at, a.last_activity + interval '12 months') + interval '3 years' end,
        (select max(h.created_at) from public.client_retention_holds h
          where h.client_id = p_client.id and h.action = 'release') + interval '30 days')
    end
    from (select private.client_last_activity(p_client.id) as last_activity) a
  $$;
revoke all on function private.client_retention_ends(public.clients) from public, anon, service_role;
grant execute on function private.client_retention_ends(public.clients) to authenticated;
