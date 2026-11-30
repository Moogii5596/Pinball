"use client";

import { parseIntInput } from "@/lib/format";
import { DEFAULT_HOLE_COUNT, MULTIPLIERS, type Machine } from "@/lib/types";
import { Field, NumberInput } from "./ui";

export interface MachineConfigValue {
  holeCount: string;
  lit: Record<string, string>;
}

export const emptyMachineConfig: MachineConfigValue = { holeCount: "", lit: {} };

export function machineConfigOf(m: Pick<Machine, "hole_count" | "lit_counts">): MachineConfigValue {
  return {
    holeCount: String(m.hole_count),
    lit: Object.fromEntries(Object.entries(m.lit_counts).map(([k, v]) => [k, String(v)])),
  };
}

export type MachineConfigResult =
  | { error: string }
  | { error: null; hole_count: number; lit_counts: Record<string, number> };

/** Blank fields are fine: hole count falls back to 12 and unknown lit counts are learned later. */
export function resolveMachineConfig(v: MachineConfigValue): MachineConfigResult {
  const holes = v.holeCount === "" ? DEFAULT_HOLE_COUNT : parseIntInput(v.holeCount);
  if (holes === null || holes < 2 || holes > 64) return { error: "Нийт нүхний тоо 2-оос 64-ийн хооронд байна." };
  const lit_counts: Record<string, number> = {};
  for (const [key, text] of Object.entries(v.lit)) {
    if (text === "") continue;
    const n = parseIntInput(text);
    if (n === null || n < 1 || n >= holes) return { error: `×${key} дээр асах нүхний тоо 1-ээс ${holes - 1}-ийн хооронд байна.` };
    lit_counts[key] = n;
  }
  return { error: null, hole_count: holes, lit_counts };
}

export function MachineConfigFields({ value, onChange }: { value: MachineConfigValue; onChange: (v: MachineConfigValue) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Field label="Нийт нүхний тоо" hint="Хоосон орхивол 12 гэж үзнэ.">
        {(id) => (
          <NumberInput id={id} value={value.holeCount} placeholder={String(DEFAULT_HOLE_COUNT)} onChange={(s) => onChange({ ...value, holeCount: s })} />
        )}
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Үржвэр бүрт асах нүхний тоо</legend>
        <div className="grid grid-cols-5 gap-1">
          {MULTIPLIERS.map((m) => (
            <label key={m} className="flex flex-col items-center gap-1 text-sm font-semibold">
              ×{m}
              <NumberInput
                aria-label={`×${m} дээр асах нүхний тоо`}
                value={value.lit[String(m)] ?? ""}
                placeholder="?"
                onChange={(s) => onChange({ ...value, lit: { ...value.lit, [String(m)]: s } })}
                className="px-1 text-center"
              />
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-foreground/60">Мэдэхгүй бол хоосон орхино уу: таны тэмдэглэсэн ассан нүхнээс апп өөрөө суралцана.</p>
      </fieldset>
    </div>
  );
}
