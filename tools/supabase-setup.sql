-- DLRG Varel: Datenspeicher (ersetzt Firebase). Komplett ausführen (Version 2, ersetzt Version 1).
create table if not exists public.fb_nodes (k text primary key, v jsonb not null);
create table if not exists public.fb_events (
  id bigserial primary key, ts timestamptz not null default now(),
  root text, k2 text, op text not null, path text not null, data jsonb);
create index if not exists fb_events_ts on public.fb_events (ts);
alter table public.fb_nodes enable row level security;
alter table public.fb_events enable row level security;
drop policy if exists "lesen" on public.fb_events;
create policy "lesen" on public.fb_events for select to anon, authenticated using (true);
grant select on public.fb_events to anon, authenticated;

create or replace function public.fb_segs(p text) returns text[] language sql immutable as $$
  select coalesce(array_remove(string_to_array(trim(both '/' from coalesce(p,'')), '/'), ''), '{}')
$$;

create or replace function public.fb_clean(v jsonb) returns jsonb language plpgsql immutable as $$
declare r jsonb;
begin
  if v is null or v = 'null'::jsonb then return null; end if;
  if jsonb_typeof(v) = 'object' then
    select jsonb_object_agg(key, c) into r
      from (select key, public.fb_clean(value) c from jsonb_each(v)) s where c is not null;
    return r;
  end if;
  return v;
end $$;

create or replace function public.fb_set(doc jsonb, path text[], val jsonb) returns jsonb language plpgsql immutable as $$
declare h text; c jsonb;
begin
  if coalesce(array_length(path, 1), 0) = 0 then return val; end if;
  h := path[1];
  if doc is not null and jsonb_typeof(doc) = 'array' then
    select coalesce(jsonb_object_agg((i - 1)::text, e), '{}') into doc
      from jsonb_array_elements(doc) with ordinality t(e, i) where e <> 'null'::jsonb;
  end if;
  if doc is null or jsonb_typeof(doc) <> 'object' then doc := '{}'; end if;
  c := public.fb_set(doc -> h, path[2:], val);
  if c is null then doc := doc - h; else doc := doc || jsonb_build_object(h, c); end if;
  if doc = '{}'::jsonb then return null; end if;
  return doc;
end $$;

create table if not exists public.fb_touch (sid text primary key, ts timestamptz not null default now());
alter table public.fb_touch enable row level security;

-- Speichertiefe: Lager 3 Ebenen (sanlager/cfg/items), Simulator 5 (lst/sessions/ID/lst/slot)
create or replace function public.fb_depth(s text[]) returns int language sql immutable as $$
  select case when s[1] = 'lst' then 5 else 3 end
$$;

create or replace function public.fb_get(p text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s text[] := fb_segs(p); n int; d int; pref text; acc jsonb; rec record; r jsonb; i int;
begin
  n := coalesce(array_length(s, 1), 0); d := fb_depth(s);
  for i in 1 .. least(n, d) loop -- Wert weiter oben gespeichert?
    select v into r from fb_nodes where k = array_to_string(s[1:i], '/');
    if found then return r #> s[i + 1:]; end if;
  end loop;
  if n >= d then return null; end if;
  pref := array_to_string(s, '/');
  for rec in select k, v from fb_nodes where n = 0 or left(k, length(pref) + 1) = pref || '/' order by k loop
    acc := fb_set(acc, (fb_segs(rec.k))[n + 1:], rec.v);
  end loop;
  return acc;
end $$;

create or replace function public.fb_write(s text[], val jsonb) returns void language plpgsql security definer set search_path = public as $$
declare n int := coalesce(array_length(s, 1), 0); d int := fb_depth(s); key text; cur jsonb; nv jsonb; pref text; e record; i int; a record;
begin
  if s[1] = 'lst' and s[2] = 'sessions' and n >= 3 then
    insert into fb_touch (sid, ts) values (s[3], now()) on conflict (sid) do update set ts = now();
  end if;
  -- Einzelwerte weiter oben (z. B. Listen) vorher auflösen
  for i in 1 .. least(n, d) - 1 loop
    select k, v into a from fb_nodes where k = array_to_string(s[1:i], '/');
    if found then
      delete from fb_nodes where k = a.k;
      if jsonb_typeof(a.v) = 'array' then
        perform fb_write(s[1:i], (select coalesce(jsonb_object_agg((j - 1)::text, x), '{}') from jsonb_array_elements(a.v) with ordinality t(x, j) where x <> 'null'::jsonb));
      end if;
    end if;
  end loop;
  if n >= d then
    key := array_to_string(s[1:d], '/');
    select v into cur from fb_nodes where k = key for update;
    nv := fb_set(cur, s[d + 1:], val);
    if nv is null then delete from fb_nodes where k = key;
    else insert into fb_nodes (k, v) values (key, nv) on conflict (k) do update set v = excluded.v; end if;
    return;
  end if;
  pref := array_to_string(s, '/');
  delete from fb_nodes where n = 0 or k = pref or left(k, length(pref) + 1) = pref || '/';
  if val is null then return; end if;
  if jsonb_typeof(val) = 'object' then
    for e in select * from jsonb_each(val) loop
      perform fb_write(s || e.key, e.value);
    end loop;
  elsif n > 0 then
    insert into fb_nodes (k, v) values (pref, val) on conflict (k) do update set v = excluded.v;
  end if;
end $$;

-- Simulator-Sitzungen, die 30 Tage nicht benutzt wurden, löschen (Einstellungen nie)
create or replace function public.fb_cleanup() returns int language plpgsql security definer set search_path = public as $$
declare r record; c int := 0;
begin
  for r in select sid from fb_touch where ts < now() - interval '30 days' and sid <> 'LST-SIM-STANDARD' loop
    delete from fb_nodes where left(k, length('lst/sessions/' || r.sid) + 1) = 'lst/sessions/' || r.sid || '/' or k = 'lst/sessions/' || r.sid;
    delete from fb_touch where sid = r.sid; c := c + 1;
  end loop;
  return c;
end $$;

create or replace function public.fb_event(op text, s text[], data jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if pg_column_size(data) > 500000 then op := 'reload'; data := null; end if;
  insert into fb_events (root, k2, op, path, data)
    values (s[1], case when array_length(s, 1) >= 2 then s[1] || '/' || s[2] end, op, array_to_string(s, '/'), data);
  if random() < 0.02 then delete from fb_events where ts < now() - interval '15 minutes'; end if;
  if random() < 0.002 then perform fb_cleanup(); end if;
end $$;

create or replace function public.fb_put(p text, val jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare s text[] := fb_segs(p);
begin
  val := fb_clean(val);
  perform fb_write(s, val);
  perform fb_event('put', s, val);
  return coalesce(val, 'null'::jsonb);
end $$;

create or replace function public.fb_patch(p text, val jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare s text[] := fb_segs(p); e record;
begin
  if val is null or jsonb_typeof(val) <> 'object' then return 'null'::jsonb; end if;
  for e in select * from jsonb_each(val) loop
    perform fb_write(s || fb_segs(e.key), fb_clean(e.value));
  end loop;
  perform fb_event('patch', s, val);
  return val;
end $$;

create or replace function public.fb_post(p text, val jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare name text := '-' || lpad(to_hex((extract(epoch from clock_timestamp()) * 1000)::bigint), 12, '0') || substr(md5(random()::text), 1, 8);
begin
  perform fb_put(p || '/' || name, val);
  return jsonb_build_object('name', name);
end $$;

revoke execute on function public.fb_write(text[], jsonb), public.fb_event(text, text[], jsonb), public.fb_cleanup() from public, anon, authenticated;
grant execute on function public.fb_get(text), public.fb_put(text, jsonb), public.fb_patch(text, jsonb), public.fb_post(text, jsonb) to anon, authenticated;

do $$ begin
  alter publication supabase_realtime add table public.fb_events;
exception when duplicate_object then null; end $$;
