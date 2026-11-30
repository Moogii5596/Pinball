-- Pinball registry: sign in with the shared admin PIN instead of a Supabase Auth user.
--
-- The PIN is the ubzamch admin PIN. It is never copied: every call is checked by
-- public.ubzamch_admin_check(pin), which also keeps the shared lockout (5 wrong tries → 15 min).
-- The browser has no table access at all; it can only call the pinball.api_* functions below,
-- each of which checks the PIN first.
--
-- A failed check must NOT raise: an exception would roll back the failed-attempt counter and
-- defeat the lockout. Functions return {"error": "..."} instead.
--
-- Scope: the `pinball` schema only (it calls, but does not change, the ubzamch check function).
-- Idempotent; safe to re-run.

-- Rows no longer belong to an auth user.
do $$
declare
  t text;
begin
  foreach t in array array[
    'centers', 'machines', 'sessions', 'rounds',
    'marble_packages', 'marble_transactions', 'lit_patterns', 'settings'
  ]
  loop
    execute format('alter table pinball.%I alter column user_id drop not null', t);
  end loop;
end
$$;

-- No direct table access for API roles. RLS stays enabled as a second barrier.
revoke all on all tables in schema pinball from anon, authenticated;
grant usage on schema pinball to anon, authenticated;

create or replace function pinball._table_ok(p_table text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_table in (
    'centers', 'machines', 'sessions', 'rounds',
    'marble_packages', 'marble_transactions', 'lit_patterns', 'settings'
  );
$$;

-- Internal helpers (not callable by API roles).
create or replace function pinball._load()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'centers', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at, t.id), '[]'::jsonb) from pinball.centers t),
    'machines', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at, t.id), '[]'::jsonb) from pinball.machines t),
    'sessions', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at, t.id), '[]'::jsonb) from pinball.sessions t),
    'rounds', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at, t.id), '[]'::jsonb) from pinball.rounds t),
    'marble_packages', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at, t.id), '[]'::jsonb) from pinball.marble_packages t),
    'marble_transactions', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at, t.id), '[]'::jsonb) from pinball.marble_transactions t),
    'lit_patterns', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at, t.id), '[]'::jsonb) from pinball.lit_patterns t),
    'settings', (select coalesce(jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at, t.id), '[]'::jsonb) from pinball.settings t)
  );
$$;

-- Upserts rows by id. Only columns present in the first row are written, so columns the
-- client does not know keep their defaults. user_id and created_at are never client-set.
create or replace function pinball._upsert(p_table text, p_rows jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_cols text;
  v_set text;
  v_count integer;
begin
  if not pinball._table_ok(p_table) then
    raise exception 'unknown table %', p_table;
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    return 0;
  end if;
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position),
         string_agg(format('%1$I = excluded.%1$I', c.column_name), ', ' order by c.ordinal_position)
           filter (where c.column_name <> 'id')
    into v_cols, v_set
    from information_schema.columns c
   where c.table_schema = 'pinball'
     and c.table_name = p_table
     and c.column_name not in ('user_id', 'created_at')
     and (p_rows -> 0) ? c.column_name;
  if v_cols is null or (p_rows -> 0) ->> 'id' is null then
    raise exception 'rows need an id';
  end if;
  execute format(
    'insert into pinball.%1$I (%2$s) select %2$s from jsonb_populate_recordset(null::pinball.%1$I, $1) on conflict (id) do %3$s',
    p_table, v_cols, case when v_set is null then 'nothing' else 'update set ' || v_set end
  ) using p_rows;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

-- Public API: every function checks the PIN first and returns {"error": ...} when it fails.
create or replace function pinball.api_check(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
begin
  if v_err is not null then
    return jsonb_build_object('error', v_err);
  end if;
  return jsonb_build_object('ok', true);
end
$$;

create or replace function pinball.api_load(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
begin
  if v_err is not null then
    return jsonb_build_object('error', v_err);
  end if;
  return jsonb_build_object('ok', true, 'tables', pinball._load());
end
$$;

create or replace function pinball.api_upsert(p_pin text, p_table text, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
begin
  if v_err is not null then
    return jsonb_build_object('error', v_err);
  end if;
  return jsonb_build_object('ok', true, 'count', pinball._upsert(p_table, p_rows));
end
$$;

-- api_remove and api_clear live in 008_admin_pin_api_remove.sql.

revoke all on all functions in schema pinball from public, anon, authenticated;
grant execute on function
  pinball.api_check(text),
  pinball.api_load(text),
  pinball.api_upsert(text, text, jsonb)
to anon, authenticated;
