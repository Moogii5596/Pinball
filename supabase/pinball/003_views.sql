-- Pinball registry: derived balances. Nothing is stored; everything comes from the ledger and the rounds.
-- Scope: the `pinball` schema only. Idempotent; safe to re-run.
-- security_invoker = on: the view runs with the caller's rights, so table RLS applies.

create or replace view pinball.marble_balance
with (security_invoker = on) as
with tx as (
  select
    user_id,
    coalesce(sum(case
      when type = 'deposit' then marbles
      when type = 'withdraw' then -marbles
      when session_id is null and type in ('buy', 'adjust') then marbles
      when session_id is null and type = 'spend' then -marbles
      else 0
    end), 0)::bigint as stored,
    coalesce(sum(case
      when type = 'withdraw' then marbles
      when type = 'deposit' then -marbles
      when session_id is not null and type in ('buy', 'adjust') then marbles
      when session_id is not null and type = 'spend' then -marbles
      else 0
    end), 0)::bigint as hand_from_ledger,
    coalesce(sum(marbles) filter (where type = 'buy'), 0)::bigint as bought,
    coalesce(sum(amount_mnt) filter (where type = 'buy'), 0)::bigint as paid_mnt,
    coalesce(sum(marbles) filter (where type = 'spend'), 0)::bigint as spent,
    coalesce(sum(marbles) filter (where type = 'adjust'), 0)::bigint as adjusted
  from pinball.marble_transactions
  group by user_id
),
play as (
  select
    user_id,
    coalesce(sum(case when hit then bet * multiplier - bet else -bet end), 0)::bigint as play_net
  from pinball.rounds
  group by user_id
)
select
  coalesce(tx.user_id, play.user_id) as user_id,
  coalesce(tx.stored, 0) as stored,
  coalesce(tx.hand_from_ledger, 0) + coalesce(play.play_net, 0) as in_hand,
  coalesce(tx.bought, 0) as bought,
  coalesce(tx.paid_mnt, 0) as paid_mnt,
  coalesce(tx.spent, 0) as spent,
  coalesce(tx.adjusted, 0) as adjusted,
  coalesce(play.play_net, 0) as play_net
from tx
full join play on play.user_id = tx.user_id;

revoke all on pinball.marble_balance from public, anon;
grant select on pinball.marble_balance to authenticated;
