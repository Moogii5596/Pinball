"use client";

import { useRef, useState } from "react";
import { SyncBadge } from "@/components/AppShell";
import { emptyMachineConfig, MachineConfigFields, machineConfigOf, resolveMachineConfig } from "@/components/MachineConfigFields";
import { Button, Card, Field, Modal, Notice, NumberInput, Segmented, Select, TextInput } from "@/components/ui";
import { makeBackup, parseBackup } from "@/lib/data/backup";
import { centerDeletions, machineDeletions, sessionDeletions } from "@/lib/data/cascade";
import { newId, useAuth, useData } from "@/lib/data/store";
import { downloadText, fmtDateTime, fmtInt, fmtSigned, parseIntInput, TX_LABEL } from "@/lib/format";
import { balances, formatMnt, sessionFlow, validateLedger } from "@/lib/money";
import { MULTIPLIERS, type BetMode, type KellyFractionSetting, type Machine, type MarblePackage, type MarbleTransaction, type TransactionType } from "@/lib/types";

export default function DataPage() {
  return (
    <>
      <SettingsCard />
      <PackagesCard />
      <PlacesCard />
      <SessionsCard />
      <TransactionsCard />
      <BackupCard />
      <AccountCard />
    </>
  );
}

function SettingsCard() {
  const { settings, saveSettings } = useData();
  const [minBet, setMinBet] = useState(String(settings.min_bet));
  const [maxBet, setMaxBet] = useState(String(settings.max_bet));
  const [threshold, setThreshold] = useState(String(settings.card_threshold));
  const [cardValue, setCardValue] = useState(settings.card_value_mnt === null ? "" : String(settings.card_value_mnt));
  const [error, setError] = useState<string | null>(null);

  function saveCard() {
    const t = parseIntInput(threshold);
    const v = cardValue === "" ? null : parseIntInput(cardValue);
    if (t === null || t < 1) return setError("Картын босго 1-ээс багагүй байна.");
    if (cardValue !== "" && (v === null || v < 0)) return setError("Картын үнэ цэнэ буруу байна.");
    setError(null);
    saveSettings({ card_threshold: t, card_value_mnt: v });
  }

  function saveBets() {
    const min = parseIntInput(minBet);
    const max = maxBet === "" ? 0 : parseIntInput(maxBet);
    if (min === null || min < 1) return setError("Доод бооцоо 1-ээс багагүй байна.");
    if (max === null || max < 0 || (max > 0 && max < min)) return setError("Дээд бооцоо доод бооцооноос багагүй, эсвэл 0 (хязгааргүй) байна.");
    setError(null);
    saveSettings({ min_bet: min, max_bet: max });
  }

  return (
    <Card title="Тохиргоо">
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Доод бооцоо">{(id) => <NumberInput id={id} value={minBet} onChange={setMinBet} onBlur={saveBets} />}</Field>
          <Field label="Дээд бооцоо" hint="0 = хязгааргүй">
            {(id) => <NumberInput id={id} value={maxBet} onChange={setMaxBet} onBlur={saveBets} />}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Карт авах босго" hint="Нэг цохилтоор гарах шаариг">
            {(id) => <NumberInput id={id} value={threshold} onChange={setThreshold} onBlur={saveCard} />}
          </Field>
          <Field label="Картын үнэ цэнэ ₮" hint="Нэг картын шагнал. Хоосон байж болно.">
            {(id) => <NumberInput id={id} value={cardValue} onChange={setCardValue} onBlur={saveCard} />}
          </Field>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <div className="mb-1 text-sm font-medium">Бооцооны горим</div>
          <Segmented<BetMode>
            label="Бооцооны горим"
            value={settings.bet_mode}
            onChange={(v) => saveSettings({ bet_mode: v })}
            options={[
              { value: "protect", label: "Ашиг хамгаалах" },
              { value: "card", label: "Карт агнах" },
            ]}
          />
          <p className="mt-1 text-xs text-foreground/60">
            Ашиг хамгаалах: дунджаар алдагдлыг багасгана (Келли). Карт агнах: оновол картад хүрэх хамгийн бага бооцоог зөвлөнө.
          </p>
        </div>
        <div>
          <div className="mb-1 text-sm font-medium">Тавих хэмжээ (ашиг хамгаалах горимд)</div>
          <Segmented<KellyFractionSetting>
            label="Тавих хэмжээ"
            value={settings.kelly_fraction}
            onChange={(v) => saveSettings({ kelly_fraction: v })}
            options={[
              { value: 0.25, label: "Болгоомжтой" },
              { value: 0.5, label: "Дунд" },
              { value: 1, label: "Зоримог" },
            ]}
          />
          <p className="mt-1 text-xs text-foreground/60">Давуу тал батлагдсан үед л нөлөөлнө. Бусад үед үргэлж доод бооцоо зөвлөнө.</p>
        </div>
      </div>
    </Card>
  );
}

function PackagesCard() {
  const { tables, upsert } = useData();
  const [editing, setEditing] = useState<MarblePackage | "new" | null>(null);
  const list = [...tables.marble_packages].sort((a, b) => a.marbles - b.marbles);
  return (
    <Card title="Шааригийн багцууд" action={<Button onClick={() => setEditing("new")}>+ Нэмэх</Button>}>
      <ul className="divide-y divide-foreground/10 text-sm">
        {list.map((p) => (
          <li key={p.id} className={`flex items-center justify-between gap-2 py-2 ${p.active ? "" : "opacity-50"}`}>
            <span className="min-w-0">
              <span className="block truncate font-medium">
                {p.name}
                {p.active ? "" : " (идэвхгүй)"}
              </span>
              <span className="text-xs text-foreground/60">
                {fmtInt(p.marbles)} шаариг · {formatMnt(p.price_mnt)} · нэг шаариг {(p.price_mnt / p.marbles).toFixed(1)} ₮
              </span>
            </span>
            <span className="flex shrink-0 gap-1">
              <Button variant="ghost" onClick={() => setEditing(p)}>Засах</Button>
              <Button variant="ghost" onClick={() => upsert("marble_packages", [{ ...p, active: !p.active }])}>
                {p.active ? "Идэвхгүй" : "Идэвхжүүлэх"}
              </Button>
            </span>
          </li>
        ))}
        {list.length === 0 && <li className="py-2 text-foreground/60">Багц алга. Төвийнхөө багцын үнийг нэмнэ үү.</li>}
      </ul>
      <p className="mt-2 text-xs text-foreground/60">Үнэ өөрчлөхөд өмнөх гүйлгээний дүн хэвээр үлдэнэ.</p>
      {editing && <PackageForm pkg={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function PackageForm({ pkg, onClose }: { pkg: MarblePackage | null; onClose: () => void }) {
  const { upsert } = useData();
  const [name, setName] = useState(pkg?.name ?? "");
  const [marbles, setMarbles] = useState(pkg ? String(pkg.marbles) : "");
  const [price, setPrice] = useState(pkg ? String(pkg.price_mnt) : "");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title={pkg ? "Багц засах" : "Багц нэмэх"} onClose={onClose}>
      <Field label="Нэр">{(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Шааригийн тоо">{(id) => <NumberInput id={id} value={marbles} onChange={setMarbles} />}</Field>
        <Field label="Үнэ ₮">{(id) => <NumberInput id={id} value={price} onChange={setPrice} />}</Field>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        variant="primary"
        onClick={() => {
          const m = parseIntInput(marbles);
          const p = parseIntInput(price);
          if (!name.trim()) return setError("Нэрээ оруулна уу.");
          if (m === null || m <= 0) return setError("Шааригийн тоо буруу байна.");
          if (p === null || p < 0) return setError("Үнээ оруулна уу.");
          upsert("marble_packages", [{ id: pkg?.id ?? newId(), name: name.trim(), marbles: m, price_mnt: p, active: pkg?.active ?? true }]);
          onClose();
        }}
      >
        Хадгалах
      </Button>
    </Modal>
  );
}

function PlacesCard() {
  const { tables, upsert, remove } = useData();
  const [error, setError] = useState<string | null>(null);
  const [machineForm, setMachineForm] = useState<{ centerId: string; machine: Machine | null } | null>(null);

  function renameCenter(id: string, current: string) {
    const name = window.prompt("Шинэ нэр", current)?.trim();
    if (name) upsert("centers", [{ ...tables.centers.find((c) => c.id === id)!, name }]);
  }

  function addCenter() {
    const name = window.prompt("Салбарын нэр")?.trim();
    if (name) upsert("centers", [{ id: newId(), name }]);
  }

  const layoutText = (m: Machine) => {
    const known = MULTIPLIERS.filter((x) => m.lit_counts[String(x)] !== undefined).map((x) => `×${x}: ${m.lit_counts[String(x)]}`);
    return `${m.hole_count} нүх · ${known.length ? known.join(", ") : "асах нүхний тоо тодорхойгүй"}`;
  };

  return (
    <Card title="Салбар ба машин" action={<Button onClick={addCenter}>+ Салбар</Button>}>
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="flex flex-col gap-3 text-sm">
        {tables.centers.map((c) => (
          <li key={c.id} className="rounded-xl border border-foreground/15 p-2">
            <div className="flex items-center justify-between gap-2">
              <strong className="min-w-0 truncate">{c.name}</strong>
              <span className="flex shrink-0 gap-1">
                <Button variant="ghost" onClick={() => renameCenter(c.id, c.name)}>Нэр солих</Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    const dels = centerDeletions(tables, c.id);
                    if (!dels) return setError(`«${c.name}» салбарт тоглолтоос гадуурх гүйлгээ байгаа тул устгах боломжгүй.`);
                    if (window.confirm(`«${c.name}» салбарыг машин, тоглолт, цохилттой нь устгах уу?`)) {
                      setError(null);
                      remove(dels);
                    }
                  }}
                >
                  Устгах
                </Button>
              </span>
            </div>
            <ul className="mt-1 divide-y divide-foreground/10 pl-3">
              {tables.machines.filter((m) => m.center_id === c.id).map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate">{m.name}</span>
                    <span className="block truncate text-xs text-foreground/60">{layoutText(m)}</span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <Button variant="ghost" onClick={() => setMachineForm({ centerId: c.id, machine: m })}>Тохиргоо</Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(`«${m.name}» машиныг бүх тоглолт, цохилттой нь устгах уу?`)) remove(machineDeletions(tables, [m.id]));
                      }}
                    >
                      Устгах
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
            <Button variant="ghost" className="mt-1" onClick={() => setMachineForm({ centerId: c.id, machine: null })}>+ Машин</Button>
          </li>
        ))}
        {tables.centers.length === 0 && <li className="text-foreground/60">Салбар алга.</li>}
      </ul>
      {machineForm && <MachineForm centerId={machineForm.centerId} machine={machineForm.machine} onClose={() => setMachineForm(null)} />}
    </Card>
  );
}

function MachineForm({ centerId, machine, onClose }: { centerId: string; machine: Machine | null; onClose: () => void }) {
  const { upsert } = useData();
  const [name, setName] = useState(machine?.name ?? "");
  const [config, setConfig] = useState(machine ? machineConfigOf(machine) : emptyMachineConfig);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title={machine ? "Машины тохиргоо" : "Машин нэмэх"} onClose={onClose}>
      <Field label="Машины нэр">{(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <MachineConfigFields value={config} onChange={setConfig} />
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        variant="primary"
        onClick={() => {
          const resolved = resolveMachineConfig(config);
          if (!name.trim()) return setError("Машины нэрээ оруулна уу.");
          if (resolved.error !== null) return setError(resolved.error);
          upsert("machines", [
            { ...machine, id: machine?.id ?? newId(), center_id: centerId, name: name.trim(), hole_count: resolved.hole_count, lit_counts: resolved.lit_counts },
          ]);
          onClose();
        }}
      >
        Хадгалах
      </Button>
    </Modal>
  );
}

function SessionsCard() {
  const { tables, remove } = useData();
  const sessions = [...tables.sessions].sort((a, b) => (a.started_at < b.started_at ? 1 : -1));
  const [error, setError] = useState<string | null>(null);
  return (
    <Card title={`Тоглолтууд (${sessions.length})`}>
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="divide-y divide-foreground/10 text-sm">
        {sessions.map((s) => {
          const m = tables.machines.find((x) => x.id === s.machine_id);
          const flow = sessionFlow(s, tables.marble_transactions, tables.rounds);
          return (
            <li key={s.id} className="flex items-center justify-between gap-2 py-1">
              <span className="min-w-0">
                <span className="block truncate">{fmtDateTime(s.started_at)} · {m?.name}</span>
                <span className="text-xs text-foreground/60">{fmtSigned(flow.net)} шаариг{s.ended_at ? "" : " · идэвхтэй"}</span>
              </span>
              <Button
                variant="ghost"
                onClick={() => {
                  const dels = sessionDeletions(tables, [s.id]);
                  const gone = new Set(dels.filter((d) => d.table === "marble_transactions").flatMap((d) => d.ids));
                  const rest = tables.marble_transactions.filter((t) => !gone.has(t.id));
                  if (validateLedger(rest).some((i) => i.kind === "stored-negative")) {
                    return setError("Энэ тоглолтыг устгавал хадгалуулсан үлдэгдэл хасах болно. Эхлээд түүнээс авсан гүйлгээг засна уу.");
                  }
                  if (window.confirm("Тоглолтыг цохилт, гүйлгээтэй нь устгах уу?")) {
                    setError(null);
                    remove(dels);
                  }
                }}
              >
                Устгах
              </Button>
            </li>
          );
        })}
        {sessions.length === 0 && <li className="py-2 text-foreground/60">Тоглолт алга.</li>}
      </ul>
    </Card>
  );
}

function TransactionsCard() {
  const { tables, remove } = useData();
  const [editing, setEditing] = useState<MarbleTransaction | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const all = [...tables.marble_transactions].sort((a, b) => (a.at < b.at ? 1 : -1));
  const list = showAll ? all : all.slice(0, 20);
  const stored = balances(tables.marble_transactions, tables.rounds).stored;
  return (
    <Card title="Шааригийн гүйлгээ" action={<Button onClick={() => setEditing("new")} disabled={tables.centers.length === 0}>+ Гүйлгээ</Button>}>
      <p className="mb-2 text-sm">Хадгалуулсан үлдэгдэл: <strong>{fmtInt(stored)}</strong> шаариг</p>
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="divide-y divide-foreground/10 text-sm">
        {list.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-2 py-1">
            <span className="min-w-0">
              <span className="block truncate">
                {TX_LABEL[t.type]}: {fmtInt(t.marbles)} шаариг{t.amount_mnt !== null ? `, ${formatMnt(t.amount_mnt)}` : ""}
              </span>
              <span className="block truncate text-xs text-foreground/60">
                {fmtDateTime(t.at)} · {tables.centers.find((c) => c.id === t.center_id)?.name}
                {t.session_id ? " · тоглолт" : ""}
                {t.note ? ` · ${t.note}` : ""}
              </span>
            </span>
            <span className="flex shrink-0 gap-1">
              <Button variant="ghost" onClick={() => setEditing(t)}>Засах</Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const rest = tables.marble_transactions.filter((x) => x.id !== t.id);
                  if (validateLedger(rest).some((i) => i.kind === "stored-negative")) {
                    return setError("Энэ гүйлгээг устгавал хадгалуулсан үлдэгдэл хасах болно.");
                  }
                  if (window.confirm("Гүйлгээг устгах уу? Үлдэгдлүүд дахин бодогдоно.")) {
                    setError(null);
                    remove([{ table: "marble_transactions", ids: [t.id] }]);
                  }
                }}
              >
                Устгах
              </Button>
            </span>
          </li>
        ))}
        {all.length === 0 && <li className="py-2 text-foreground/60">Гүйлгээ алга.</li>}
      </ul>
      {all.length > 20 && !showAll && <Button variant="ghost" onClick={() => setShowAll(true)}>Бүгдийг харах ({all.length})</Button>}
      {editing && <TransactionForm tx={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

const MANUAL_TYPES: TransactionType[] = ["buy", "spend", "adjust"];

function TransactionForm({ tx, onClose }: { tx: MarbleTransaction | null; onClose: () => void }) {
  const { tables, upsert } = useData();
  const [type, setType] = useState<TransactionType>(tx?.type ?? "buy");
  const [centerId, setCenterId] = useState(tx?.center_id ?? tables.centers[0]?.id ?? "");
  const [marbles, setMarbles] = useState(tx ? String(tx.marbles) : "");
  const [amount, setAmount] = useState(tx?.amount_mnt != null ? String(tx.amount_mnt) : "");
  const [note, setNote] = useState(tx?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  function save() {
    const m = parseIntInput(marbles);
    const a = amount === "" ? null : parseIntInput(amount);
    if (m === null || (type === "adjust" ? m === 0 : m <= 0)) return setError("Шааригийн тоо буруу байна.");
    if (type === "buy" && (a === null || a < 0)) return setError("Төлсөн ₮ дүнг оруулна уу.");
    if (type === "adjust" && !note.trim()) return setError("Засварт тайлбар заавал бичнэ.");
    const row: MarbleTransaction = {
      id: tx?.id ?? newId(),
      center_id: centerId,
      session_id: tx?.session_id ?? null,
      at: tx?.at ?? new Date().toISOString(),
      type,
      marbles: m,
      amount_mnt: type === "buy" ? a : null,
      package_id: tx?.package_id ?? null,
      note: note.trim() || null,
    };
    const next = [...tables.marble_transactions.filter((x) => x.id !== row.id), row];
    if (validateLedger(next).some((i) => i.kind === "stored-negative")) {
      return setError("Ингэвэл хадгалуулсан үлдэгдэл хасах болно: үлдэгдлээс илүүг авах боломжгүй.");
    }
    upsert("marble_transactions", [row]);
    onClose();
  }

  return (
    <Modal title={tx ? "Гүйлгээ засах" : "Гүйлгээ нэмэх"} onClose={onClose}>
      {tx ? (
        <p className="text-sm">
          {TX_LABEL[tx.type]} · {fmtDateTime(tx.at)}
        </p>
      ) : (
        <>
          <Field label="Төрөл" hint="Тоглолтоос гадуурх гүйлгээ хадгалуулсан үлдэгдэлд шууд нөлөөлнө.">
            {(id) => (
              <Select id={id} value={type} onChange={(e) => setType(e.target.value as TransactionType)}>
                {MANUAL_TYPES.map((t) => (
                  <option key={t} value={t}>{TX_LABEL[t]}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Салбар">
            {(id) => (
              <Select id={id} value={centerId} onChange={(e) => setCenterId(e.target.value)}>
                {tables.centers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            )}
          </Field>
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Шаариг" hint={type === "adjust" ? "Хасах бол − тэмдэгтэй" : undefined}>
          {(id) => <NumberInput id={id} value={marbles} onChange={setMarbles} />}
        </Field>
        {type === "buy" && <Field label="Төлсөн ₮">{(id) => <NumberInput id={id} value={amount} onChange={setAmount} />}</Field>}
      </div>
      <Field label={type === "adjust" ? "Тайлбар (заавал)" : "Тайлбар"}>
        {(id) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Button variant="primary" onClick={save}>Хадгалах</Button>
    </Modal>
  );
}

function BackupCard() {
  const { tables, restore, clearAll } = useData();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const result = parseBackup(await file.text());
    if (!result.ok) return setMessage({ tone: "error", text: result.error });
    const n = result.tables.rounds.length;
    if (!window.confirm(`Нөөцөөс сэргээх үү? ${result.tables.sessions.length} тоглолт, ${n} цохилт нэмэгдэнэ/шинэчлэгдэнэ.`)) return;
    restore(result.tables);
    setMessage({ tone: "info", text: "Нөөцөөс сэргээлээ." });
  }

  return (
    <Card title="Нөөц ба цэвэрлэгээ">
      <div className="flex flex-col gap-2">
        <Button
          onClick={() =>
            downloadText(`pinball-nuuts-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(makeBackup(tables), null, 2), "application/json")
          }
        >
          JSON нөөц файл татах
        </Button>
        <Button onClick={() => fileRef.current?.click()}>Нөөцөөс сэргээх</Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} aria-label="Нөөц файл сонгох" />
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <Button
          variant="danger"
          onClick={() => {
            const answer = window.prompt('Пинболлын бүх бичлэг устана, буцаах боломжгүй. Баталгаажуулахын тулд "УСТГА" гэж бичнэ үү.');
            if (answer?.trim().toUpperCase() === "УСТГА") {
              clearAll();
              setMessage({ tone: "info", text: "Бүх датаг арилгалаа." });
            }
          }}
        >
          Бүх датаг арилгах
        </Button>
      </div>
    </Card>
  );
}

function AccountCard() {
  const { signOut } = useAuth();
  const { sync } = useData();
  return (
    <Card title="Синк ба бүртгэл">
      <div className="flex flex-col gap-2 text-sm">
        <div className="flex items-center justify-between">
          <span>Синкийн төлөв</span>
          <SyncBadge />
        </div>
        {sync.error && <Notice tone="error">Илгээж чадсангүй: {sync.error}. Автоматаар дахин оролдоно.</Notice>}
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate">Админ нууц үгээр нэвтэрсэн</span>
          <Button
            onClick={() => {
              if (sync.pending > 0 && !window.confirm(`Илгээгдээгүй ${sync.pending} бичлэг байна. Гарвал алдагдана. Гарах уу?`)) return;
              void signOut();
            }}
          >
            Гарах
          </Button>
        </div>
      </div>
    </Card>
  );
}
