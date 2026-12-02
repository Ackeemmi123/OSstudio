/* ------------------------------------------------------------------------ */
/* The client app, fixes after the red team: the limit on sign-in codes.    */
/*                                                                          */
/* Before: five requests for a code an hour per address, whoever asked. A   */
/* stranger who knew a café's address asked five times an hour, and the     */
/* owner's own request was answered "too many": nobody new could sign in.   */
/*                                                                          */
/* Now the limit counts what costs something, not who asks:                 */
/*   - One code at a time. While the newest code for an address is still    */
/*     good, asking again makes no new code: the answer carries the same    */
/*     one. So asking uses nothing up, and the code in the person's inbox   */
/*     keeps working whoever else asks.                                     */
/*   - Five code e-mails an hour per address. A code is e-mailed when it is */
/*     made, and once more when it is asked for again a minute or more      */
/*     later. That bounds the mail, and with five tries a code it bounds    */
/*     guessing at 25 tries an hour, as before.                             */
/*   - The fifth e-mail's code stays good until a new e-mail may be sent,   */
/*     so the hour never ends with the inbox holding only dead codes.       */
/* What still closes an address for the rest of the hour: five codes ended  */
/* by wrong tries. That takes 25 wrong tries, not five requests.            */
/*                                                                          */
/* To give the same code again it has to be kept. It is kept as written     */
/* only while it is good, and cleared when it is used or has had its five   */
/* tries. (Its hash was never a secret: six digits have a million values.)  */
/* ------------------------------------------------------------------------ */

alter table public.client_login_codes
  add column code text check (code is null or code ~ '^[0-9]{6}$'),
  -- How many times this code was e-mailed (1 or 2), and when last. Kept for unknown addresses too, so they are limited alike.
  add column mails int not null default 1 check (mails between 1 and 2),
  add column mailed_at timestamptz not null default now();

/*
 * signed_in_at: when the person first signed in. Null: invited, and the
 * invitation is not answered yet.
 * placeholder: an invitation to an address that signs in to another client
 * (20261203001000). It is shown to the owner who made it and is nobody's
 * user: it never gets a code or a session.
 */
alter table public.client_users
  add column signed_in_at timestamptz,
  add column placeholder boolean not null default false,
  add constraint client_users_placeholder_is_staff check (not placeholder or role = 'staff');

/*
 * Someone asks for a sign-in code. Returns {limited: true} when the address
 * has had its five code e-mails this hour and no code of its is still good.
 * Otherwise {limited: false}, and only when the address is a user's: the
 * code, what the e-mail needs, and "mail": whether to send it now (false
 * when the same code was e-mailed a moment ago, or the hour's e-mails are
 * used up; the code already in the inbox is this one). The server gives the
 * visitor the same answer either way. Service role only.
 */
create or replace function public.request_client_login_code(p_email text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_hash text;
  v_user public.client_users;
  v_last public.client_login_codes;
  v_mails int;
  v_oldest timestamptz;
  v_id uuid := gen_random_uuid();
  -- Six digits from 28 random bits of a random UUID.
  v_code text := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))::bit(28)::int) % 1000000)::text, 6, '0');
  v_expires timestamptz := now() + interval '10 minutes';
  v_send boolean := true;
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' then
    return jsonb_build_object('limited', false);
  end if;
  v_hash := private.sha256_hex(v_email);
  -- One request at a time per address, so the counts below cannot be raced past.
  perform pg_advisory_xact_lock(hashtextextended('client_login:' || v_hash, 0));
  delete from public.client_login_codes where created_at < now() - interval '2 days';
  select u.* into v_user from public.client_users u
    join public.client_apps a on a.client_id = u.client_id
    join public.clients c on c.id = u.client_id
    where u.email = v_email and u.removed_at is null and not u.placeholder and a.enabled and c.anonymised_at is null;
  select * into v_last from public.client_login_codes where email_hash = v_hash order by created_at desc, id desc limit 1;
  select coalesce(sum(mails), 0), min(created_at) into v_mails, v_oldest
    from public.client_login_codes where email_hash = v_hash and created_at > now() - interval '1 hour';

  if v_last.id is not null and v_last.used_at is null and v_last.expires_at > now() and v_last.attempts < 5
     and v_last.user_id is not distinct from v_user.id then
    -- The newest code is still good: the same one again. E-mailed once more at most, and never with the hour's last e-mail.
    v_send := v_last.mails < 2 and v_last.mailed_at <= now() - interval '1 minute' and v_mails < 4;
    if v_send then
      update public.client_login_codes set mails = mails + 1, mailed_at = now() where id = v_last.id;
    end if;
    v_code := v_last.code;
  else
    if v_mails >= 5 then
      return jsonb_build_object('limited', true);
    end if;
    -- The hour's last e-mail: its code stays good until the next one may be sent.
    if v_mails = 4 then
      v_expires := greatest(v_expires, v_oldest + interval '1 hour');
    end if;
    insert into public.client_login_codes (id, email_hash, user_id, code_hash, code, expires_at)
    values (v_id, v_hash, v_user.id, case when v_user.id is null then null else private.sha256_hex(v_id::text || ':' || v_code) end,
      case when v_user.id is null then null else v_code end, v_expires);
  end if;
  if v_user.id is null then
    return jsonb_build_object('limited', false);
  end if;
  return jsonb_build_object('limited', false, 'code', v_code, 'mail', v_send, 'email', v_user.email,
    'client', (select c.name from public.clients c where c.id = v_user.client_id),
    -- The main language of the client's published site, for an invitation written before the person has chosen one.
    'locale', (select s.spec -> 'locales' ->> 'default' from public.site_publications p join public.site_specs s on s.id = p.spec_id
      where p.client_id = v_user.client_id and p.status = 'live' order by p.created_at desc limit 1),
    'studio', (select coalesce(nullif(s.brand ->> 'name', ''), s.name) from public.studios s where s.id = v_user.studio_id));
end;
$$;

/*
 * As in 20261203000100, and: a code that was used, or has had its five
 * tries, is no longer kept as written; and the user's first sign-in is
 * noted.
 */
create or replace function public.client_sign_in(p_email text, p_code text) returns jsonb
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
    update public.client_login_codes set attempts = attempts + 1, code = case when attempts + 1 >= 5 then null else code end where id = v_row.id;
    return null;
  end if;
  update public.client_login_codes set used_at = now(), code = null where id = v_row.id;
  select u.* into v_user from public.client_users u
    join public.client_apps a on a.client_id = u.client_id
    join public.clients c on c.id = u.client_id
    where u.id = v_row.user_id and u.removed_at is null and a.enabled and c.anonymised_at is null;
  if v_user.id is null then return null; end if;
  update public.client_users set signed_in_at = now() where id = v_user.id and signed_in_at is null;
  insert into public.client_sessions (user_id, token_hash, expires_at) values (v_user.id, private.sha256_hex(v_token), now() + interval '60 days');
  delete from public.client_sessions where expires_at < now() - interval '30 days';
  return jsonb_build_object('token', v_token, 'role', v_user.role);
end;
$$;
