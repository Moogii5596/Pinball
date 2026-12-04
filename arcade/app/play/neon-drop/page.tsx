import type { Metadata } from "next";
import { NeonDropClient } from "@/components/ClientOnly";

export const metadata: Metadata = { title: "Неон унагаах · Гялбаа" };

export default function NeonDropPage() {
  return <NeonDropClient />;
}
