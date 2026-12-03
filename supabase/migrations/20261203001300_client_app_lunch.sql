/* ------------------------------------------------------------------------ */
/* The client app, part 3: the lunch menu ("Päivän lounas").                */
/*                                                                          */
/* A content version may now hold, beside "hours", "offers" and "products": */
/*   "lunch": {"language": "fi", "days": [{"date": "2026-12-07", "dishes":  */
/*            [{"words": {"fi": "Lohikeitto", "sv": "Laxsoppa"},            */
/*              "diets": ["L", "G"], "price": 1290}]}]}                     */
/* a café's or restaurant's lunch day by day: each dish's name in the       */
/* language the client wrote in and in the translations that passed the     */
/* checks, its diet marks, and perhaps a price in cents.                    */
/*                                                                          */
/* The way to the site is the one of parts 1 and 2 (start_client_change →   */
/* build → finish_client_publish). What changes here:                       */
/*   - the checks know the new kind;                                        */
/*   - a day's lunch that is over is dropped from a new version, and the    */
/*     nightly rebuild takes it off the site the next morning;              */
/*   - the app's state carries the lunch, and "lunch" is one of the kinds   */
/*     a change may name and may be said to have changed.                   */
/* No table changes. No existing row changes.                               */
/* ------------------------------------------------------------------------ */

/*
 * What is wrong with a lunch menu, or null. One entry per day in order of
 * date, from today (in Finland) to 13 days ahead, at most 14; one to eight
 * dishes a day; a dish's name in the language the client wrote in, each
 * name short and without markup; known diet marks, each once; a price that
 * is a whole number of cents up to 999,99 €.
 */
create function private.client_lunch_problem(p_lunch jsonb) returns text
  language plpgsql stable set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Europe/Helsinki')::date;
  v_day jsonb;
  v_dish jsonb;
  v_locale text;
  v_language text;
  v_problem text;
  v_date date;
  v_last date;
begin
  if jsonb_typeof(p_lunch) is distinct from 'object' or not (private.jsonb_keys(p_lunch) <@ array['days', 'language'])
     or not (p_lunch ?& array['days', 'language']) then return 'shape'; end if;
  if jsonb_typeof(p_lunch -> 'language') <> 'string' or (p_lunch ->> 'language') not in ('fi', 'sv', 'en')
     or jsonb_typeof(p_lunch -> 'days') <> 'array' then return 'shape'; end if;
  v_language := p_lunch ->> 'language';
  -- A lunch without days is no lunch: the tidy below takes the key away before this is asked.
  if jsonb_array_length(p_lunch -> 'days') < 1 then return 'shape'; end if;
  if jsonb_array_length(p_lunch -> 'days') > 14 then return 'too_many_days'; end if;
  for v_day in select d.day from jsonb_array_elements(p_lunch -> 'days') with ordinality as d(day, place) order by d.place loop
    if jsonb_typeof(v_day) <> 'object' or not (private.jsonb_keys(v_day) <@ array['date', 'dishes'])
       or not (v_day ?& array['date', 'dishes']) then return 'shape'; end if;
    if jsonb_typeof(v_day -> 'date') <> 'string' or not private.client_is_date(v_day ->> 'date') then return 'date'; end if;
    v_date := (v_day ->> 'date')::date;
    -- One entry per day, the earliest first.
    if v_last is not null and v_date <= v_last then return 'shape'; end if;
    v_last := v_date;
    if v_date < v_today then return 'ended'; end if;
    if v_date - v_today > 13 then return 'too_far'; end if;
    if jsonb_typeof(v_day -> 'dishes') <> 'array' or jsonb_array_length(v_day -> 'dishes') < 1 then return 'shape'; end if;
    if jsonb_array_length(v_day -> 'dishes') > 8 then return 'too_many_dishes'; end if;
    for v_dish in select * from jsonb_array_elements(v_day -> 'dishes') loop
      if jsonb_typeof(v_dish) <> 'object' or not (private.jsonb_keys(v_dish) <@ array['diets', 'price', 'words'])
         or jsonb_typeof(v_dish -> 'words') is distinct from 'object'
         or not (private.jsonb_keys(v_dish -> 'words') <@ array['en', 'fi', 'sv'])
         or not (v_dish -> 'words' ? v_language) then return 'shape'; end if;
      for v_locale in select * from jsonb_object_keys(v_dish -> 'words') loop
        v_problem := private.client_text_problem(v_dish -> 'words' -> v_locale, 80);
        if v_problem is not null then return 'dish_' || v_problem; end if;
      end loop;
      if v_dish ? 'diets' then
        if jsonb_typeof(v_dish -> 'diets') <> 'array' or jsonb_array_length(v_dish -> 'diets') < 1
           or exists (select 1 from jsonb_array_elements(v_dish -> 'diets') m(mark)
                where jsonb_typeof(m.mark) <> 'string' or (m.mark #>> '{}') not in ('L', 'VL', 'G', 'M', 'VE', 'VEG'))
           or (select count(distinct m.mark) from jsonb_array_elements(v_dish -> 'diets') m(mark)) <> jsonb_array_length(v_dish -> 'diets') then
          return 'diets';
        end if;
      end if;
      if v_dish ? 'price' then
        if jsonb_typeof(v_dish -> 'price') <> 'number' or (v_dish ->> 'price') !~ '^[0-9]{1,5}$' or (v_dish ->> 'price')::int < 1 then
          return 'price';
        end if;
      end if;
    end loop;
  end loop;
  return null;
end;
$$;

/*
 * As in 20261203000500, and: "lunch" with its own check. The size a version
 * may have goes from 60 to 120 kB, since two weeks of lunch in three
 * languages is a list of some length. And content with nothing in it is no
 * longer refused: it is what is left when a client whose only content was
 * the lunch takes the lunch away. (A change that changes nothing is still
 * refused before this is asked, as "unchanged".)
 */
create or replace function private.client_content_problem(p_content jsonb, p_client uuid) returns text
  language plpgsql stable set search_path = '' as $$
declare
  v_problem text;
begin
  if jsonb_typeof(p_content) is distinct from 'object'
     or not (private.jsonb_keys(p_content) <@ array['hours', 'lunch', 'offers', 'products']) then return 'shape'; end if;
  if pg_column_size(p_content) > 120000 then return 'shape'; end if;
  if p_content ? 'hours' then
    v_problem := private.client_hours_problem(p_content -> 'hours');
    if v_problem is not null then return v_problem; end if;
  end if;
  if p_content ? 'offers' then
    v_problem := private.client_offers_problem(p_content -> 'offers', p_client);
    if v_problem is not null then return v_problem; end if;
  end if;
  if p_content ? 'products' then
    v_problem := private.client_products_problem(p_content -> 'products', p_client);
    if v_problem is not null then return v_problem; end if;
  end if;
  if p_content ? 'lunch' then
    v_problem := private.client_lunch_problem(p_content -> 'lunch');
    if v_problem is not null then return v_problem; end if;
  end if;
  return null;
end;
$$;

/*
 * As in 20261203000500, and: the days of lunch that are over on p_today are
 * dropped, and a lunch with no day left goes altogether (so does one sent
 * without days, which is how a client takes the lunch away).
 */
create or replace function private.client_content_tidy(p_content jsonb, p_today date) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  v_out jsonb := p_content;
  v_today text := to_char(p_today, 'YYYY-MM-DD');
  v_id text;
  v_note jsonb;
  v_products jsonb := '{}'::jsonb;
  v_days jsonb;
begin
  if jsonb_typeof(p_content) is distinct from 'object' then return p_content; end if;
  if jsonb_typeof(p_content -> 'offers') = 'array' then
    v_out := jsonb_set(v_out, '{offers}', coalesce((select jsonb_agg(o.offer order by o.place)
      from jsonb_array_elements(p_content -> 'offers') with ordinality as o(offer, place)
      -- Only an offer whose last day is a real date that has passed. Anything else is left for the checks to refuse.
      where not private.client_is_date(o.offer ->> 'to') or (o.offer ->> 'to') >= v_today), '[]'::jsonb));
  end if;
  if jsonb_typeof(p_content -> 'products') = 'object' then
    for v_id, v_note in select * from jsonb_each(p_content -> 'products') loop
      -- Only a mark of an earlier day, and with it a note that was nothing but the mark. Anything else is left for the checks.
      if jsonb_typeof(v_note) = 'object' and private.client_is_date(v_note ->> 'soldOutOn') and (v_note ->> 'soldOutOn') < v_today then
        v_note := v_note - 'soldOutOn';
        if v_note = '{}'::jsonb then continue; end if;
      end if;
      v_products := v_products || jsonb_build_object(v_id, v_note);
    end loop;
    v_out := jsonb_set(v_out, '{products}', v_products);
  end if;
  -- Added: only a day of lunch whose date is a real date that has passed. Anything else is left for the checks.
  if jsonb_typeof(p_content -> 'lunch') = 'object' and jsonb_typeof(p_content -> 'lunch' -> 'days') = 'array' then
    v_days := coalesce((select jsonb_agg(d.day order by d.place)
      from jsonb_array_elements(p_content -> 'lunch' -> 'days') with ordinality as d(day, place)
      where jsonb_typeof(d.day) <> 'object' or not private.client_is_date(d.day ->> 'date') or (d.day ->> 'date') >= v_today), '[]'::jsonb);
    if v_days = '[]'::jsonb then
      v_out := v_out - 'lunch';
    else
      v_out := jsonb_set(v_out, '{lunch,days}', v_days);
    end if;
  end if;
  return v_out;
end;
$$;

/* As in 20261203000500, and: 'lunch' is one of the kinds. */
create or replace function private.client_content_changed(p_before jsonb, p_after jsonb) returns jsonb
  language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(k.kind order by k.kind), '[]'::jsonb) from unnest(array['hours', 'lunch', 'offers', 'products']) as k(kind)
    where coalesce(p_before, '{}'::jsonb) -> k.kind is distinct from coalesce(p_after, '{}'::jsonb) -> k.kind;
$$;

/* As in 20261203000800, and: a change may name "lunch". Nothing else differs. */
create or replace function public.start_client_change(p_token text, p_content jsonb) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_live public.site_publications;
  v_problem text;
  v_current uuid;
  v_before jsonb;
  v_content jsonb;
  v_version public.client_content_versions;
  v_publish public.client_publishes;
begin
  if v_user.id is null then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  -- Changed: 'lunch' is among the kinds.
  if jsonb_typeof(p_content) is distinct from 'object' or not (private.jsonb_keys(p_content) <@ array['hours', 'lunch', 'offers', 'products']) then
    raise exception 'The content is not right.' using errcode = '22023', detail = 'shape';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('client_publish:' || v_user.client_id::text, 0));
  select live_version_id into v_current from public.client_apps where client_id = v_user.client_id;
  select content into v_before from public.client_content_versions where id = v_current;
  v_content := private.client_content_tidy(coalesce(v_before, '{}'::jsonb) || p_content, (now() at time zone 'Europe/Helsinki')::date);
  -- An empty list of offers, or no product notes, is the same as none.
  if private.client_content_plain(v_content) = private.client_content_plain(coalesce(v_before, '{}'::jsonb)) then
    raise exception 'Nothing has changed.' using errcode = '22023', detail = 'unchanged';
  end if;
  v_problem := private.client_content_problem(v_content, v_user.client_id);
  if v_problem is not null then
    raise exception 'The content is not right.' using errcode = '22023', detail = v_problem;
  end if;
  v_live := private.client_publish_gate(v_user);
  insert into public.client_content_versions (studio_id, client_id, version, content, previous_version_id, created_by)
  values (v_user.studio_id, v_user.client_id,
    coalesce((select max(version) from public.client_content_versions where client_id = v_user.client_id), 0) + 1,
    v_content, v_current, v_user.id)
  returning * into v_version;
  insert into public.client_publishes (studio_id, client_id, user_id, kind, based_on_publication_id, from_version_id, to_version_id)
  values (v_user.studio_id, v_user.client_id, v_user.id, 'change', v_live.id, v_current, v_version.id)
  returning * into v_publish;
  return private.client_publish_context(v_publish, v_live);
end;
$$;

/*
 * As in 20261203000700, and: a day of lunch that has passed since the site
 * was built is a reason to build it again.
 */
create or replace function private.client_refresh_reason(p_client uuid, p_today date) returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_content jsonb;
  v_built date;
  v_from text;
  v_until text := to_char(p_today, 'YYYY-MM-DD');
begin
  select v.content into v_content from public.client_apps a join public.client_content_versions v on v.id = a.live_version_id where a.client_id = p_client;
  if v_content is null or (select count(*) from public.site_publications where client_id = p_client and status = 'live') <> 1 then return null; end if;
  select (created_at at time zone 'Europe/Helsinki')::date into v_built from public.site_publications where client_id = p_client and status = 'live';
  if v_built >= p_today then return null; end if;
  v_from := to_char(v_built, 'YYYY-MM-DD');
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_content -> 'hours' -> 'exceptions') = 'array' then v_content -> 'hours' -> 'exceptions' else '[]'::jsonb end) e
      where private.client_is_date(e ->> 'to') and (e ->> 'to') >= v_from and (e ->> 'to') < v_until) then return 'hours'; end if;
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_content -> 'offers') = 'array' then v_content -> 'offers' else '[]'::jsonb end) o
      where private.client_is_date(o ->> 'to') and (o ->> 'to') >= v_from and (o ->> 'to') < v_until) then return 'offers'; end if;
  if exists (select 1 from jsonb_each(case when jsonb_typeof(v_content -> 'products') = 'object' then v_content -> 'products' else '{}'::jsonb end) p
      where private.client_is_date(p.value ->> 'soldOutOn') and (p.value ->> 'soldOutOn') >= v_from and (p.value ->> 'soldOutOn') < v_until) then return 'products'; end if;
  -- Added.
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_content -> 'lunch' -> 'days') = 'array' then v_content -> 'lunch' -> 'days' else '[]'::jsonb end) d
      where private.client_is_date(d ->> 'date') and (d ->> 'date') >= v_from and (d ->> 'date') < v_until) then return 'lunch'; end if;
  return null;
end;
$$;

/* As in 20261203000500, and: the lunch menu in the version the site shows (null when there is none). */
create or replace function public.client_app_state(p_token text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user public.client_users := private.client_session_user(p_token);
  v_app public.client_apps;
  v_live public.site_publications;
  v_spec jsonb;
  v_last public.client_publishes;
  v_content jsonb;
begin
  if v_user.id is null then return null; end if;
  select * into v_app from public.client_apps where client_id = v_user.client_id;
  if (select count(*) from public.site_publications where client_id = v_user.client_id and status = 'live') = 1 then
    select * into v_live from public.site_publications where client_id = v_user.client_id and status = 'live';
    select spec into v_spec from public.site_specs where id = v_live.spec_id;
  end if;
  -- The client's own latest change or Undo; a nightly rebuild (part 7) is not one.
  select * into v_last from public.client_publishes where client_id = v_user.client_id and status = 'published' and kind <> 'refresh' order by finished_at desc, started_at desc limit 1;
  select content into v_content from public.client_content_versions where id = v_app.live_version_id;
  return jsonb_build_object(
    'user', jsonb_build_object('email', v_user.email, 'role', v_user.role),
    'client', (select c.name from public.clients c where c.id = v_user.client_id),
    'studio', (select coalesce(nullif(s.brand ->> 'name', ''), s.name) from public.studios s where s.id = v_user.studio_id),
    'studioEmail', (select nullif(s.brand ->> 'email', '') from public.studios s where s.id = v_user.studio_id),
    'site', case when v_live.id is null or v_spec is null then null else jsonb_build_object(
      'url', coalesce('https://' || v_live.domain, v_live.deployment_url),
      'locale', v_spec -> 'locales' ->> 'default',
      'locales', v_spec -> 'locales' -> 'available',
      'specHours', jsonb_path_query_first(v_spec, '$.pages[*].sections[*] ? (@.kind == "contact").hours'),
      'industry', v_spec -> 'strategy' -> 'industry',
      -- A shop on a platform the app can read, and the products the site sells from it.
      'shop', case when v_spec -> 'shop' ->> 'platform' = 'shopify' and v_spec -> 'shop' ->> 'domain' is not null
        then jsonb_build_object('domain', v_spec -> 'shop' ->> 'domain') end,
      'products', case when v_spec ? 'shop' then jsonb_path_query_array(v_spec, '$.pages[*].sections[*] ? (@.kind == "products").items[*]') end) end,
    'publishingEnabled', v_app.publishing_enabled,
    'publishing', exists (select 1 from public.client_publishes where client_id = v_user.client_id and status = 'publishing' and started_at > now() - interval '10 minutes'),
    'hours', v_content -> 'hours',
    'offers', coalesce(v_content -> 'offers', '[]'::jsonb),
    'products', coalesce(v_content -> 'products', '{}'::jsonb),
    -- Added.
    'lunch', v_content -> 'lunch',
    'shopRead', (select r.read from public.client_shop_reads r where r.client_id = v_user.client_id),
    'canUndo', coalesce(v_app.live_version_id is not null and v_last.kind = 'change' and v_last.to_version_id = v_app.live_version_id, false),
    'changes', coalesce((select jsonb_agg(recent.item order by recent.happened desc) from (
        select jsonb_build_object('kind', p.kind, 'status', p.status, 'at', coalesce(p.finished_at, p.started_at),
          'by', (select u.email from public.client_users u where u.id = p.user_id),
          'what', private.client_content_changed((select f.content from public.client_content_versions f where f.id = p.from_version_id),
            (select t.content from public.client_content_versions t where t.id = p.to_version_id))) as item, coalesce(p.finished_at, p.started_at) as happened
        from public.client_publishes p where p.client_id = v_user.client_id and p.status <> 'publishing'
        order by coalesce(p.finished_at, p.started_at) desc limit 5) recent), '[]'::jsonb),
    'staff', case when v_user.role = 'owner' then
      (select jsonb_build_object('email', u.email) from public.client_users u where u.client_id = v_user.client_id and u.role = 'staff' and u.removed_at is null) end);
end;
$$;

revoke all on function private.client_lunch_problem(jsonb) from public, anon, authenticated, service_role;
