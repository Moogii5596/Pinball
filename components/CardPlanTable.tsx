"use client";

import type { CardPlanRow } from "@/lib/cards";
import { fmtInt, fmtPct } from "@/lib/format";
import { formatMnt } from "@/lib/money";

export const CARD_VERDICT_LABEL = { profitable: "ашигтай", unprofitable: "ашиггүй", unknown: "–" } as const;

/** Net marbles per card as text: a gain is shown as such instead of a negative cost. */
export function costText(net: number): string {
  return net <= 0 ? `+${fmtInt(-net)} (ашиг)` : fmtInt(net);
}

/** Per-multiplier card plan. `full` adds hit odds, expected cost and whether a card pays for itself. */
export function CardPlanTable({ rows, full, selected }: { rows: CardPlanRow[]; full: boolean; selected: number | null }) {
  if (!full) {
    return (
      <div className="grid grid-cols-5 gap-1 text-center" role="list" aria-label="Картад хүрэхэд тавих шаариг">
        {rows.map((r) => (
          <div key={r.multiplier} role="listitem" className={`rounded-lg px-1 py-1 ${r.reachable ? "bg-foreground/5" : "bg-foreground/5 opacity-50"}`}>
            <div className="text-xs text-foreground/60">×{r.multiplier}</div>
            <div className="font-bold">{fmtInt(r.bet)}</div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[26rem] text-right text-sm">
        <thead className="text-xs text-foreground/60">
          <tr>
            <th className="py-1 text-left">Үржвэр</th>
            <th>Тавих</th>
            <th>Онох</th>
            <th>1 карт: шаариг</th>
            <th>₮</th>
            <th>Дүгнэлт</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.multiplier}
              className={`border-t border-foreground/10 ${r.cheapest ? "bg-duck/30 font-bold" : ""} ${r.reachable ? "" : "opacity-50"}`}
            >
              <td className="py-2 text-left">
                ×{r.multiplier}
                {r.cheapest ? " ★" : ""}
                {selected === r.multiplier ? " ◂" : ""}
              </td>
              <td>{fmtInt(r.bet)}</td>
              <td>{fmtPct(r.p)}</td>
              <td>{r.cost === null ? "–" : costText(r.cost.net)}</td>
              <td>{r.costMnt === null ? "–" : r.costMnt <= 0 ? "0 ₮" : formatMnt(r.costMnt)}</td>
              <td className={r.verdict === "unprofitable" ? "text-led" : ""}>{CARD_VERDICT_LABEL[r.verdict]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
