"use client";

import { useState } from "react";
import { averageCost, balances, formatMnt, NO_PRICE_MESSAGE, sessionFlow, sessionHand, sessionPaidMnt } from "@/lib/money";
import { breakEven, holeCounts, learnLitCounts, litProbability, recommendBet, sameLitCounts } from "@/lib/stats";
import { cardPlan, isCard } from "@/lib/cards";
import { fmtInt, fmtPct, fmtSigned, parseIntInput } from "@/lib/format";
import { newId, useData } from "@/lib/data/store";
import { DEFAULT_HOLE_COUNT, MULTIPLIERS, type MarbleTransaction, type Session } from "@/lib/types";
import { CARD_VERDICT_LABEL, CardPlanTable, costText } from "./CardPlanTable";
import { HoleBoard } from "./HoleBoard";
import { emptySource, resolveSource, SourceFields } from "./SourceFields";
import { Button, Card, Field, Modal, Notice, NumberInput, Segmented, Stat } from "./ui";

export function ActiveSession({ session }: { session: Session }) {
  const { tables, settings, upsert, remove, saveSettings } = useData();
  const machine = tables.machines.find((m) => m.id === session.machine_id);
  const center = tables.centers.find((c) => c.id === machine?.center_id);
  const txs = tables.marble_transactions;
  const holeCount = machine?.hole_count ?? DEFAULT_HOLE_COUNT;
  const litCounts = machine?.lit_counts ?? {};

  const hand = sessionHand(session.id, txs, tables.rounds);
  const stored = balances(txs, tables.rounds).stored;
  const paid = sessionPaidMnt(session.id, txs);
  const avg = averageCost(txs);
  const flow = sessionFlow(session, txs, tables.rounds);

  // Probabilities use this machine's rounds only.
  const machineSessionIds = new Set(tables.sessions.filter((s) => s.machine_id === session.machine_id).map((s) => s.id));
  const counts = holeCounts(tables.rounds.filter((r) => machineSessionIds.has(r.session_id)), holeCount);

  const sessionRounds = tables.rounds
    .filter((r) => r.session_id === session.id)
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  const last = sessionRounds[sessionRounds.length - 1];

  const [multiplier, setMultiplier] = useState<number | null>(null);
  const [lit, setLit] = useState<number[]>([]);
  const [betText, setBetText] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"add" | "end" | null>(null);

  const expectedLit = multiplier === null ? null : (litCounts[String(multiplier)] ?? null);
  const est = litProbability(counts, lit);
  const advice =
    multiplier === null
      ? null
      : recommendBet({
          inHand: hand,
          multiplier,
          lo: est.lo,
          minBet: settings.min_bet,
          maxBet: settings.max_bet,
          kellyShare: settings.kelly_fraction,
        });
  // Card plan: hit odds come from this machine's observed hole frequencies and the holes that
  // light up for each multiplier (the ones marked now, else the last pattern, else equal odds).
  const cardMode = settings.bet_mode === "card";
  const plan = cardPlan({
    threshold: settings.card_threshold,
    minBet: settings.min_bet,
    maxBet: settings.max_bet,
    inHand: hand,
    multipliers: MULTIPLIERS,
    avgCost: avg,
    cardValueMnt: settings.card_value_mnt,
    probability: (m) => {
      if (m === multiplier && lit.length > 0) return litProbability(counts, lit).mean;
      const pattern = tables.lit_patterns.find((p) => p.machine_id === session.machine_id && p.multiplier === m);
      if (pattern && pattern.holes.length > 0) return litProbability(counts, pattern.holes).mean;
      const known = litCounts[String(m)];
      return known === undefined ? null : known / holeCount;
    },
  });
  const cardRow = plan.find((r) => r.multiplier === multiplier) ?? null;
  const suggested = cardMode && cardRow?.reachable ? cardRow.bet : (advice?.bet ?? settings.min_bet);
  const bet = betText === null ? suggested : parseIntInput(betText);

  let betError: string | null = null;
  if (bet === null) betError = "Тавих шааригийн тоогоо оруулна уу.";
  else if (bet < settings.min_bet) betError = `Доод тал нь ${settings.min_bet} шаариг тавина.`;
  else if (bet > hand) betError = `Гарт ${fmtInt(hand)} шаариг л байна.`;
  else if (settings.max_bet > 0 && bet > settings.max_bet) betError = `Дээд бооцоо ${settings.max_bet}.`;

  const litReady = lit.length > 0 && lit.length < holeCount;
  const canRecord = multiplier !== null && litReady && betError === null;

  function pickMultiplier(m: number) {
    setMultiplier(m);
    setBetText(null);
    const pattern = tables.lit_patterns.find((p) => p.machine_id === session.machine_id && p.multiplier === m);
    setLit(pattern ? pattern.holes.filter((h) => h <= holeCount) : []);
  }

  function toggleLit(hole: number) {
    setLit((cur) => (cur.includes(hole) ? cur.filter((h) => h !== hole) : [...cur, hole].sort((a, b) => a - b)));
  }

  function record(hole: number) {
    if (!canRecord || multiplier === null || bet === null) return;
    upsert("rounds", [
      {
        id: newId(),
        session_id: session.id,
        at: new Date().toISOString(),
        seq: sessionRounds.reduce((max, r) => Math.max(max, r.seq ?? 0), sessionRounds.length) + 1,
        multiplier,
        lit_holes: lit,
        landed_hole: hole,
        bet,
        hit: lit.includes(hole),
      },
    ]);
    // Learn this machine's lit count per multiplier from what was actually marked.
    if (machine) {
      const sessionIds = new Set(tables.sessions.filter((s) => s.machine_id === machine.id).map((s) => s.id));
      const history = tables.rounds.filter((r) => sessionIds.has(r.session_id)).sort((a, b) => (a.at < b.at ? -1 : 1));
      const learned = learnLitCounts(machine.lit_counts, [...history, { multiplier, lit_holes: lit }]);
      if (!sameLitCounts(learned, machine.lit_counts)) upsert("machines", [{ ...machine, lit_counts: learned }]);
    }
    const existing = tables.lit_patterns.find((p) => p.machine_id === session.machine_id && p.multiplier === multiplier);
    upsert("lit_patterns", [{ id: existing?.id ?? newId(), machine_id: session.machine_id, multiplier, holes: lit }]);
    setMultiplier(null);
    setLit([]);
    setBetText(null);
  }

  const loss = -flow.net;
  const limitHit =
    session.stop_limit !== null &&
    (session.stop_limit_unit === "marbles"
      ? loss >= session.stop_limit
      : avg !== null && loss * avg >= session.stop_limit);
  const outOfMarbles = hand < settings.min_bet;

  return (
    <>
      <Card>
        <div className="mb-2 text-sm text-foreground/60">
          {center?.name} · {machine?.name} · {sessionRounds.length} цохилт
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Гарт" value={fmtInt(hand)} sub={`энэ тоглолт ${fmtSigned(flow.net)}`} />
          <Stat label="Хадгалуулсан" value={fmtInt(stored)} />
          <Stat label="Төлсөн" value={formatMnt(paid)} />
        </div>
      </Card>

      {limitHit && <Notice tone="warn">Зогсох хязгаартаа хүрлээ. Тоглолтоо дуусгахыг зөвлөж байна.</Notice>}
      {outOfMarbles && (
        <Notice tone="warn">Шаариг дууслаа: гарт {fmtInt(hand)} байна, нэг цохилтод доод тал нь {settings.min_bet} хэрэгтэй.</Notice>
      )}

      {last && (
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-surface px-4 py-2 text-sm">
          <span>
            Сүүлчийн: ×{last.multiplier}, {last.landed_hole}-р нүх,{" "}
            <strong className={last.hit ? "" : "text-led"}>
              {last.hit ? `оносон +${fmtInt(last.bet * (last.multiplier - 1))}` : `алдсан −${fmtInt(last.bet)}`}
            </strong>
            {isCard(last, settings.card_threshold) && <strong className="ml-1 rounded bg-duck px-1 text-ink">КАРТ!</strong>}
          </span>
          <Button variant="ghost" onClick={() => remove([{ table: "rounds", ids: [last.id] }])}>
            Буцаах
          </Button>
        </div>
      )}

      <Card title={`Карт: нэг цохилтоор ${settings.card_threshold}+ шаариг`}>
        <Segmented
          label="Бооцооны горим"
          value={settings.bet_mode}
          onChange={(v) => {
            saveSettings({ bet_mode: v });
            setBetText(null);
          }}
          options={[
            { value: "protect", label: "Ашиг хамгаалах" },
            { value: "card", label: "Карт агнах" },
          ]}
        />
        <p className="mb-1 mt-2 text-xs text-foreground/60">
          {cardMode
            ? "Үржвэр бүрт 1 карт авахад дунджаар зарцуулах шаариг (энэ машины нүхний давтамжаар). ★ = хамгийн хямд."
            : "Картад хүрэхэд тавих шаариг (оновол босгод хүрэх хамгийн бага бооцоо):"}
        </p>
        <CardPlanTable rows={plan} full={cardMode} selected={multiplier} />
        {cardMode && settings.card_value_mnt === null && (
          <p className="mt-1 text-xs text-foreground/60">Картын шагналын үнэ цэнийг (₮) «Дата» табаас оруулбал ашигтай эсэхийг харуулна.</p>
        )}
      </Card>

      <Card title="1. Гарсан үржвэр">
        <div className="grid grid-cols-5 gap-2">
          {MULTIPLIERS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={multiplier === m}
              disabled={outOfMarbles}
              onClick={() => pickMultiplier(m)}
              className={`min-h-14 rounded-xl text-xl font-bold disabled:opacity-40 ${
                multiplier === m ? "bg-duck text-ink" : "border border-foreground/25 bg-background"
              }`}
            >
              ×{m}
            </button>
          ))}
        </div>
      </Card>

      {multiplier !== null && advice && (
        <>
          <Card
            title="2. Ассан нүхнүүд"
            action={
              <span className={`text-sm font-semibold ${expectedLit !== null && lit.length !== expectedLit ? "text-led" : ""}`}>
                {lit.length}
                {expectedLit !== null ? ` / ${expectedLit}` : ""} ассан
              </span>
            }
          >
            <HoleBoard holeCount={holeCount} lit={lit} onTap={toggleLit} label="Ассан нүхнүүдийг тэмдэглэх" />
            {expectedLit !== null && lit.length !== expectedLit && (
              <p role="status" className="mt-2 rounded-xl border-l-4 border-duck bg-duck/20 px-3 py-2 text-sm">
                ×{multiplier} дээр ихэвчлэн {expectedLit} нүх асдаг, та {lit.length}-г тэмдэглэлээ. Зөв бол үргэлжлүүлээрэй.
              </p>
            )}
          </Card>

          <Card title={cardMode ? "Зөвлөмж: карт агнах" : "Зөвлөмж: ашиг хамгаалах"}>
            {!litReady ? (
              <p className="text-sm text-foreground/60">Ассан нүхнүүдээ тэмдэглэвэл зөвлөмж гарна.</p>
            ) : cardMode && cardRow ? (
              <div className="flex flex-col gap-2">
                {cardRow.reachable ? (
                  <p className="text-lg font-bold">
                    {fmtInt(cardRow.bet)} шаариг
                    <span className="text-sm font-normal text-foreground/70">
                      {" "}
                      (оновол {fmtInt(cardRow.payout)} буцаж, карт авна), {avg === null ? NO_PRICE_MESSAGE : `ойролцоогоор ${formatMnt(cardRow.bet * avg)}`}
                    </span>
                  </p>
                ) : (
                  <Notice tone="warn">
                    Картад хүрэхэд {fmtInt(cardRow.bet)} шаариг хэрэгтэй ч гарт байгаа шаариг эсвэл дээд бооцоо хүрэлцэхгүй. Доод бооцоо{" "}
                    {fmtInt(suggested)}-г зөвлөж байна.
                  </Notice>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Онох магадлал" value={fmtPct(cardRow.p)} sub={`болгоомжтой ${fmtPct(est.lo)}`} />
                  <Stat
                    label="1 картын өртөг"
                    value={cardRow.cost === null ? "–" : `${costText(cardRow.cost.net)}`}
                    sub={cardRow.cost === null ? undefined : `дунджаар ${cardRow.cost.attempts.toFixed(1)} цохилт`}
                  />
                  <Stat
                    label="₮-өөр"
                    value={cardRow.costMnt === null ? "–" : cardRow.costMnt <= 0 ? "0 ₮" : formatMnt(cardRow.costMnt)}
                    sub={cardRow.verdict === "unknown" ? undefined : `карт ${formatMnt(settings.card_value_mnt ?? 0)}: ${CARD_VERDICT_LABEL[cardRow.verdict]}`}
                  />
                </div>
                <p className="text-xs text-foreground/60">
                  Өртөг = карт гартал тавих нийт шаариг − оноход буцах шаариг, дундаж магадлалаар. Энэ бол хүлээлт, баталгаа биш:
                  {est.n < 30 ? ` энэ машин дээр ${fmtInt(est.n)} цохилтын дата л байгаа тул тооцоо бараг тэнцүү магадлал дээр суурилсан.` : " бодит үр дүн үүнээс зөрж болно."}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-lg font-bold">
                  {fmtInt(advice.bet)} шаариг
                  <span className="text-sm font-normal text-foreground/70">
                    {" "}
                    ({settings.min_bet} дээр {advice.extra > 0 ? `${fmtInt(advice.extra)}-г нэмнэ` : "нэмэхгүй"}),{" "}
                    {avg === null ? NO_PRICE_MESSAGE : `ойролцоогоор ${formatMnt(advice.bet * avg)}`}
                  </span>
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Дундаж магадлал" value={fmtPct(est.mean)} />
                  <Stat label="Болгоомжтой" value={fmtPct(est.lo)} />
                  <Stat label="Алдагдалгүй босго" value={fmtPct(breakEven(multiplier))} />
                </div>
                <p className="text-xs text-foreground/60">
                  {advice.hasEdge
                    ? "Болгоомжтой тооцоо босгоос давсан тул нэмж тавихыг зөвлөж байна. Энэ нь хожих баталгаа биш."
                    : `Давуу тал батлагдаагүй (энэ машин дээр ${fmtInt(est.n)} цохилтын дата) тул хамгийн бага бооцоо зөвлөж байна.`}
                  {cardRow ? ` Картад хүрэхэд ${fmtInt(cardRow.bet)} шаариг тавина.` : ""}
                </p>
              </div>
            )}
          </Card>

          <Card title="Тавьсан шаариг">
            <div className="flex items-center gap-2">
              <Button aria-label="Хасах" className="min-w-12 text-xl" onClick={() => setBetText(String(Math.max(settings.min_bet, (bet ?? settings.min_bet) - 1)))}>
                −
              </Button>
              <Field label="">
                {(id) => (
                  <NumberInput
                    id={id}
                    aria-label="Тавьсан шаариг"
                    value={betText ?? String(suggested)}
                    onChange={setBetText}
                    className="text-center text-xl font-bold"
                  />
                )}
              </Field>
              <Button aria-label="Нэмэх" className="min-w-12 text-xl" onClick={() => setBetText(String((bet ?? settings.min_bet) + 1))}>
                +
              </Button>
            </div>
            {bet !== null && bet > 0 && (
              <div className="mt-2" aria-live="polite">
                <p className="text-base font-semibold">
                  Оновол: {fmtInt(bet * multiplier)} шаариг (+{fmtInt(bet * (multiplier - 1))})
                  {bet * multiplier >= settings.card_threshold && <strong className="ml-2 rounded bg-duck px-1.5 py-0.5 text-ink">КАРТ!</strong>}
                </p>
                <p className="text-xs text-foreground/60">Алдвал: −{fmtInt(bet)} шаариг</p>
              </div>
            )}
            {betError && <p className="mt-2 text-sm text-led">{betError}</p>}
          </Card>

          <Card title="3. Бөмбөлөг унасан нүх">
            <HoleBoard holeCount={holeCount} lit={lit} onTap={record} disabled={!canRecord} label="Бөмбөлөг унасан нүхийг бүртгэх" />
            <p className="mt-2 text-xs text-foreground/60">Нүхийг дарахад цохилт шууд бүртгэгдэнэ.</p>
          </Card>
        </>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => setDialog("add")}>Шаариг нэмэх</Button>
        <Button variant="danger" onClick={() => setDialog("end")}>
          Тоглолт дуусгах
        </Button>
      </div>

      {dialog === "add" && center && (
        <AddMarbles sessionId={session.id} centerId={center.id} stored={stored} onClose={() => setDialog(null)} />
      )}
      {dialog === "end" && center && (
        <EndSession session={session} centerId={center.id} hand={hand} onClose={() => setDialog(null)} />
      )}
    </>
  );
}

function AddMarbles({
  sessionId,
  centerId,
  stored,
  onClose,
}: {
  sessionId: string;
  centerId: string;
  stored: number;
  onClose: () => void;
}) {
  const { tables, upsert } = useData();
  const [source, setSource] = useState(emptySource);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Шаариг нэмэх" onClose={onClose}>
      <SourceFields value={source} onChange={setSource} packages={tables.marble_packages} stored={stored} />
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        variant="primary"
        onClick={() => {
          const src = resolveSource(source, stored);
          if (src.error) return setError(src.error);
          upsert("marble_transactions", src.build(centerId, sessionId, new Date().toISOString()));
          onClose();
        }}
      >
        Нэмэх
      </Button>
    </Modal>
  );
}

function EndSession({
  session,
  centerId,
  hand,
  onClose,
}: {
  session: Session;
  centerId: string;
  hand: number;
  onClose: () => void;
}) {
  const { upsert } = useData();
  const [deposit, setDeposit] = useState(String(Math.max(0, hand)));
  const [spend, setSpend] = useState("0");
  const [note, setNote] = useState("");
  const d = deposit === "" ? 0 : parseIntInput(deposit);
  const s = spend === "" ? 0 : parseIntInput(spend);
  const valid = d !== null && s !== null && d >= 0 && s >= 0;
  const left = hand <= 0 ? 0 : valid ? hand - d - s : hand;

  function finish() {
    if (!valid || left !== 0) return;
    const now = new Date().toISOString();
    const common = { center_id: centerId, session_id: session.id, at: now, amount_mnt: null, package_id: null };
    const rows: MarbleTransaction[] = [];
    if (hand > 0 && d > 0) rows.push({ ...common, id: newId(), type: "deposit", marbles: d, note: null });
    if (hand > 0 && s > 0) rows.push({ ...common, id: newId(), type: "spend", marbles: s, note: note.trim() || null });
    upsert("marble_transactions", rows);
    upsert("sessions", [{ ...session, ended_at: now }]);
    onClose();
  }

  return (
    <Modal title="Тоглолт дуусгах" onClose={onClose}>
      {hand > 0 ? (
        <>
          <p className="text-sm">
            Гарт <strong>{fmtInt(hand)}</strong> шаариг үлдлээ. Үлдэгдэл 0 болтол хуваарилна уу.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Хадгалуулах">
              {(id) => (
                <NumberInput
                  id={id}
                  value={deposit}
                  onChange={(v) => {
                    setDeposit(v);
                    const n = v === "" ? 0 : parseIntInput(v);
                    if (n !== null && n >= 0 && n <= hand) setSpend(String(hand - n));
                  }}
                />
              )}
            </Field>
            <Field label="Зарцуулсан">
              {(id) => (
                <NumberInput
                  id={id}
                  value={spend}
                  onChange={(v) => {
                    setSpend(v);
                    const n = v === "" ? 0 : parseIntInput(v);
                    if (n !== null && n >= 0 && n <= hand) setDeposit(String(hand - n));
                  }}
                />
              )}
            </Field>
          </div>
          {valid && s > 0 && (
            <Field label="Юунд зарцуулсан (тайлбар)">
              {(id) => <input id={id} value={note} onChange={(e) => setNote(e.target.value)} className="min-h-11 w-full rounded-xl border border-foreground/25 bg-background px-3" />}
            </Field>
          )}
          {left !== 0 && <Notice tone="warn">Хуваарилаагүй үлдэгдэл: {fmtSigned(left)} шаариг.</Notice>}
        </>
      ) : (
        <p className="text-sm">Гарт шаариг үлдээгүй. Тоглолтыг хаах уу?</p>
      )}
      <Button variant="primary" disabled={!valid || left !== 0} onClick={finish}>
        Дуусгах
      </Button>
    </Modal>
  );
}
