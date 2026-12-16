-- Studio OS: let the private review link tell a draft from an approved build.
--
-- /s/<token>/ and its approval are served with the service role, because no
-- one is signed in there. They decide whether the client may approve by
-- comparing the build's creation time with the time its spec version was
-- approved (src/server/site-reviews/draft.ts). That read went to the tables,
-- where the service role has no access (20261030000200, 20261117000100), so it
-- failed. An unknown answer counts as a draft, so no review link offered the
-- approval, even for an approved version.
--
-- The tables stay closed to the service role. Like site_build_by_token, this
-- answers one question for one link: null when the link does not exist.

create function public.site_build_is_draft(p_token text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select s.approved_at is null or b.created_at < s.approved_at
    from public.site_builds b
    join public.site_specs s on s.id = b.spec_id
   where b.share_token = p_token;
$$;

revoke all on function public.site_build_is_draft(text) from public, anon, authenticated;
grant execute on function public.site_build_is_draft(text) to service_role;
