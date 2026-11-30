-- Pinball registry: hole layout is a property of each machine, not a global setting.
-- Scope: the `pinball` schema only. Idempotent; safe to re-run.

alter table pinball.machines
  add column if not exists hole_count integer not null default 12,
  -- {"2": 8, "4": 6, ...}: lit holes per multiplier. Empty until entered or learned from rounds.
  add column if not exists lit_counts jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'machines_hole_count_check' and conrelid = 'pinball.machines'::regclass
  ) then
    alter table pinball.machines
      add constraint machines_hole_count_check check (hole_count between 2 and 64);
  end if;
end
$$;

alter table pinball.settings
  drop column if exists hole_count,
  drop column if exists lit_counts;
