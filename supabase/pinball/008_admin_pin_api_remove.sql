-- Pinball registry: delete operations for the admin PIN API (undo a round, delete a session,
-- clear all data). Kept apart from 007 because these functions contain DELETE statements.
-- Run 007 first. Scope: the `pinball` schema only. Idempotent; safe to re-run.

create or replace function pinball._remove(p_table text, p_ids uuid[])
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not pinball._table_ok(p_table) then
    raise exception 'unknown table %', p_table;
  end if;
  execute format('delete from pinball.%I where id = any ($1)', p_table) using p_ids;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

create or replace function pinball._clear()
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from pinball.rounds where id is not null;
  delete from pinball.marble_transactions where id is not null;
  delete from pinball.lit_patterns where id is not null;
  delete from pinball.sessions where id is not null;
  delete from pinball.machines where id is not null;
  delete from pinball.centers where id is not null;
  delete from pinball.marble_packages where id is not null;
  delete from pinball.settings where id is not null;
end
$$;

create or replace function pinball.api_remove(p_pin text, p_table text, p_ids uuid[])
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
  return jsonb_build_object('ok', true, 'count', pinball._remove(p_table, p_ids));
end
$$;

create or replace function pinball.api_clear(p_pin text)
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
  perform pinball._clear();
  return jsonb_build_object('ok', true);
end
$$;

revoke all on all functions in schema pinball from public, anon, authenticated;
grant execute on function
  pinball.api_check(text),
  pinball.api_load(text),
  pinball.api_upsert(text, text, jsonb),
  pinball.api_remove(text, text, uuid[]),
  pinball.api_clear(text)
to anon, authenticated;
