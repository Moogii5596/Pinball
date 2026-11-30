"use client";

import { useState } from "react";
import { balances } from "@/lib/money";
import { parseIntInput } from "@/lib/format";
import { newId, useData } from "@/lib/data/store";
import type { StopLimitUnit } from "@/lib/types";
import { emptyMachineConfig, MachineConfigFields, resolveMachineConfig } from "./MachineConfigFields";
import { emptySource, resolveSource, SourceFields } from "./SourceFields";
import { Button, Card, Field, Notice, NumberInput, Segmented, Select, TextInput } from "./ui";

const NEW = "__new__";

export function StartForm() {
  const { tables, upsert } = useData();
  const lastSession = [...tables.sessions].sort((a, b) => (a.started_at < b.started_at ? 1 : -1))[0];
  const lastMachine = tables.machines.find((m) => m.id === lastSession?.machine_id);

  const [centerId, setCenterId] = useState(lastMachine?.center_id ?? tables.centers[0]?.id ?? NEW);
  const [centerName, setCenterName] = useState("");
  const machinesHere = tables.machines.filter((m) => m.center_id === centerId);
  const [machineId, setMachineId] = useState(lastMachine?.id ?? machinesHere[0]?.id ?? NEW);
  const [machineName, setMachineName] = useState("");
  const [machineConfig, setMachineConfig] = useState(emptyMachineConfig);
  const [source, setSource] = useState(emptySource);
  const [limit, setLimit] = useState("");
  const [unit, setUnit] = useState<StopLimitUnit>("marbles");
  const [error, setError] = useState<string | null>(null);

  const stored = balances(tables.marble_transactions, tables.rounds).stored;
  const machineValue = machinesHere.some((m) => m.id === machineId) ? machineId : NEW;

  function start() {
    const src = resolveSource(source, stored);
    const stop = limit === "" ? null : parseIntInput(limit);
    if (centerId === NEW && !centerName.trim()) return setError("Салбарын нэрээ оруулна уу.");
    if (machineValue === NEW && !machineName.trim()) return setError("Машины нэрээ оруулна уу.");
    const config = resolveMachineConfig(machineValue === NEW ? machineConfig : emptyMachineConfig);
    if (config.error !== null) return setError(config.error);
    if (src.error) return setError(src.error);
    if (limit !== "" && (stop === null || stop <= 0)) return setError("Зогсох хязгаар буруу байна.");

    let cId = centerId;
    if (cId === NEW) {
      cId = newId();
      upsert("centers", [{ id: cId, name: centerName.trim() }]);
    }
    let mId = machineValue;
    if (mId === NEW) {
      mId = newId();
      upsert("machines", [{ id: mId, center_id: cId, name: machineName.trim(), hole_count: config.hole_count, lit_counts: config.lit_counts }]);
    }
    const now = new Date().toISOString();
    const sessionId = newId();
    upsert("sessions", [
      { id: sessionId, machine_id: mId, started_at: now, ended_at: null, stop_limit: stop, stop_limit_unit: stop === null ? null : unit },
    ]);
    upsert("marble_transactions", src.build(cId, sessionId, now));
  }

  return (
    <Card title="Тоглолт эхлүүлэх">
      <div className="flex flex-col gap-3">
        <Field label="Салбар">
          {(id) => (
            <Select
              id={id}
              value={centerId}
              onChange={(e) => {
                setCenterId(e.target.value);
                setMachineId(tables.machines.find((m) => m.center_id === e.target.value)?.id ?? NEW);
              }}
            >
              {tables.centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value={NEW}>+ Шинэ салбар</option>
            </Select>
          )}
        </Field>
        {centerId === NEW && (
          <Field label="Шинэ салбарын нэр">
            {(id) => <TextInput id={id} value={centerName} onChange={(e) => setCenterName(e.target.value)} />}
          </Field>
        )}
        <Field label="Машин">
          {(id) => (
            <Select id={id} value={machineValue} onChange={(e) => setMachineId(e.target.value)}>
              {machinesHere.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              <option value={NEW}>+ Шинэ машин</option>
            </Select>
          )}
        </Field>
        {machineValue === NEW && (
          <>
            <Field label="Шинэ машины нэр">
              {(id) => <TextInput id={id} value={machineName} onChange={(e) => setMachineName(e.target.value)} />}
            </Field>
            <MachineConfigFields value={machineConfig} onChange={setMachineConfig} />
          </>
        )}

        <h3 className="mt-2 text-sm font-bold">Шааригийн эх үүсвэр</h3>
        <SourceFields value={source} onChange={setSource} packages={tables.marble_packages} stored={stored} />

        <h3 className="mt-2 text-sm font-bold">Зогсох хязгаар (заавал биш)</h3>
        <div className="grid grid-cols-2 items-end gap-2">
          <Field label="Алдагдал хүрвэл зогсох">
            {(id) => <NumberInput id={id} value={limit} onChange={setLimit} placeholder="хязгааргүй" />}
          </Field>
          <Segmented
            label="Хязгаарын нэгж"
            value={unit}
            onChange={setUnit}
            options={[
              { value: "marbles", label: "шаариг" },
              { value: "mnt", label: "₮" },
            ]}
          />
        </div>

        {error && <Notice tone="error">{error}</Notice>}
        <Button variant="primary" onClick={start} className="mt-1 min-h-14 text-lg">
          Эхлүүлэх
        </Button>
      </div>
    </Card>
  );
}
