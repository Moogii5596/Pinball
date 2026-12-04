"use client";

import dynamic from "next/dynamic";

/** The game reads device settings and draws on a canvas: render it in the browser only. */
export const NeonDropClient = dynamic(() => import("./NeonDropGame"), {
  ssr: false,
  loading: () => <p className="loading">Самбарыг бэлдэж байна…</p>,
});
