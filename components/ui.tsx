"use client";

import { useEffect, useId, useRef } from "react";

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-duck text-ink hover:brightness-95",
  secondary: "bg-surface text-foreground border border-foreground/20 hover:bg-foreground/5",
  danger: "bg-led text-white hover:brightness-110",
  ghost: "text-foreground hover:bg-foreground/10",
};

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-11 rounded-xl px-4 py-2 text-base font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${VARIANT[variant]} ${className}`}
    />
  );
}

export function Card({
  title,
  children,
  className = "",
  action,
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={`rounded-2xl bg-surface p-4 shadow-sm ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-base font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const INPUT =
  "min-h-11 w-full rounded-xl border border-foreground/25 bg-background px-3 py-2 text-base text-foreground placeholder:text-foreground/40";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-foreground/60">{hint}</p>}
    </div>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input type="text" {...props} className={`${INPUT} ${props.className ?? ""}`} />;
}

/** Whole-number input kept as text so it can be empty while typing. */
export function NumberInput({
  value,
  onChange,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      {...props}
      type="text"
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d-]/g, ""))}
      className={`${INPUT} ${props.className ?? ""}`}
    />
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${INPUT} ${props.className ?? ""}`} />;
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl bg-foreground/10 p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold ${
            o.value === value ? "bg-ink text-white dark:bg-duck dark:text-ink" : "text-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[min(100vw-1.5rem,28rem)] rounded-2xl bg-surface p-4 text-foreground backdrop:bg-black/50"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        <Button variant="ghost" aria-label="Хаах" onClick={onClose} className="px-3">
          ✕
        </Button>
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </dialog>
  );
}

export function Notice({ tone, children }: { tone: "warn" | "error" | "info"; children: React.ReactNode }) {
  const cls =
    tone === "error"
      ? "border-led bg-led/10"
      : tone === "warn"
        ? "border-duck bg-duck/20"
        : "border-foreground/20 bg-foreground/5";
  return (
    <p role={tone === "info" ? "status" : "alert"} className={`rounded-xl border-l-4 px-3 py-2 text-sm ${cls}`}>
      {children}
    </p>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-foreground/60">{label}</div>
      <div className="break-words text-lg font-bold leading-tight">{value}</div>
      {sub && <div className="truncate text-xs text-foreground/60">{sub}</div>}
    </div>
  );
}
