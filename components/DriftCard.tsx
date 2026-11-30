"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtInt, fmtPct } from "@/lib/format";
import {
  DRIFT_TEXT,
  driftSummary,
  MIN_ROUNDS_PER_HALF,
  multiplierDrift,
  placeRounds,
  trendWindows,
  type DriftVerdict,
} from "@/lib/trend";
import { MULTIPLIERS, type Round } from "@/lib/types";
import { Card, Notice } from "./ui";

const ROW_LABEL: Record<DriftVerdict, string> = {
  insufficient: "дата дутуу",
  none: "зөрүүгүй",
  "late-lower": "сүүлд буурсан",
  "late-higher": "сүүлд өссөн",
};

/** Does the hit rate change as a session goes on, once the multiplier is held fixed? */
export function DriftCard({ rounds }: { rounds: Round[] }) {
  const placed = placeRounds(rounds);
  const windows = trendWindows(placed).filter((w) => w.n >= 5);
  const rows = multiplierDrift(placed, MULTIPLIERS);
  const summary = driftSummary(rows);
  const data = windows.map((w) => ({
    label: `${w.from}–${w.to}`,
    rate: +(w.rate * 100).toFixed(1),
    expected: +(w.expected * 100).toFixed(1),
    n: w.n,
  }));

  return (
    <Card title="Тоглолтын явц дахь хандлага">
      <Notice tone={summary.verdict === "late-lower" ? "warn" : "info"}>
        <strong>Дүгнэлт:</strong> {DRIFT_TEXT[summary.verdict]}
        {summary.chi2 !== null && summary.multipliersUsed.length > 0 && (
          <>
            {" "}
            (Үржвэрээр ангилсан нэгдсэн шалгуур: χ² = {summary.chi2.toFixed(2)}, {summary.level === "p01" ? "p<0.01" : summary.level === "p05" ? "p<0.05" : "p≥0.05"}; ашигласан үржвэр:{" "}
            {summary.multipliersUsed.map((m) => `×${m}`).join(", ")}; дундаж зөрүү {summary.diff === null ? "–" : `${(summary.diff * 100).toFixed(1)} нэгж хувь`}.)
          </>
        )}
      </Notice>

      <h3 className="mb-1 mt-3 text-sm font-bold">Онох хувь цохилтын дарааллаар (10 цохилтын цонх)</h3>
      {data.length === 0 ? (
        <p className="text-sm text-foreground/60">Цонх бүрт дор хаяж 5 цохилт хэрэгтэй. Дата хараахан хүрэлцэхгүй байна.</p>
      ) : (
        <div className="h-56" role="img" aria-label="Тоглолтын доторх цохилтын дарааллаар онох хувь ба үржвэрийн бүрдлээр хүлээгдэх хувь">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "currentColor" }} />
              <YAxis tick={{ fontSize: 11, fill: "currentColor" }} width={36} unit="%" domain={[0, 100]} />
              <Tooltip formatter={(v, name) => [`${v}%`, name]} labelFormatter={(l, p) => `${l}-р цохилт (${p[0]?.payload?.n ?? 0} цохилт)`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line name="Бодит онолт" type="monotone" dataKey="rate" stroke="#D9261C" strokeWidth={2} isAnimationActive={false} />
              <Line name="Үржвэрийн бүрдлээр хүлээгдэх" type="monotone" dataKey="expected" stroke="currentColor" strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="mt-1 text-xs text-foreground/60">
        Тасархай шугам: тухайн цонхонд гарсан үржвэрүүдийн бүрдлээр хэвийн үед гарах онох хувь. Улаан шугам зөвхөн үржвэр өөрчлөгдсөнөөс болж
        буурсан бол хоёр шугам хамт буурна; улаан нь тасархайгаас доош салвал л анхаарах шинж.
      </p>

      <h3 className="mb-1 mt-3 text-sm font-bold">Ижил үржвэр дотор: эхний хагас ба сүүлийн хагас</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-right text-sm">
          <thead className="text-xs text-foreground/60">
            <tr>
              <th className="py-1 text-left">Үржвэр</th>
              <th>Эхэн (оносон/цохилт)</th>
              <th>Сүүл (оносон/цохилт)</th>
              <th>Зөрүү</th>
              <th>z</th>
              <th>Дүгнэлт</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.multiplier} className="border-t border-foreground/10">
                <td className="py-2 text-left font-bold">×{r.multiplier}</td>
                <td>
                  {fmtPct(r.early.rate)} ({fmtInt(r.early.hits)}/{fmtInt(r.early.n)})
                </td>
                <td>
                  {fmtPct(r.late.rate)} ({fmtInt(r.late.hits)}/{fmtInt(r.late.n)})
                </td>
                <td>{r.diff === null ? "–" : `${r.diff > 0 ? "+" : ""}${(r.diff * 100).toFixed(1)}`}</td>
                <td>{r.z === null ? "–" : r.z.toFixed(2)}</td>
                <td className={r.verdict === "late-lower" ? "font-bold text-led" : ""}>{ROW_LABEL[r.verdict]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-foreground/60">
        Тоглолт бүрийг дундуур нь хувааж, эхний ба сүүлийн хагасын онох хувийг зөвхөн ижил үржвэр дотор харьцуулна. Үржвэр бүрт хагас тус бүр{" "}
        {MIN_ROUNDS_PER_HALF}+ цохилт хүрэхэд л шалгана (|z| ≥ 1.96 бол ач холбогдолтой). Таван үржвэрийг тус тусад нь шалгахад санамсаргүй
        «илрэл» гарч болох тул ерөнхий дүгнэлтийг нэгдсэн шалгуураар гаргана. Ач холбогдолтой зөрүү нь шалтгааныг батлахгүй: ядрах, бооцоо,
        ассан нүхний байрлал өөрчлөгдөх зэрэг бусад тайлбар байж болно.
      </p>
    </Card>
  );
}
