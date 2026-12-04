"use client";

import { useEffect } from "react";

/** Makes the arcade open with no network. Development builds change too often to cache. */
export function RegisterSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        if (navigator.onLine) reg.active?.postMessage("precache");
      })
      .catch(() => undefined);
  }, []);
  return null;
}
