/* ------------------------------------------------------------------------ */
/* The client app, fixes after the red team: inviting people.               */
/*                                                                          */
/* An address signs in to one client, so "invite staff" refused an address  */
/* that was a user anywhere. That made it two things it must not be:        */
/*   - a way to ask, address by address, who uses the client app at other   */
/*     clients (the People screen said "already has access");               */
/*   - a way to hold an address: once a client's owner had invited it as    */
/*     staff, no studio could make it the owner of its own client.          */
/*                                                                          */
/* Now:                                                                     */
/*   - To the inviting owner, an address that signs in somewhere else looks */
/*     exactly like one that is free: the invitation is kept and shown      */
/*     ("placeholder"), and can be removed. It never signs anyone in, and   */
/*     no e-mail goes to the address.                                       */
/*   - A staff invitation nobody has answered (no sign-in yet) holds its    */
/*     address only loosely: a studio that names the address as the owner   */
/*     of one of its clients gets it at once, and after 14 days another     */
/*     client's invitation gets it. The first inviter still sees their      */
/*     invitation, as a placeholder.                                        */
/*   - A new invitation takes the place of one nobody has answered, so     */
/*     the answer to "invite" never depends on what was invited before.     */
/*     A staff member who has signed in must still be removed first.        */
/*   - Staff go with the owner who invited them: when the studio names a    */
/*     new owner or removes the owner, the staff member is removed too.     */
/*   - An owner can invite five times a day, so inviting and removing in a  */
/*     loop cannot send code e-mails to any number of addresses.            */
/* The column client_users.placeholder and the first sign-in                */
/* (signed_in_at) are added in 20261203000900.                              */
/* ------------------------------------------------------------------------ */

/* An address is one user's. A placeholder is nobody's user, so it does not count. */
drop index public.client_users_one_address;
create unique index client_users_one_address on public.client_users (email) where removed_at is null and not placeholder;

/*
 * As in 20261203000100, and: a staff invitation nobody has answered gives
 * way (it becomes a placeholder for its inviter) to a studio naming the
 * address as an owner, or to any invitation once it is 14 days old.
 * Requests for a code that were counted while the address was nobody's are
 * not held against its new user. Raises 23505 with the detail 'taken' when
 * the address is another's, 'own' when it is already this client's user.
 */
create or replace function private.add_client_user(p_studio uuid, p_client uuid, p_email text, p_role text, p_actor jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_other public.client_users;
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' then
    raise exception 'That is not an e-mail address.' using errcode = '22023';
  end if;
  -- One invitation or sign-in at a time per address.
  perform pg_advisory_xact_lock(hashtextextended('client_login:' || private.sha256_hex(v_email), 0));
  select * into v_other from public.client_users where email = v_email and removed_at is null and not placeholder;
  if v_other.id is not null then
    if v_other.client_id <> p_client and v_other.role = 'staff' and v_other.signed_in_at is null
       and (p_role = 'owner' or v_other.created_at < now() - interval '14 days') then
      -- Nobody answered that invitation. Its inviter keeps seeing it; the address is free.
      update public.client_users set placeholder = true where id = v_other.id;
      delete from public.client_login_codes where user_id = v_other.id;
    else
      raise exception 'That address already signs in to the client app.' using errcode = '23505',
        detail = case when v_other.client_id = p_client then 'own' else 'taken' end;
    end if;
  end if;
  delete from public.client_login_codes where email_hash = private.sha256_hex(v_email) and user_id is null;
  insert into public.client_users (studio_id, client_id, email, role) values (p_studio, p_client, v_email, p_role);
  insert into public.client_changes (studio_id, client_id, actor, action, after)
  values (p_studio, p_client, p_actor, 'user.invited', jsonb_build_object('email', v_email, 'role', p_role));
end;
$$;

/*
 * What every invitation by a client's owner must pass first, in this order,
 * whatever the address is: signed in, the owner, no staff member who has
 * signed in, and not the day's sixth invitation (54000). An earlier
 * invitation that nobody answered is then removed, to make room for the new
 * one. Returns the owner.
 */
create function private.client_staff_inviter(p_token text) returns public.client_users
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_staff public.client_users;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if v_user.role <> 'owner' then
    raise exception 'Only the owner can invite staff.' using errcode = '42501';
  end if;
  -- One invitation at a time per client, so the count below cannot be raced past.
  perform pg_advisory_xact_lock(hashtextextended('client_invite:' || v_user.client_id::text, 0));
  select * into v_staff from public.client_users where client_id = v_user.client_id and role = 'staff' and removed_at is null;
  if v_staff.signed_in_at is not null then
    raise exception 'There is already a staff member. Remove them first.' using errcode = '23505', detail = 'staff_exists';
  end if;
  if (select count(*) from public.client_changes where client_id = v_user.client_id and action = 'user.invited' and actor ->> 'kind' = 'client'
        and (created_at at time zone 'Europe/Helsinki')::date = (now() at time zone 'Europe/Helsinki')::date) >= 5 then
    raise exception 'That is all the invitations for today. Try again tomorrow.' using errcode = '54000';
  end if;
  if v_staff.id is not null then
    perform private.remove_client_user(v_staff, private.client_actor(v_user));
  end if;
  return v_user;
end;
$$;

/* As in 20261203000100, with the checks above. The server then sends the address its first code. */
create or replace function public.client_invite_staff(p_token text, p_email text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_staff_inviter(p_token);
begin
  perform private.add_client_user(v_user.studio_id, v_user.client_id, p_email, 'staff', private.client_actor(v_user));
end;
$$;

/*
 * The owner invited an address that signs in to another client
 * (client_invite_staff answered 23505 'taken'). The invitation is kept as a
 * placeholder, so the owner sees what they would see for any address: one
 * invited staff member, who can be removed. It is written to the log like
 * any invitation and counts towards the day's five. Returns {"mail": false}:
 * nothing is sent to the address. If the address has become free meanwhile,
 * it is invited for real and the answer is {"mail": true}. Service role only.
 */
create function public.client_hold_staff_invitation(p_token text, p_email text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_staff_inviter(p_token);
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' then
    raise exception 'That is not an e-mail address.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.client_users where email = v_email and removed_at is null and not placeholder and client_id <> v_user.client_id) then
    perform private.add_client_user(v_user.studio_id, v_user.client_id, v_email, 'staff', private.client_actor(v_user));
    return jsonb_build_object('mail', true);
  end if;
  insert into public.client_users (studio_id, client_id, email, role, placeholder) values (v_user.studio_id, v_user.client_id, v_email, 'staff', true);
  insert into public.client_changes (studio_id, client_id, actor, action, after)
  values (v_user.studio_id, v_user.client_id, private.client_actor(v_user), 'user.invited', jsonb_build_object('email', v_email, 'role', 'staff'));
  return jsonb_build_object('mail', false);
end;
$$;

/* The client's staff member, placeholder or not, leaves with the owner who invited them. */
create function private.remove_client_staff(p_client uuid, p_actor jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.client_users;
begin
  for v_staff in select * from public.client_users where client_id = p_client and role = 'staff' and removed_at is null loop
    perform private.remove_client_user(v_staff, p_actor);
  end loop;
end;
$$;

/* As in 20261203000100, and: the earlier owner's staff member is removed and signed out with them. */
create or replace function public.invite_client_owner(p_client uuid, p_email text) returns void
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
  -- Added: whoever the earlier owner let in does not stay under the new one.
  perform private.remove_client_staff(p_client, v_actor);
  perform private.add_client_user(v_studio, p_client, p_email, 'owner', v_actor);
  insert into public.activity_events (id, studio_id, entity_type, entity_id, event_type, description, actor)
  values (gen_random_uuid(), v_studio, 'client', p_client, 'client_app.invited', 'Invited the client''s owner to the client app', v_actor);
end;
$$;

/* As in 20261203000100, and: removing the owner removes their staff member too. */
create or replace function public.remove_client_user(p_user uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users;
begin
  select * into v_user from public.client_users where id = p_user and removed_at is null;
  if v_user.id is null or not private.is_owner(v_user.studio_id) then
    raise exception 'This user does not exist, or you are not an owner of its studio.' using errcode = '42501';
  end if;
  perform private.remove_client_user(v_user, private.calling_member(v_user.studio_id));
  if v_user.role = 'owner' then
    perform private.remove_client_staff(v_user.client_id, private.calling_member(v_user.studio_id));
  end if;
end;
$$;

revoke all on function private.client_staff_inviter(text), private.remove_client_staff(uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.client_hold_staff_invitation(text, text) from public, anon, authenticated, service_role;
grant execute on function public.client_hold_staff_invitation(text, text) to service_role;
