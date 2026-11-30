-- Pinball registry: privileges and row level security.
-- Scope: the `pinball` schema only. Idempotent; safe to re-run.

-- Privileges: signed-in users only. anon gets nothing.
revoke all on schema pinball from public, anon;
grant usage on schema pinball to authenticated;

revoke all on all tables in schema pinball from public, anon;
grant select, insert, update, delete on all tables in schema pinball to authenticated;

alter default privileges in schema pinball revoke all on tables from public, anon;

do $$
declare
  t text;
begin
  foreach t in array array[
    'centers', 'machines', 'sessions', 'rounds',
    'marble_packages', 'marble_transactions', 'lit_patterns', 'settings'
  ]
  loop
    execute format('alter table pinball.%I enable row level security', t);

    if not exists (
      select 1 from pg_policies
      where schemaname = 'pinball' and tablename = t and policyname = t || '_owner'
    ) then
      -- (select auth.uid()) is evaluated once per statement instead of once per row.
      execute format(
        'create policy %I on pinball.%I for all to authenticated '
        'using (user_id = (select auth.uid())) '
        'with check (user_id = (select auth.uid()))',
        t || '_owner', t
      );
    end if;
  end loop;
end
$$;
