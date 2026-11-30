-- Pinball registry: card goal settings. Cards are never stored; they are counted from rounds
-- (a hit whose bet × multiplier reaches the threshold).
-- Scope: the `pinball` schema only. Idempotent; safe to re-run.

alter table pinball.settings
  add column if not exists card_threshold integer not null default 50,
  add column if not exists bet_mode text not null default 'protect',
  -- What one card's prize is worth in ₮. Null until the player enters it.
  add column if not exists card_value_mnt integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'settings_card_threshold_check' and conrelid = 'pinball.settings'::regclass) then
    alter table pinball.settings add constraint settings_card_threshold_check check (card_threshold > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'settings_bet_mode_check' and conrelid = 'pinball.settings'::regclass) then
    alter table pinball.settings add constraint settings_bet_mode_check check (bet_mode in ('protect', 'card'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'settings_card_value_mnt_check' and conrelid = 'pinball.settings'::regclass) then
    alter table pinball.settings add constraint settings_card_value_mnt_check check (card_value_mnt is null or card_value_mnt >= 0);
  end if;
end
$$;
