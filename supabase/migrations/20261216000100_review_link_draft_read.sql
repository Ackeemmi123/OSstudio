-- Studio OS: let the private review link tell a draft from an approved build.
--
-- /s/<token>/ is served with the service role, because no one is signed in
-- there. It decides whether the review bar offers the client the approval
-- button by comparing the build's creation time with the time its spec
-- version was approved (src/server/site-reviews/draft.ts). The service role
-- has no access to either table (20261028000100, 20261030000200,
-- 20261117000100), so that read failed. An unknown answer counts as a draft,
-- so no review link showed the approval button, even for an approved version.
--
-- Grant only the columns that check reads. Row-level security does not apply
-- to the service role, and the key stays on the server.

grant select (share_token, created_at, spec_id) on public.site_builds to service_role;
grant select (id, approved_at) on public.site_specs to service_role;
