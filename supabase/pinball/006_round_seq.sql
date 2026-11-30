-- Pinball registry: position of each round within its session (1 = first round).
-- Used to check whether hit rates drift as a session goes on.
-- Null for rounds recorded before this column existed; the app then orders by time.
-- Scope: the `pinball` schema only. Idempotent; safe to re-run.

alter table pinball.rounds
  add column if not exists seq integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'rounds_seq_check' and conrelid = 'pinball.rounds'::regclass) then
    alter table pinball.rounds add constraint rounds_seq_check check (seq is null or seq >= 1);
  end if;
end
$$;
