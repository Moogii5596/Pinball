"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthProvider, DataProvider, useAuth, useData } from "@/lib/data/store";
import { Button, Card, Field, Notice, TextInput } from "./ui";

const TABS = [
  { href: "/", label: "Тоглох", icon: "●" },
  { href: "/report", label: "Тайлан", icon: "▥" },
  { href: "/data", label: "Дата", icon: "⚙" },
] as const;

export function SyncBadge() {
  const { sync, retrySync } = useData();
  if (sync.pending === 0) return <span className="text-xs text-foreground/60">✓ хадгалагдсан</span>;
  return (
    <button type="button" onClick={retrySync} className="min-h-11 text-xs font-semibold text-led" title={sync.error ?? ""}>
      ⟳ илгээгдээгүй {sync.pending} бичлэг
    </button>
  );
}

function Login() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(await signIn(email.trim(), password).catch(() => "Сүлжээний алдаа. Дахин оролдоно уу."));
    setBusy(false);
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-4">
      <div className="text-center">
        <div aria-hidden className="mx-auto mb-3 h-14 w-14 rounded-full bg-led shadow-[0_0_18px_3px_rgba(217,38,28,0.7)]" />
        <h1 className="text-2xl font-bold">Пинболл бүртгэл</h1>
      </div>
      <Card>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Field label="Имэйл">
            {(id) => (
              <TextInput id={id} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            )}
          </Field>
          <Field label="Нууц үг">
            {(id) => (
              <TextInput
                id={id}
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Нэвтэрч байна…" : "Нэвтрэх"}
          </Button>
        </form>
      </Card>
    </main>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname().replace(/\/+$/, "") || "/";
  const { loading, loadError, reload } = useData();
  return (
    <>
      <header className="no-print sticky top-0 z-10 flex items-center justify-between bg-ink px-4 py-2 text-white">
        <span className="font-bold">Пинболл бүртгэл</span>
        <span className="[&_*]:text-white/80">
          <SyncBadge />
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 p-3 pb-24">
        {loadError && (
          <Notice tone="warn">
            {/schema/i.test(loadError)
              ? "Датабаазын pinball schema Data API-д нээгдээгүй байна (Supabase → Project Settings → Data API → Exposed schemas)."
              : "Сервертэй холбогдож чадсангүй: төхөөрөмж дээрх хуулбараар ажиллаж байна."}{" "}
            Бүртгэл төхөөрөмж дээр хадгалагдаж, холболт сэргэхэд илгээгдэнэ.{" "}
            <button type="button" className="min-h-11 font-semibold underline" onClick={() => void reload()}>
              Дахин оролдох
            </button>
          </Notice>
        )}
        {loading ? <p className="p-6 text-center text-foreground/60">Ачаалж байна…</p> : children}
      </main>
      <nav aria-label="Үндсэн цэс" className="no-print fixed inset-x-0 bottom-0 z-10 border-t border-foreground/15 bg-surface">
        <ul className="mx-auto flex max-w-xl">
          {TABS.map((t) => {
            const active = pathname === t.href;
            return (
              <li key={t.href} className="flex-1">
                <Link
                  href={t.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center text-xs font-semibold ${
                    active ? "border-t-4 border-duck text-foreground" : "border-t-4 border-transparent text-foreground/60"
                  }`}
                >
                  <span aria-hidden className="text-lg leading-none">
                    {t.icon}
                  </span>
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

function Gate({ children }: { children: React.ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <p className="p-6 text-center text-foreground/60">Ачаалж байна…</p>;
  if (!user) return <Login />;
  return (
    <DataProvider key={user.id} userId={user.id}>
      <Shell>{children}</Shell>
    </DataProvider>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // Development builds change too often to cache.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    navigator.serviceWorker
      .register(`${base}/sw.js`, { scope: `${base}/` })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        if (navigator.onLine) reg.active?.postMessage("precache");
      })
      .catch(() => undefined);
  }, []);
  return (
    <AuthProvider>
      <Gate>{children}</Gate>
    </AuthProvider>
  );
}
