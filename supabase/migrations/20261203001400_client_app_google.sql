/* ------------------------------------------------------------------------ */
/* The client app, part 3: the connection to Google Business Profile.       */
/*                                                                          */
/* A client's owner connects the business's Google profile once, in the     */
/* client app, and chooses the location. From then on the opening hours the */
/* client publishes are also sent to the profile, an offer can be posted    */
/* there, and the latest reviews can be read. One way only: nothing is read */
/* back from Google and stored, reviews included.                           */
/*                                                                          */
/* What is kept is one row per client: Google's refresh token, the location */
/* chosen, and how the last sending of hours went. The token is encrypted   */
/* by the server before it comes here, with a key that is not in the        */
/* database, and bound to the client it belongs to; no access token is      */
/* kept. Nobody reads or writes the table directly, the service role and    */
/* the studio's members included: only the functions below, which take the  */
/* client user's session token and find the client themselves, as           */
/* everywhere in the client app. Only the owner connects, chooses and       */
/* disconnects. Each of those, and every sending, is in the log.            */
/*                                                                          */
/* One new table, and one trigger on client_users: when the owner is      */
/* removed or replaced, the connection they made is deleted with them, so  */
/* a former owner's Google account is never used for the business again.  */
/* No existing function or row changes.                                    */
/* ------------------------------------------------------------------------ */

create table public.client_google_connections (
  -- With the client's app: anonymising the client removes its client_apps row, and this row goes with it.
  client_id uuid primary key references public.client_apps (client_id) on delete cascade,
  studio_id uuid not null,
  connected_by uuid references public.client_users (id) on delete set null,
  -- Google's refresh token, encrypted by the server (AES-256-GCM, "v1.<iv>.<tag>.<text>"). Never the token as Google gave it.
  refresh_token text not null check (refresh_token ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$' and char_length(refresh_token) <= 4000),
  -- "accounts/123" and "locations/456", as Google names them. Null until the owner has chosen the location.
  account text check (account ~ '^accounts/[0-9A-Za-z_-]{1,64}$'),
  location text check (location ~ '^locations/[0-9A-Za-z_-]{1,64}$'),
  location_title text check (char_length(location_title) <= 200),
  -- Google refused the token (the owner took the access back, or it ran out): the owner must connect again.
  broken_at timestamptz,
  -- How the last sending of the opening hours went.
  hours_sent_at timestamptz,
  hours_error text check (char_length(hours_error) <= 300),
  -- The Google posts made for offers that are still on the site: {"<offer id>": "accounts/…/locations/…/localPosts/…"}.
  posts jsonb not null default '{}'::jsonb check (jsonb_typeof(posts) = 'object' and pg_column_size(posts) < 20000),
  -- How many requests were made to Google for this client today (days in Finland): what is sent, and what is read.
  used_on date,
  sent int not null default 0,
  read int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint location_with_account check ((account is null) = (location is null)),
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade
);
revoke all on public.client_google_connections from public, anon, authenticated, service_role;
alter table public.client_google_connections enable row level security;
-- No policy: nobody reads or writes it but the functions below.

/* The signed-in user, who must be the client's owner (42501 otherwise). */
create function private.client_google_owner(p_token text) returns public.client_users
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
begin
  if v_user.id is null or v_user.role <> 'owner' then
    raise exception 'Only the owner connects Google.' using errcode = '42501';
  end if;
  return v_user;
end;
$$;

/*
 * The signed-in user's own client's connection, for the server: the
 * encrypted token, the location, and how the last sending went. Null when
 * signed out. `connected` is false when the client has none. Staff get it
 * too: the hours they publish are sent with it. Service role only.
 */
create function public.client_google_connection(p_token text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_row public.client_google_connections;
begin
  if v_user.id is null then return null; end if;
  select * into v_row from public.client_google_connections where client_id = v_user.client_id;
  return jsonb_build_object(
    'clientId', v_user.client_id,
    'role', v_user.role,
    'connected', v_row.client_id is not null,
    'refreshToken', v_row.refresh_token,
    'account', v_row.account,
    'location', v_row.location,
    'locationTitle', v_row.location_title,
    'broken', v_row.broken_at is not null,
    'hoursSentAt', v_row.hours_sent_at,
    'hoursError', v_row.hours_error,
    'posts', coalesce(v_row.posts, '{}'::jsonb));
end;
$$;

/*
 * The owner connected a Google account: keeps the encrypted token. A new
 * connection replaces the old one, with no location chosen yet.
 * Service role only.
 */
create function public.client_google_connect(p_token text, p_refresh_token text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_google_owner(p_token);
begin
  insert into public.client_google_connections (client_id, studio_id, connected_by, refresh_token)
  values (v_user.client_id, v_user.studio_id, v_user.id, p_refresh_token)
  on conflict (client_id) do update set connected_by = excluded.connected_by, refresh_token = excluded.refresh_token,
    account = null, location = null, location_title = null, broken_at = null, hours_sent_at = null, hours_error = null,
    posts = '{}'::jsonb, updated_at = now();
  insert into public.client_changes (studio_id, client_id, actor, action)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user), 'google.connected');
end;
$$;

/* The owner chose which location of the profile is this business. The server has checked that Google lists it for the connected account. Service role only. */
create function public.client_google_choose(p_token text, p_account text, p_location text, p_title text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_google_owner(p_token);
begin
  update public.client_google_connections set account = p_account, location = p_location, location_title = left(p_title, 200),
      hours_sent_at = null, hours_error = null, posts = '{}'::jsonb, updated_at = now()
    where client_id = v_user.client_id;
  if not found then
    raise exception 'Google is not connected.' using errcode = 'P0002';
  end if;
  insert into public.client_changes (studio_id, client_id, actor, action, detail)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user), 'google.location_chosen',
    jsonb_build_object('location', p_location, 'title', left(p_title, 200)));
end;
$$;

/* The owner disconnects Google: the row, and the token in it, is deleted. True when there was one. Service role only. */
create function public.client_google_disconnect(p_token text) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_google_owner(p_token);
begin
  delete from public.client_google_connections where client_id = v_user.client_id;
  if not found then return false; end if;
  insert into public.client_changes (studio_id, client_id, actor, action)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user), 'google.disconnected');
  return true;
end;
$$;

/*
 * Counts one request to Google for the signed-in user's client, before it
 * is made: 'send' (hours, a post) or 'read' (reviews, the list of
 * locations). At most 60 sent and 300 read a day per client (54000), so a
 * signed-in user cannot use up the studio's share of Google's limits.
 * 42501 when signed out, P0002 when not connected. Service role only.
 */
create function public.client_google_use(p_token text, p_kind text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_today date := (now() at time zone 'Europe/Helsinki')::date;
  v_row public.client_google_connections;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('send', 'read') then
    raise exception 'Not a kind of request.' using errcode = '22023';
  end if;
  select * into v_row from public.client_google_connections where client_id = v_user.client_id for update;
  if v_row.client_id is null then
    raise exception 'Google is not connected.' using errcode = 'P0002';
  end if;
  if v_row.used_on is distinct from v_today then
    v_row.sent := 0;
    v_row.read := 0;
  end if;
  if (p_kind = 'send' and v_row.sent >= 60) or (p_kind = 'read' and v_row.read >= 300) then
    raise exception 'That is all for Google today. Try again tomorrow.' using errcode = '54000';
  end if;
  update public.client_google_connections set used_on = v_today,
      sent = v_row.sent + case when p_kind = 'send' then 1 else 0 end,
      read = v_row.read + case when p_kind = 'read' then 1 else 0 end
    where client_id = v_user.client_id;
end;
$$;

/*
 * How a sending to Google went, for the log and for what the app shows:
 *   {"what": "hours", "ok": true}
 *   {"what": "hours", "ok": false, "reason": "…"}
 *   {"what": "post", "ok": true, "offer": "<id>", "post": "accounts/…/localPosts/…"}
 *   {"what": "post", "ok": false, "offer": "<id>", "reason": "…"}
 *   {"what": "post_removed", "ok": true|false, "offer": "<id>"}
 *   {"what": "connection", "ok": false, "reason": "…"}
 * and "broken": true when Google refused the token itself. In the log they
 * are google.hours_sent, google.hours_failed, google.post_sent,
 * google.post_failed, google.post_removed, google.post_not_removed and
 * google.connection_failed. The reason is
 * Google's own short message or the server's; never a token. Service role only.
 */
create function public.client_google_note(p_token text, p_note jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_what text := p_note ->> 'what';
  v_ok boolean := coalesce((p_note ->> 'ok')::boolean, false);
  v_reason text := left(coalesce(p_note ->> 'reason', ''), 300);
  v_offer text := p_note ->> 'offer';
  v_post text := p_note ->> 'post';
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_note) is distinct from 'object' or v_what is null or v_what not in ('hours', 'post', 'post_removed', 'connection') or pg_column_size(p_note) > 4000 then
    raise exception 'The note is not right.' using errcode = '22023';
  end if;
  if v_what in ('post', 'post_removed') and (v_offer is null or v_offer !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'The note is not right.' using errcode = '22023';
  end if;
  if v_what = 'post' and v_ok and (v_post is null or v_post !~ '^accounts/[0-9A-Za-z_-]{1,64}/locations/[0-9A-Za-z_-]{1,64}/localPosts/[0-9A-Za-z_-]{1,128}$') then
    raise exception 'The note is not right.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.client_google_connections where client_id = v_user.client_id) then
    raise exception 'Google is not connected.' using errcode = 'P0002';
  end if;
  update public.client_google_connections set
      hours_sent_at = case when v_what = 'hours' and v_ok then now() else hours_sent_at end,
      hours_error = case when v_what = 'hours' then case when v_ok then null else coalesce(nullif(v_reason, ''), 'failed') end else hours_error end,
      -- At most 20 posts are remembered; a site shows three offers at a time.
      posts = case when v_what = 'post' and v_ok and (select count(*) from jsonb_object_keys(posts)) < 20 then posts || jsonb_build_object(v_offer, v_post)
                   when v_what = 'post_removed' and v_ok then posts - v_offer else posts end,
      broken_at = case when coalesce((p_note ->> 'broken')::boolean, false) then now() else broken_at end,
      updated_at = now()
    where client_id = v_user.client_id;
  insert into public.client_changes (studio_id, client_id, actor, action, detail)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user),
    'google.' || case v_what
      when 'post_removed' then case when v_ok then 'post_removed' else 'post_not_removed' end
      when 'connection' then 'connection_failed'
      else v_what || case when v_ok then '_sent' else '_failed' end end,
    jsonb_strip_nulls(jsonb_build_object('reason', nullif(v_reason, ''), 'offer', v_offer, 'post', v_post)));
end;
$$;

/*
 * The owner who connected Google leaves: the studio removed them or named a
 * new owner. Their Google account must not go on speaking for the business,
 * so the connection, and the token in it, is deleted at once. The new owner
 * sees "not connected" and connects their own. The token is not revoked at
 * Google from here (the database cannot open it); the former owner can take
 * the access back in their Google account, and it is no longer kept here.
 */
create function private.disconnect_google_with_owner() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.client_google_connections where client_id = new.client_id;
  if found then
    insert into public.client_changes (studio_id, client_id, actor, action, detail)
    values (new.studio_id, new.client_id, '{"kind":"system"}'::jsonb, 'google.disconnected', jsonb_build_object('reason', 'owner_removed'));
  end if;
  return null;
end;
$$;
create trigger client_users_owner_leaves_google after update of removed_at on public.client_users
  for each row when (old.removed_at is null and new.removed_at is not null and new.role = 'owner')
  execute function private.disconnect_google_with_owner();
revoke all on function private.disconnect_google_with_owner() from public, anon, authenticated, service_role;

revoke all on function private.client_google_owner(text) from public, anon, authenticated, service_role;
revoke all on function public.client_google_connection(text), public.client_google_connect(text, text), public.client_google_choose(text, text, text, text),
  public.client_google_disconnect(text), public.client_google_use(text, text), public.client_google_note(text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.client_google_connection(text), public.client_google_connect(text, text), public.client_google_choose(text, text, text, text),
  public.client_google_disconnect(text), public.client_google_use(text, text), public.client_google_note(text, jsonb) to service_role;
