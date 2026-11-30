"use client";

import { ActiveSession } from "@/components/ActiveSession";
import { StartForm } from "@/components/StartForm";
import { useData } from "@/lib/data/store";

export default function PlayPage() {
  const { tables } = useData();
  const active = tables.sessions.find((s) => s.ended_at === null);
  return active ? <ActiveSession key={active.id} session={active} /> : <StartForm />;
}
