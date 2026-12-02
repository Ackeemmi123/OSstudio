/* ------------------------------------------------------------------------ */
/* PROPOSED, NOT APPLIED. The database version of "the same link"          */
/* (src/server/site-builds/same-link.ts does it today with a pointer file   */
/* and no migration). A link gets its own row; each build of the link and   */
/* each comment points at it, so the review bar shows the whole thread and  */
/* which comments a newer build resolved. To apply: copy to                 */
/* supabase/migrations/<timestamp>_site_links.sql after the owner decides.  */
/* ------------------------------------------------------------------------ */

create table public.site_links (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  client_id uuid not null,
  project_id uuid not null,
  share_token text not null unique check (share_token ~ '^[A-Za-z0-9_-]{32,64}$'),
  current_build_id uuid references public.site_builds (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade,
  foreign key (project_id, studio_id) references public.projects (id, studio_id) on delete cascade
);
alter table public.site_builds add column link_id uuid references public.site_links (id) on delete set null;
alter table public.site_review_comments add column resolved_in_build_id uuid references public.site_builds (id) on delete set null;

revoke all on public.site_links from public, anon, authenticated, service_role;
grant select on public.site_links to authenticated;
alter table public.site_links enable row level security;
create policy "members read" on public.site_links for select to authenticated using (private.is_member(studio_id));
create trigger keep_studio before update on public.site_links for each row execute function private.keep_studio();

/* The build a link shows now; falls back to the build that owns the token, as today. */
create or replace function private.reviewable_build(p_token text) returns public.site_builds
  language sql stable security definer set search_path = '' as $$
  select b.* from public.site_builds b
   where b.id = coalesce((select l.current_build_id from public.site_links l where l.share_token = p_token),
                         (select b2.id from public.site_builds b2 where b2.share_token = p_token))
     and b.revoked_at is null and b.expires_at > now() and b.reviews_enabled;
$$;

/* Comments of every build on the link, newest build's resolutions marked. */
create or replace function public.site_review_thread(p_token text) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('page', c.page_path, 'target', c.target, 'body', c.body, 'author', c.author_name,
           'status', c.status, 'reply', c.reply, 'at', c.created_at, 'resolvedHere', c.resolved_in_build_id = l.current_build_id)
           order by c.created_at), '[]'::jsonb)
    from public.site_links l join public.site_builds b on b.link_id = l.id join public.site_review_comments c on c.build_id = b.id
   where l.share_token = p_token;
$$;

/* A writer points a link at a newer draft build of the same project. */
create function public.move_site_link(p_link uuid, p_build uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_link public.site_links;
begin
  select * into v_link from public.site_links where id = p_link;
  if v_link.id is null or not private.can_write(v_link.studio_id)
     or not exists (select 1 from public.site_builds where id = p_build and project_id = v_link.project_id and studio_id = v_link.studio_id) then
    raise exception 'This link or build does not exist, or you cannot change it.' using errcode = '42501';
  end if;
  update public.site_builds set link_id = p_link where id = p_build;
  update public.site_links set current_build_id = p_build where id = p_link;
end;
$$;

revoke all on function public.site_review_thread(text), public.move_site_link(uuid, uuid) from public, anon, authenticated;
grant execute on function public.site_review_thread(text) to service_role;
grant execute on function public.move_site_link(uuid, uuid) to authenticated;
