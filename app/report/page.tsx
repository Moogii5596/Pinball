"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Card, Field, Notice, Segmented, Select, Stat, TextInput } from "@/components/ui";
import { DriftCard } from "@/components/DriftCard";
import { MonteCarloCard } from "@/components/MonteCarloCard";
import { cardStats } from "@/lib/cards";
import { useData } from "@/lib/data/store";
import { downloadText, fmtDate, fmtDateTime, fmtInt, fmtPct, fmtSigned, toCsv, TX_LABEL } from "@/lib/format";
import { averageCost, formatMnt, formatMntOrHint, ledger, moneySummary, monthlySummary, NO_PRICE_MESSAGE, sessionFlow, valueMnt } from "@/lib/money";
import {
  chiSquareUniform,
  conclusion,
  CONCLUSION_TEXT,
  cumulativeNet,
  holeCounts,
  holeTable,
  hotColdHoles,
  mergeLayouts,
  MIN_ROUNDS_FOR_CHI_SQUARE,
  multiplierTable,
  payout,
  playStats,
  roundNet,
  uniformHitRate,
  VERDICT_LABEL,
} from "@/lib/stats";
import { MULTIPLIERS } from "@/lib/types";

const localDay = (iso: string): string => fmtDate(iso);

export default function ReportPage() {
  const { tables, settings } = useData();
  const [centerId, setCenterId] = useState("");
  const [machineId, setMachineId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [unit, setUnit] = useState<"marbles" | "mnt">("marbles");

  const machineById = useMemo(() => new Map(tables.machines.map((m) => [m.id, m])), [tables.machines]);
  const centerById = useMemo(() => new Map(tables.centers.map((c) => [c.id, c])), [tables.centers]);
  const inRange = (iso: string) => (!from || localDay(iso) >= from) && (!to || localDay(iso) <= to);

  const sessions = useMemo(
    () =>
      tables.sessions
        .filter((s) => {
          const m = machineById.get(s.machine_id);
          return (
            (!centerId || m?.center_id === centerId) &&
            (!machineId || s.machine_id === machineId) &&
            (!sessionId || s.id === sessionId) &&
            (!from || localDay(s.started_at) >= from) &&
            (!to || localDay(s.started_at) <= to)
          );
        })
        .sort((a, b) => (a.started_at < b.started_at ? 1 : -1)),
    [tables.sessions, machineById, centerId, machineId, sessionId, from, to],
  );
  const rounds = useMemo(() => {
    const ids = new Set(sessions.map((s) => s.id));
    return tables.rounds.filter((r) => ids.has(r.session_id)).sort((a, b) => (a.at < b.at ? -1 : 1));
  }, [sessions, tables.rounds]);

  const txs = tables.marble_transactions;
  const avg = averageCost(txs);
  const mnt = (marbles: number) => formatMntOrHint(valueMnt(marbles, avg));
  const stats = playStats(rounds);
  const cards = cardStats(rounds, settings.card_threshold);
  const cardValue = settings.card_value_mnt;
  const rows = multiplierTable(rounds, MULTIPLIERS);
  const verdict = conclusion(rows);
  // "Equal odds" comparisons use the hole layout of the machine(s) actually in the report.
  const machineIds = new Set(machineId ? [machineId] : sessions.map((s) => s.machine_id));
  const layout = mergeLayouts(tables.machines.filter((m) => machineIds.has(m.id)));
  const counts = holeCounts(rounds, layout.holeCount);
  const holes = holeTable(counts);
  const chi = chiSquareUniform(counts);
  const hotCold = hotColdHoles(counts);
  const money = moneySummary(txs, tables.rounds);
  const cumulative = cumulativeNet(rounds).map((net, i) => ({ n: i + 1, value: unit === "mnt" && avg !== null ? Math.round(net * avg) : net }));
  const months = monthlySummary(tables.sessions, txs, tables.rounds).reverse();
  const machinesInData = new Set(sessions.map((s) => s.machine_id)).size;

  const ledgerRows = ledger(txs, tables.rounds)
    .filter((r) => (!centerId || r.tx.center_id === centerId) && inRange(r.tx.at))
    .reverse();

  function exportRounds() {
    const sessionById = new Map(tables.sessions.map((s) => [s.id, s]));
    const csv = toCsv(
      ["огноо", "салбар", "машин", "тоглолт", "дараалал", "үржвэр", "ассан нүхнүүд", "унасан нүх", "тавьсан", "оносон", "буцсан", "цэвэр"],
      rounds.map((r) => {
        const m = machineById.get(sessionById.get(r.session_id)?.machine_id ?? "");
        return [
          fmtDateTime(r.at),
          centerById.get(m?.center_id ?? "")?.name ?? "",
          m?.name ?? "",
          r.session_id,
          r.seq ?? null,
          r.multiplier,
          r.lit_holes.join(" "),
          r.landed_hole,
          r.bet,
          r.hit ? 1 : 0,
          payout(r),
          roundNet(r),
        ];
      }),
    );
    downloadText("pinball-tsohiltuud.csv", csv, "text/csv;charset=utf-8");
  }

  function exportLedger() {
    const csv = toCsv(
      ["огноо", "салбар", "төрөл", "шаариг", "₮", "тоглолт", "тайлбар", "хадгалуулсан үлдэгдэл", "нийт үлдэгдэл"],
      [...ledgerRows]
        .reverse()
        .map((r) => [
          fmtDateTime(r.tx.at),
          centerById.get(r.tx.center_id)?.name ?? "",
          TX_LABEL[r.tx.type],
          r.tx.marbles,
          r.tx.amount_mnt,
          r.tx.session_id,
          r.tx.note,
          r.storedAfter,
          r.totalAfter,
        ]),
    );
    downloadText("pinball-shaarig-guilgee.csv", csv, "text/csv;charset=utf-8");
  }

  return (
    <>
      <Card title="Шүүлтүүр" className="no-print">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Салбар">
            {(id) => (
              <Select id={id} value={centerId} onChange={(e) => { setCenterId(e.target.value); setMachineId(""); setSessionId(""); }}>
                <option value="">Бүгд</option>
                {tables.centers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Машин">
            {(id) => (
              <Select id={id} value={machineId} onChange={(e) => { setMachineId(e.target.value); setSessionId(""); }}>
                <option value="">Бүгд</option>
                {tables.machines.filter((m) => !centerId || m.center_id === centerId).map((m) => (
                  <option key={m.id} value={m.id}>{centerById.get(m.center_id)?.name} · {m.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Эхлэх өдөр">
            {(id) => <TextInput id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}
          </Field>
          <Field label="Дуусах өдөр">
            {(id) => <TextInput id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}
          </Field>
          <div className="col-span-2">
            <Field label="Тоглолт">
              {(id) => (
                <Select id={id} value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
                  <option value="">Бүгд</option>
                  {tables.sessions
                    .filter((s) => (!machineId || s.machine_id === machineId) && (!centerId || machineById.get(s.machine_id)?.center_id === centerId))
                    .sort((a, b) => (a.started_at < b.started_at ? 1 : -1))
                    .map((s) => (
                      <option key={s.id} value={s.id}>{fmtDateTime(s.started_at)} · {machineById.get(s.machine_id)?.name}</option>
                    ))}
                </Select>
              )}
            </Field>
          </div>
        </div>
      </Card>

      <Notice tone={verdict === "edge" ? "info" : "warn"}>
        <strong>Дүгнэлт:</strong> {CONCLUSION_TEXT[verdict]} Энэ апп хожих баталгаа өгөхгүй.
      </Notice>
      {machinesInData > 1 && (
        <Notice tone="info">Олон машины дата нийлсэн байна. Нүхний магадлалыг машин тус бүрээр шүүж харна уу.</Notice>
      )}

      <Card title="Тоглолтын үзүүлэлт">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Цохилт" value={fmtInt(stats.rounds)} />
          <Stat label="Оносон" value={fmtPct(stats.hitRate)} sub={`${fmtInt(stats.hits)} удаа`} />
          <Stat label="Тавьсан" value={`${fmtInt(stats.wagered)} шаариг`} sub={mnt(stats.wagered)} />
          <Stat label="Буцсан" value={`${fmtInt(stats.returned)} шаариг`} sub={mnt(stats.returned)} />
          <Stat label="Цэвэр дүн" value={`${fmtSigned(stats.net)} шаариг`} sub={mnt(stats.net)} />
          <Stat label="Буцаалтын хувь" value={fmtPct(stats.returnRate)} sub={`тогтмол тавьсан бол ${fmtPct(stats.flatReturnRate)}`} />
        </div>
      </Card>

      <Card title={`Карт (нэг цохилтоор ${settings.card_threshold}+ шаариг)`}>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Нийт авсан карт" value={fmtInt(cards.cards)} sub={cardValue === null ? undefined : `үнэ цэнэ ${formatMnt(cards.cards * cardValue)}`} />
          <Stat label="Нэг цохилтын хамгийн өндөр дүн" value={`${fmtInt(cards.bestPayout)} шаариг`} sub={mnt(cards.bestPayout)} />
          <Stat
            label="Нэг картад зарцуулсан"
            value={cards.marblesPerCard === null ? "–" : `${fmtInt(cards.marblesPerCard)} шаариг`}
            sub={cards.marblesPerCard === null ? "карт аваагүй байна" : mnt(cards.marblesPerCard)}
          />
          <Stat
            label="Нэг картад тавьсан"
            value={cards.wageredPerCard === null ? "–" : `${fmtInt(cards.wageredPerCard)} шаариг`}
            sub={cards.wageredPerCard === null ? undefined : mnt(cards.wageredPerCard)}
          />
        </div>
        <p className="mt-2 text-xs text-foreground/60">
          Картыг цохилтуудаас тооцно: оносон цохилтын тавьсан × үржвэр нь босгод хүрсэн бол 1 карт. «Зарцуулсан» = шүүсэн цохилтуудын цэвэр
          алдагдал ÷ карт (алдагдалгүй бол 0).
          {cardValue !== null && cards.marblesPerCard !== null && avg !== null
            ? cards.marblesPerCard * avg < cardValue
              ? " Одоогоор нэг карт үнэ цэнээсээ хямд тусаж байна."
              : " Одоогоор нэг карт үнэ цэнээсээ үнэтэй тусаж байна."
            : ""}
        </p>
      </Card>

      <Card title="Мөнгө (бүх салбар, бүх хугацаа)">
        {avg === null && <Notice tone="info">{NO_PRICE_MESSAGE}: худалдан авалт бүртгэгдээгүй тул ₮ үзүүлэлт гарахгүй.</Notice>}
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Stat label="Нийт төлсөн" value={formatMnt(money.paidMnt)} />
          <Stat label="Худалдаж авсан" value={`${fmtInt(money.bought)} шаариг`} />
          <Stat label="Дундаж өртөг" value={avg === null ? "–" : `${avg.toFixed(1)} ₮ / шаариг`} />
          <Stat label="Хадгалуулсан" value={`${fmtInt(money.stored)} шаариг`} sub={formatMntOrHint(money.storedValueMnt)} />
          <Stat label="Гарт байгаа" value={`${fmtInt(money.hand)} шаариг`} sub={formatMntOrHint(money.handValueMnt)} />
          <Stat label="Зарцуулсан" value={`${fmtInt(money.spent)} шаариг`} sub={formatMntOrHint(money.spentValueMnt)} />
          <div className="col-span-2 border-t border-foreground/15 pt-2">
            <Stat label="Нийт дүн (үлдэгдлийн үнэлгээ − төлсөн)" value={formatMntOrHint(money.totalNetMnt)} />
          </div>
        </div>
      </Card>

      <Card
        title="Цэвэр дүнгийн явц"
        action={
          <div className="no-print w-40">
            <Segmented label="Нэгж" value={unit} onChange={setUnit} options={[{ value: "marbles", label: "шаариг" }, { value: "mnt", label: "₮" }]} />
          </div>
        }
      >
        {unit === "mnt" && avg === null ? (
          <p className="text-sm text-foreground/60">{NO_PRICE_MESSAGE}</p>
        ) : cumulative.length === 0 ? (
          <p className="text-sm text-foreground/60">Цохилт бүртгэгдээгүй байна.</p>
        ) : (
          <div className="h-56" role="img" aria-label="Цохилт бүрийн дараах хуримтлагдсан цэвэр дүн">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={cumulative} margin={{ top: 5, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} />
                <XAxis dataKey="n" tick={{ fontSize: 11, fill: "currentColor" }} />
                <YAxis tick={{ fontSize: 11, fill: "currentColor" }} width={48} />
                <Tooltip formatter={(v) => [fmtInt(Number(v)), unit === "mnt" ? "₮" : "шаариг"]} labelFormatter={(l) => `${l}-р цохилт`} />
                <ReferenceLine y={0} stroke="currentColor" strokeOpacity={0.5} />
                <Line type="monotone" dataKey="value" stroke="#D9261C" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card title="Нүх бүрт унасан хувь">
        {stats.rounds === 0 ? (
          <p className="text-sm text-foreground/60">Цохилт бүртгэгдээгүй байна.</p>
        ) : (
          <>
            <div className="h-48" role="img" aria-label="Нүх бүрт бөмбөлөг унасан хувь">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={holes.map((h) => ({ hole: h.hole, share: +(h.share * 100).toFixed(1) }))} margin={{ top: 5, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} />
                  <XAxis dataKey="hole" tick={{ fontSize: 11, fill: "currentColor" }} />
                  <YAxis tick={{ fontSize: 11, fill: "currentColor" }} width={32} unit="%" />
                  <Tooltip formatter={(v) => [`${v}%`, "унасан"]} labelFormatter={(l) => `${l}-р нүх`} />
                  <ReferenceLine y={100 / layout.holeCount} stroke="currentColor" strokeDasharray="4 4" />
                  <Bar dataKey="share" fill="#FFCF33" stroke="#17203A" isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-sm">
              Их унадаг: <strong>{hotCold.hot.length ? hotCold.hot.join(", ") : "–"}</strong> · Бага унадаг:{" "}
              <strong>{hotCold.cold.length ? hotCold.cold.join(", ") : "–"}</strong>
            </p>
            <p className="mt-1 text-sm">
              {chi === null
                ? `Хи-квадрат шалгуур: ${MIN_ROUNDS_FOR_CHI_SQUARE}-аас цөөн цохилттой тул шалгаагүй (одоо ${stats.rounds}).`
                : `Хи-квадрат = ${chi.statistic.toFixed(2)} (df=${chi.df}, босго ${chi.critical05} / ${chi.critical01}): ${
                    chi.level === "uniform"
                      ? "нүхнүүд тэнцүү биш гэх нотолгоо алга."
                      : chi.level === "p05"
                        ? "нүхнүүд тэнцүү биш байж магадгүй (p<0.05)."
                        : "нүхнүүд тэнцүү биш (p<0.01)."
                  }`}
            </p>
          </>
        )}
      </Card>

      <Card title="Үржвэр бүрээр">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[38rem] text-right text-sm">
            <thead className="text-xs text-foreground/60">
              <tr>
                <th className="py-1 text-left">Үржвэр</th>
                <th>Гарсан</th>
                <th>Давтамж</th>
                <th>Оносон</th>
                <th>Хувь</th>
                <th>Тэнцүү бол</th>
                <th>Босго</th>
                <th>Дундаж өгөөж</th>
                <th>Дүгнэлт</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.multiplier} className="border-t border-foreground/10">
                  <td className="py-2 text-left font-bold">×{r.multiplier}</td>
                  <td>{fmtInt(r.count)}</td>
                  <td>{fmtPct(r.count ? r.frequency : null)}</td>
                  <td>{fmtInt(r.hits)}</td>
                  <td>{fmtPct(r.hitRate)}</td>
                  <td>{fmtPct(uniformHitRate(layout.litCounts[String(r.multiplier)], layout.holeCount))}</td>
                  <td>{fmtPct(r.breakEven)}</td>
                  <td>{r.flatReturn === null ? "–" : `×${r.flatReturn.toFixed(2)}`}</td>
                  <td className={r.verdict === "losing" ? "text-led" : ""}>{VERDICT_LABEL[r.verdict]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-foreground/60">«Тэнцүү бол»: нүх бүр тэнцүү магадлалтай үед оноох хувь (тухайн машины асах нүхний тоо ÷ нийт нүх); машины тохиргоо тодорхойгүй эсвэл машинууд зөрвөл «–». Дундаж өгөөж: 1 шаариг тавихад дунджаар буцах шаариг (оносон хувь × үржвэр). 30-аас цөөн цохилттой бол дүгнэлт гаргахгүй.</p>
      </Card>

      <DriftCard rounds={rounds} />

      <Card title={`Тоглолтууд (${sessions.length})`}>
        <ul className="divide-y divide-foreground/10 text-sm">
          {sessions.map((s) => {
            const m = machineById.get(s.machine_id);
            const flow = sessionFlow(s, txs, tables.rounds);
            const n = tables.rounds.filter((r) => r.session_id === s.id).length;
            return (
              <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{centerById.get(m?.center_id ?? "")?.name} · {m?.name}</span>
                  <span className="text-xs text-foreground/60">{fmtDateTime(s.started_at)} · {n} цохилт{s.ended_at ? "" : " · идэвхтэй"}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`block font-bold ${flow.net < 0 ? "text-led" : ""}`}>{fmtSigned(flow.net)}</span>
                  <span className="text-xs text-foreground/60">{avg === null ? "" : formatMnt(flow.net * avg)}</span>
                </span>
              </li>
            );
          })}
          {sessions.length === 0 && <li className="py-2 text-foreground/60">Тоглолт алга.</li>}
        </ul>
      </Card>

      <Card title="Шааригийн дэвтэр">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-right text-sm">
            <thead className="text-xs text-foreground/60">
              <tr>
                <th className="py-1 text-left">Огноо</th>
                <th className="text-left">Салбар</th>
                <th className="text-left">Төрөл</th>
                <th>Шаариг</th>
                <th>₮</th>
                <th>Хадгалуулсан</th>
                <th>Нийт</th>
              </tr>
            </thead>
            <tbody>
              {ledgerRows.map((r) => (
                <tr key={r.tx.id} className="border-t border-foreground/10">
                  <td className="py-2 text-left">{fmtDateTime(r.tx.at)}</td>
                  <td className="text-left">{centerById.get(r.tx.center_id)?.name}</td>
                  <td className="text-left">{TX_LABEL[r.tx.type]}</td>
                  <td>{fmtInt(r.tx.marbles)}</td>
                  <td>{r.tx.amount_mnt === null ? "" : fmtInt(r.tx.amount_mnt)}</td>
                  <td>{fmtInt(r.storedAfter)}</td>
                  <td>{fmtInt(r.totalAfter)}</td>
                </tr>
              ))}
              {ledgerRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-2 text-left text-foreground/60">Гүйлгээ алга.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-foreground/60">Үлдэгдэл нь гүйлгээний дараах байдал. «Нийт» = хадгалуулсан + гарт байгаа шаариг.</p>
      </Card>

      <Card title="Сар бүрийн нэгтгэл (бүх салбар)">
        <table className="w-full text-right text-sm">
          <thead className="text-xs text-foreground/60">
            <tr>
              <th className="py-1 text-left">Сар</th>
              <th>Төлсөн ₮</th>
              <th>Тоглолт</th>
              <th>Шааригийн цэвэр дүн</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-t border-foreground/10">
                <td className="py-2 text-left font-medium">{m.month}</td>
                <td>{formatMnt(m.paidMnt)}</td>
                <td>{fmtInt(m.sessions)}</td>
                <td className={m.netMarbles < 0 ? "text-led" : ""}>{fmtSigned(m.netMarbles)}</td>
              </tr>
            ))}
            {months.length === 0 && (
              <tr>
                <td colSpan={4} className="py-2 text-left text-foreground/60">Дата алга.</td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <MonteCarloCard
        observed={rows.map((r) => ({ multiplier: r.multiplier, count: r.count, hits: r.hits }))}
        settings={settings}
        layout={layout}
        defaultStart={money.hand > 0 ? money.hand : 100}
      />

      <Card title="Экспорт" className="no-print">
        <div className="grid grid-cols-1 gap-2">
          <Button onClick={exportRounds}>Цохилтууд (CSV)</Button>
          <Button onClick={exportLedger}>Шааригийн гүйлгээ (CSV)</Button>
          <Button onClick={() => window.print()}>Хэвлэх / PDF</Button>
        </div>
      </Card>
    </>
  );
}
