"use client";

import { useEffect, useRef, useState } from "react";
import { fmtInt, fmtPct, fmtSigned, parseIntInput } from "@/lib/format";
import { simMultipliers, type ObservedMultiplier, type SimResult, type SimSummary } from "@/lib/simulate";
import type { Layout } from "@/lib/stats";
import type { Settings } from "@/lib/types";
import { Button, Card, Field, Notice, NumberInput } from "./ui";

const ROUNDS = 100;
const TRIALS = 5000;

export function MonteCarloCard({
  observed,
  settings,
  layout,
  defaultStart,
}: {
  observed: ObservedMultiplier[];
  settings: Omit<Settings, "id">;
  /** Hole layout of the machine(s) in the report. */
  layout: Layout;
  defaultStart: number;
}) {
  const [start, setStart] = useState(String(defaultStart));
  const [result, setResult] = useState<SimResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  function run() {
    const startMarbles = parseIntInput(start);
    if (startMarbles === null || startMarbles < settings.min_bet) {
      return setError(`Эхлэх шаариг ${settings.min_bet}-аас багагүй байна.`);
    }
    setError(null);
    setBusy(true);
    worker.current?.terminate();
    const w = new Worker(new URL("../workers/simulate.worker.ts", import.meta.url));
    worker.current = w;
    w.onmessage = (e: MessageEvent<SimResult>) => {
      setResult(e.data);
      setBusy(false);
      w.terminate();
    };
    w.onerror = () => {
      setError("Төсөөлөл ажиллуулж чадсангүй.");
      setBusy(false);
    };
    w.postMessage({
      startMarbles,
      rounds: ROUNDS,
      trials: TRIALS,
      minBet: settings.min_bet,
      maxBet: settings.max_bet,
      kellyShare: settings.kelly_fraction,
      multipliers: simMultipliers(observed, layout.holeCount, layout.litCounts),
      seed: Date.now() % 2147483647,
    });
  }

  const row = (label: string, s: SimSummary) => (
    <tr className="border-t border-foreground/10">
      <td className="py-2 text-left font-medium">{label}</td>
      <td>{fmtSigned(s.median)}</td>
      <td>
        {fmtSigned(s.p10)} … {fmtSigned(s.p90)}
      </td>
      <td>{fmtPct(s.lossProbability, 0)}</td>
      <td>{fmtPct(s.ruinProbability, 0)}</td>
    </tr>
  );

  return (
    <Card title={`${ROUNDS} цохилтын төсөөлөл (Монте-Карло)`}>
      <div className="no-print flex items-end gap-2">
        <div className="flex-1">
          <Field label="Эхлэх шаариг">{(id) => <NumberInput id={id} value={start} onChange={setStart} />}</Field>
        </div>
        <Button variant="primary" onClick={run} disabled={busy}>
          {busy ? "Бодож байна…" : "Төсөөлөх"}
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {result && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[30rem] text-right text-sm">
            <thead className="text-xs text-foreground/60">
              <tr>
                <th className="py-1 text-left">Арга</th>
                <th>Медиан</th>
                <th>10–90 перцентил</th>
                <th>Алдах</th>
                <th>Шаариг дуусах</th>
              </tr>
            </thead>
            <tbody>
              {row(`Тогтмол ${settings.min_bet}`, result.flat)}
              {row("Зөвлөмжөөр", result.advised)}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-foreground/60">
        {fmtInt(TRIALS)} удаагийн санамсаргүй туршилт, шүүсэн датаны оносон хувиар. Дүн нь цэвэр шаариг (төгсгөл − эхлэл). Дата цөөн үед
        магадлалыг дундаж руу татаж тооцдог тул хоёр арга ижил гарч болно. Энэ бол таамаглал, баталгаа биш.
      </p>
    </Card>
  );
}
