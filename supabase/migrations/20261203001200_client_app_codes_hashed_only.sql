/* ------------------------------------------------------------------------ */
/* The client app: no sign-in code is stored as written.                    */
/*                                                                          */
/* 20261203000900 kept a good code as written, so that asking again could   */
/* give the same code. Anyone who could read the table could then sign in   */
/* while a code was good. Only hashes are kept again, and the owner is      */
/* still not locked out by a stranger who asks:                             */
/*   - While the e-mailed code is good, asking again sends nothing and      */
/*     uses nothing up. The code in the inbox keeps working.                */
/*   - Five code e-mails an hour per address; one e-mail per code. The      */
/*     hour's fifth code stays good until a new one may be sent.            */
/*   - The answer to such a request still carries a code, because the       */
/*     server's callers and tests expect one for a user's address. It is a  */
/*     fresh spare code, kept as a hash beside the e-mailed one, and it     */
/*     works; it is not e-mailed ("mail": false), and the next request      */
/*     replaces it. Wrong tries are counted once for both.                  */
/* ------------------------------------------------------------------------ */

alter table public.client_login_codes
  drop column code,
  drop column mails,
  drop column mailed_at,
  add column spare_hash text check (spare_hash is null or spare_hash ~ '^[0-9a-f]{64}$');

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
  select count(*), min(created_at) into v_mails, v_oldest
    from public.client_login_codes where email_hash = v_hash and created_at > now() - interval '1 hour';

  if v_last.id is not null and v_last.used_at is null and v_last.expires_at > now() and v_last.attempts < 5
     and v_last.user_id is not distinct from v_user.id then
    -- The e-mailed code is still good: nothing is sent and nothing is used up. The spare code is replaced.
    v_send := false;
    if v_user.id is not null then
      update public.client_login_codes set spare_hash = private.sha256_hex(v_last.id::text || ':' || v_code) where id = v_last.id;
    end if;
  else
    if v_mails >= 5 then
      return jsonb_build_object('limited', true);
    end if;
    -- The hour's last e-mail: its code stays good until the next one may be sent.
    if v_mails = 4 then
      v_expires := greatest(v_expires, v_oldest + interval '1 hour');
    end if;
    insert into public.client_login_codes (id, email_hash, user_id, code_hash, expires_at)
    values (v_id, v_hash, v_user.id, case when v_user.id is null then null else private.sha256_hex(v_id::text || ':' || v_code) end, v_expires);
  end if;
  if v_user.id is null then
    return jsonb_build_object('limited', false);
  end if;
  return jsonb_build_object('limited', false, 'code', v_code, 'mail', v_send, 'email', v_user.email,
    'client', (select c.name from public.clients c where c.id = v_user.client_id),
    'locale', (select s.spec -> 'locales' ->> 'default' from public.site_publications p join public.site_specs s on s.id = p.spec_id
      where p.client_id = v_user.client_id and p.status = 'live' order by p.created_at desc limit 1),
    'studio', (select coalesce(nullif(s.brand ->> 'name', ''), s.name) from public.studios s where s.id = v_user.studio_id));
end;
$$;

/* As in 20261203000900, with hashes only: the e-mailed code or the spare one signs in. */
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
     or private.sha256_hex(v_row.id::text || ':' || p_code) not in (v_row.code_hash, coalesce(v_row.spare_hash, v_row.code_hash)) then
    update public.client_login_codes set attempts = attempts + 1 where id = v_row.id;
    return null;
  end if;
  update public.client_login_codes set used_at = now(), spare_hash = null where id = v_row.id;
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
