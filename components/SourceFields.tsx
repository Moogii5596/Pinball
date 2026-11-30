"use client";

import { formatMnt } from "@/lib/money";
import { fmtInt, parseIntInput } from "@/lib/format";
import type { MarblePackage, MarbleTransaction } from "@/lib/types";
import { newId } from "@/lib/data/store";
import { Field, NumberInput, Select } from "./ui";

export interface SourceValue {
  packageId: string;
  buyMarbles: string;
  buyAmount: string;
  withdraw: string;
}

export const emptySource: SourceValue = { packageId: "", buyMarbles: "", buyAmount: "", withdraw: "" };

export interface SourceResult {
  error: string | null;
  total: number;
  /** Ledger rows to write for this top-up. */
  build(centerId: string, sessionId: string, at: string): MarbleTransaction[];
}

/** Validates the marble source and prepares its ledger rows. */
export function resolveSource(v: SourceValue, stored: number): SourceResult {
  const buy = v.buyMarbles === "" ? 0 : parseIntInput(v.buyMarbles);
  const amount = v.buyAmount === "" ? null : parseIntInput(v.buyAmount);
  const wd = v.withdraw === "" ? 0 : parseIntInput(v.withdraw);
  let error: string | null = null;
  if (buy === null || buy < 0) error = "Худалдаж авах шааригийн тоо буруу байна.";
  else if (wd === null || wd < 0) error = "Хадгалуулснаас авах тоо буруу байна.";
  else if (buy > 0 && (amount === null || amount < 0)) error = "Худалдаж авсан шааригийн төлсөн ₮ дүнг оруулна уу.";
  else if (wd > stored) error = `Хадгалуулсан үлдэгдлээс (${fmtInt(stored)}) илүүг авах боломжгүй.`;
  else if (buy + wd <= 0) error = "Шааригийн тоогоо оруулна уу.";
  const b = buy ?? 0;
  const w = wd ?? 0;
  return {
    error,
    total: b + w,
    build(centerId, sessionId, at) {
      const rows: MarbleTransaction[] = [];
      const common = { center_id: centerId, session_id: sessionId, at, note: null };
      if (b > 0) {
        rows.push({ ...common, id: newId(), type: "buy", marbles: b, amount_mnt: amount ?? 0, package_id: v.packageId || null });
      }
      if (w > 0) rows.push({ ...common, id: newId(), type: "withdraw", marbles: w, amount_mnt: null, package_id: null });
      return rows;
    },
  };
}

export function SourceFields({
  value,
  onChange,
  packages,
  stored,
}: {
  value: SourceValue;
  onChange: (v: SourceValue) => void;
  packages: MarblePackage[];
  stored: number;
}) {
  const active = packages.filter((p) => p.active);
  return (
    <div className="flex flex-col gap-3">
      <Field
        label="Багц худалдаж авах"
        hint={active.length === 0 ? "Багц тохируулаагүй байна. «Дата» табаас нэмж болно, эсвэл доор гараар бөглөнө үү." : undefined}
      >
        {(id) => (
          <Select
            id={id}
            value={value.packageId}
            onChange={(e) => {
              const p = active.find((x) => x.id === e.target.value);
              onChange({
                ...value,
                packageId: e.target.value,
                buyMarbles: p ? String(p.marbles) : value.buyMarbles,
                buyAmount: p ? String(p.price_mnt) : value.buyAmount,
              });
            }}
          >
            <option value="">Багцгүй / авахгүй</option>
            {active.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}: {fmtInt(p.marbles)} шаариг, {formatMnt(p.price_mnt)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Авах шаариг">
          {(id) => <NumberInput id={id} value={value.buyMarbles} onChange={(s) => onChange({ ...value, buyMarbles: s })} placeholder="0" />}
        </Field>
        <Field label="Төлсөн ₮">
          {(id) => <NumberInput id={id} value={value.buyAmount} onChange={(s) => onChange({ ...value, buyAmount: s })} placeholder="0" />}
        </Field>
      </div>
      <Field label="Хадгалуулснаасаа авах" hint={`Хадгалуулсан үлдэгдэл: ${fmtInt(stored)} шаариг (бүх салбарт хүчинтэй)`}>
        {(id) => (
          <NumberInput
            id={id}
            value={value.withdraw}
            onChange={(s) => onChange({ ...value, withdraw: s })}
            placeholder="0"
            disabled={stored <= 0}
          />
        )}
      </Field>
    </div>
  );
}
