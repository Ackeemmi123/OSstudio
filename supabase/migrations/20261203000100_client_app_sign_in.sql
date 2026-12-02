/* ------------------------------------------------------------------------ */
/* The client app, part 1: who may use it and how they sign in.             */
/*                                                                          */
/* A client's own people (an owner, and one staff member the owner          */
/* invites) sign in to the client app with their e-mail and a six-digit     */
/* code. They are not Supabase Auth users: any Auth user may call           */
/* create_studio, and a client must never reach Studio OS's own functions.  */
/* Like the client portal, a session is a long random token of which only   */
/* the hash is kept, and every function a client's request reaches takes    */
/* that token and finds the client itself. A client never sends a client    */
/* id. Nobody but these functions can read or write the tables below,       */
/* except that the studio's members read who the users are and the log.     */
/* ------------------------------------------------------------------------ */

/* Whether a client has the app, and whether its people may publish. */
create table public.client_apps (
  client_id uuid primary key,
  studio_id uuid not null,
  enabled boolean not null default false,
  -- Turned off by a studio member to stop a client's publishing at once; signing in still works.
  publishing_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade
);

/* The client's people. One owner and at most one staff member at a time. */
create table public.client_users (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null,
  client_id uuid not null,
  -- Lower case. An address belongs to one client at a time, so signing in needs nothing but the address.
  email text not null check (email = lower(email) and char_length(email) <= 254 and email ~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$'),
  role text not null check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade
);
create unique index client_users_one_address on public.client_users (email) where removed_at is null;
create unique index client_users_one_per_role on public.client_users (client_id, role) where removed_at is null;

/*
 * Every request for a code, by the hash of the address, so that five an
 * hour is the limit for an address whether or not it is a user's. A request
 * for an unknown address is kept without a user or a code, and no e-mail
 * is sent. Only the code's hash is kept; it works for 10 minutes and takes
 * five wrong tries.
 */
create table public.client_login_codes (
  id uuid primary key default gen_random_uuid(),
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid references public.client_users (id) on delete cascade,
  code_hash text check (code_hash is null or code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempts int not null default 0,
  used_at timestamptz
);
create index client_login_codes_address on public.client_login_codes (email_hash, created_at desc);

/* A signed-in device. Only the token's hash is kept; it works for 60 days. */
create table public.client_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.client_users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint expires_after_creation check (expires_at > created_at)
);
create index client_sessions_user on public.client_sessions (user_id);

/*
 * The client app's log: who did what, what it was before and after, and
 * when. Rows are only ever added. Anonymising the client removes them,
 * since they name the client's people.
 */
create table public.client_changes (
  id bigint generated always as identity primary key,
  studio_id uuid not null,
  client_id uuid not null,
  -- {kind: 'client', userId, email, role}, {kind: 'human', name, userId} for a studio member, or {kind: 'system'}.
  actor jsonb not null check (jsonb_typeof(actor) = 'object'),
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  before jsonb,
  after jsonb,
  -- What else is worth knowing: why a publish failed, how long it took.
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (client_id, studio_id) references public.clients (id, studio_id) on delete cascade
);
create index client_changes_client on public.client_changes (client_id, created_at desc);

create function private.guard_client_changes() returns trigger
  language plpgsql set search_path = '' as $$
begin
  -- Removed with the client itself (a cascade), or when the client is anonymised; never otherwise.
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 or nullif(current_setting('studio_os.anonymising_client', true), '') = old.client_id::text then
      return old;
    end if;
  end if;
  raise exception 'The client app''s log is append-only.' using errcode = '42501';
end;
$$;
create trigger client_changes_append_only before update or delete on public.client_changes
  for each row execute function private.guard_client_changes();
create trigger client_changes_no_truncate before truncate on public.client_changes
  for each statement execute function private.guard_client_changes();

revoke all on public.client_apps, public.client_users, public.client_login_codes, public.client_sessions, public.client_changes
  from public, anon, authenticated, service_role;
grant select on public.client_apps, public.client_users, public.client_changes to authenticated;
alter table public.client_apps enable row level security;
alter table public.client_users enable row level security;
alter table public.client_login_codes enable row level security;
alter table public.client_sessions enable row level security;
alter table public.client_changes enable row level security;
create policy "members read" on public.client_apps for select to authenticated using (private.is_member(studio_id));
create policy "members read" on public.client_users for select to authenticated using (private.is_member(studio_id));
create policy "members read" on public.client_changes for select to authenticated using (private.is_member(studio_id));

/* ------------------------------------------------------------------------ */
/* Helpers                                                                   */
/* ------------------------------------------------------------------------ */

create function private.sha256_hex(p_text text) returns text
  language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_text, 'UTF8')), 'hex');
$$;

/* The studio member calling, as the log and the activity feed name them. */
create function private.calling_member(p_studio uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', 'human', 'userId', auth.uid(),
    'name', coalesce((select display_name from public.studio_members where studio_id = p_studio and user_id = auth.uid()), 'Studio member'));
$$;

/* A client user as the log names them. */
create function private.client_actor(p_user public.client_users) returns jsonb
  language sql immutable set search_path = '' as $$
  select jsonb_build_object('kind', 'client', 'userId', p_user.id, 'email', p_user.email, 'role', p_user.role);
$$;

/*
 * The user a session token belongs to, or nothing: the token is unknown,
 * expired or signed out, the user was removed, the client's app is turned
 * off, or the client is anonymised. All of those look the same.
 */
create function private.client_session_user(p_token text) returns public.client_users
  language sql stable security definer set search_path = '' as $$
  select u.* from public.client_sessions s
    join public.client_users u on u.id = s.user_id
    join public.client_apps a on a.client_id = u.client_id
    join public.clients c on c.id = u.client_id
  where p_token ~ '^[0-9a-f]{64}$'
    and s.token_hash = private.sha256_hex(p_token)
    and s.revoked_at is null and s.expires_at > now()
    and u.removed_at is null and a.enabled and c.anonymised_at is null;
$$;

/* Removes one of the client's users: they can no longer sign in, and every device is signed out. */
create function private.remove_client_user(p_user public.client_users, p_actor jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  update public.client_users set removed_at = now() where id = p_user.id and removed_at is null;
  update public.client_sessions set revoked_at = now() where user_id = p_user.id and revoked_at is null;
  delete from public.client_login_codes where user_id = p_user.id;
  insert into public.client_changes (studio_id, client_id, actor, action, before)
  values (p_user.studio_id, p_user.client_id, p_actor, 'user.removed', jsonb_build_object('email', p_user.email, 'role', p_user.role));
end;
$$;

/* Adds a user to a client; refuses an address that is not one, or that is already a user somewhere. */
create function private.add_client_user(p_studio uuid, p_client uuid, p_email text, p_role text, p_actor jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' then
    raise exception 'That is not an e-mail address.' using errcode = '22023';
  end if;
  if exists (select 1 from public.client_users where email = v_email and removed_at is null) then
    raise exception 'That address already signs in to the client app.' using errcode = '23505';
  end if;
  insert into public.client_users (studio_id, client_id, email, role) values (p_studio, p_client, v_email, p_role);
  insert into public.client_changes (studio_id, client_id, actor, action, after)
  values (p_studio, p_client, p_actor, 'user.invited', jsonb_build_object('email', v_email, 'role', p_role));
end;
$$;

/* ------------------------------------------------------------------------ */
/* The studio's side: owners turn the app on and invite the client's owner.  */
/* ------------------------------------------------------------------------ */

/* A studio owner turns the client app on or off for a client. Off signs nobody out for good: on again, their sessions work again. */
create function public.set_client_app(p_client uuid, p_enabled boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_studio uuid;
  v_before boolean;
begin
  select studio_id into v_studio from public.clients where id = p_client and anonymised_at is null;
  if v_studio is null or not private.is_owner(v_studio) then
    raise exception 'This client does not exist, or you are not an owner of its studio.' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'Say whether the client app is on or off.' using errcode = '22023';
  end if;
  select enabled into v_before from public.client_apps where client_id = p_client;
  insert into public.client_apps (client_id, studio_id, enabled) values (p_client, v_studio, p_enabled)
    on conflict (client_id) do update set enabled = excluded.enabled, updated_at = now();
  if coalesce(v_before, false) = p_enabled then return; end if;
  insert into public.client_changes (studio_id, client_id, actor, action, before, after)
  values (v_studio, p_client, private.calling_member(v_studio), 'app.switched', to_jsonb(coalesce(v_before, false)), to_jsonb(p_enabled));
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), v_studio, 'client', p_client, 'client_app.switched',
    case when p_enabled then 'Turned the client app on' else 'Turned the client app off' end, private.calling_member(v_studio));
end;
$$;

/*
 * A studio owner names the client's owner by e-mail. An earlier owner is
 * removed and signed out. The server then sends the address its first
 * sign-in code, which is the invitation.
 */
create function public.invite_client_owner(p_client uuid, p_email text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_studio uuid;
  v_old public.client_users;
  v_actor jsonb;
begin
  select studio_id into v_studio from public.clients where id = p_client and anonymised_at is null;
  if v_studio is null or not private.is_owner(v_studio) then
    raise exception 'This client does not exist, or you are not an owner of its studio.' using errcode = '42501';
  end if;
  if not coalesce((select enabled from public.client_apps where client_id = p_client), false) then
    raise exception 'Turn the client app on for this client first.' using errcode = '22023';
  end if;
  v_actor := private.calling_member(v_studio);
  select * into v_old from public.client_users where client_id = p_client and role = 'owner' and removed_at is null;
  if v_old.id is not null then
    if v_old.email = lower(btrim(coalesce(p_email, ''))) then return; end if;
    perform private.remove_client_user(v_old, v_actor);
  end if;
  perform private.add_client_user(v_studio, p_client, p_email, 'owner', v_actor);
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), v_studio, 'client', p_client, 'client_app.invited', 'Invited the client''s owner to the client app', v_actor);
end;
$$;

/* A studio owner removes one of the client's users, who is signed out everywhere. */
create function public.remove_client_user(p_user uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users;
begin
  select * into v_user from public.client_users where id = p_user and removed_at is null;
  if v_user.id is null or not private.is_owner(v_user.studio_id) then
    raise exception 'This user does not exist, or you are not an owner of its studio.' using errcode = '42501';
  end if;
  perform private.remove_client_user(v_user, private.calling_member(v_user.studio_id));
end;
$$;

/* ------------------------------------------------------------------------ */
/* Signing in. Service role only: the server calls these for a client.      */
/* ------------------------------------------------------------------------ */

/*
 * Someone asks for a sign-in code. Returns {limited: true} after five
 * requests in an hour for the address, whoever it belongs to. Otherwise
 * {limited: false}, and only when the address is a user's: the code to
 * e-mail, with what the e-mail needs. The server gives the visitor the same
 * answer either way, so the app never says whether an address is known.
 */
create function public.request_client_login_code(p_email text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_hash text;
  v_user public.client_users;
  v_id uuid := gen_random_uuid();
  -- Six digits from 28 random bits of a random UUID.
  v_code text := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))::bit(28)::int) % 1000000)::text, 6, '0');
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' then
    return jsonb_build_object('limited', false);
  end if;
  v_hash := private.sha256_hex(v_email);
  -- One request at a time per address, so the count below cannot be raced past.
  perform pg_advisory_xact_lock(hashtextextended('client_login:' || v_hash, 0));
  delete from public.client_login_codes where created_at < now() - interval '2 days';
  if (select count(*) from public.client_login_codes where email_hash = v_hash and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('limited', true);
  end if;
  select u.* into v_user from public.client_users u
    join public.client_apps a on a.client_id = u.client_id
    join public.clients c on c.id = u.client_id
    where u.email = v_email and u.removed_at is null and a.enabled and c.anonymised_at is null;
  insert into public.client_login_codes (id, email_hash, user_id, code_hash, expires_at)
  values (v_id, v_hash, v_user.id, case when v_user.id is null then null else private.sha256_hex(v_id::text || ':' || v_code) end, now() + interval '10 minutes');
  if v_user.id is null then
    return jsonb_build_object('limited', false);
  end if;
  return jsonb_build_object('limited', false, 'code', v_code, 'email', v_user.email,
    'client', (select c.name from public.clients c where c.id = v_user.client_id),
    -- The main language of the client's published site, for an invitation written before the person has chosen one.
    'locale', (select s.spec -> 'locales' ->> 'default' from public.site_publications p join public.site_specs s on s.id = p.spec_id
      where p.client_id = v_user.client_id and p.status = 'live' order by p.created_at desc limit 1),
    'studio', (select coalesce(nullif(s.brand ->> 'name', ''), s.name) from public.studios s where s.id = v_user.studio_id));
end;
$$;

/*
 * Signs in with the newest code sent to the address. Returns the session
 * token, once, or null: for a wrong code, an old code, a sixth try, an
 * unknown address and a removed user alike. A wrong try is counted even
 * when the code is no longer good, and it never raises, so the count stays.
 */
create function public.client_sign_in(p_email text, p_code text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_hash text := private.sha256_hex(v_email);
  v_row public.client_login_codes;
  v_user public.client_users;
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if coalesce(p_code, '') !~ '^[0-9]{6}$' or char_length(v_email) > 254 then return null; end if;
  -- One try at a time per address, so parallel guesses cannot share one count.
  perform pg_advisory_xact_lock(hashtextextended('client_login:' || v_hash, 0));
  select * into v_row from public.client_login_codes where email_hash = v_hash order by created_at desc, id desc limit 1;
  if v_row.id is null then return null; end if;
  if v_row.used_at is not null or v_row.expires_at <= now() or v_row.attempts >= 5 or v_row.code_hash is null
     or v_row.code_hash <> private.sha256_hex(v_row.id::text || ':' || p_code) then
    update public.client_login_codes set attempts = attempts + 1 where id = v_row.id;
    return null;
  end if;
  update public.client_login_codes set used_at = now() where id = v_row.id;
  select u.* into v_user from public.client_users u
    join public.client_apps a on a.client_id = u.client_id
    join public.clients c on c.id = u.client_id
    where u.id = v_row.user_id and u.removed_at is null and a.enabled and c.anonymised_at is null;
  if v_user.id is null then return null; end if;
  insert into public.client_sessions (user_id, token_hash, expires_at) values (v_user.id, private.sha256_hex(v_token), now() + interval '60 days');
  delete from public.client_sessions where expires_at < now() - interval '30 days';
  return jsonb_build_object('token', v_token, 'role', v_user.role);
end;
$$;

/* Signs one device out. Says nothing about whether the token was a session. */
create function public.client_sign_out(p_token text) returns void
  language sql security definer set search_path = '' as $$
  update public.client_sessions set revoked_at = now()
  where p_token ~ '^[0-9a-f]{64}$' and token_hash = private.sha256_hex(p_token) and revoked_at is null;
$$;

/* The client's owner invites the one staff member. The server then sends the address its first code. */
create function public.client_invite_staff(p_token text, p_email text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if v_user.role <> 'owner' then
    raise exception 'Only the owner can invite staff.' using errcode = '42501';
  end if;
  if exists (select 1 from public.client_users where client_id = v_user.client_id and role = 'staff' and removed_at is null) then
    raise exception 'There is already a staff member. Remove them first.' using errcode = '23505';
  end if;
  perform private.add_client_user(v_user.studio_id, v_user.client_id, p_email, 'staff', private.client_actor(v_user));
end;
$$;

/* The client's owner removes the staff member, who is signed out everywhere. */
create function public.client_remove_staff(p_token text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_staff public.client_users;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if v_user.role <> 'owner' then
    raise exception 'Only the owner can remove staff.' using errcode = '42501';
  end if;
  select * into v_staff from public.client_users where client_id = v_user.client_id and role = 'staff' and removed_at is null;
  if v_staff.id is null then return; end if;
  perform private.remove_client_user(v_staff, private.client_actor(v_user));
end;
$$;

revoke all on function private.sha256_hex(text), private.calling_member(uuid), private.client_actor(public.client_users),
  private.client_session_user(text), private.remove_client_user(public.client_users, jsonb),
  private.add_client_user(uuid, uuid, text, text, jsonb), private.guard_client_changes() from public, anon, authenticated, service_role;
revoke all on function public.set_client_app(uuid, boolean), public.invite_client_owner(uuid, text), public.remove_client_user(uuid),
  public.request_client_login_code(text), public.client_sign_in(text, text), public.client_sign_out(text),
  public.client_invite_staff(text, text), public.client_remove_staff(text) from public, anon, authenticated, service_role;
grant execute on function public.set_client_app(uuid, boolean), public.invite_client_owner(uuid, text), public.remove_client_user(uuid) to authenticated;
grant execute on function public.request_client_login_code(text), public.client_sign_in(text, text), public.client_sign_out(text),
  public.client_invite_staff(text, text), public.client_remove_staff(text) to service_role;
