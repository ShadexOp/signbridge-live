"use client";

import { useEffect } from "react";

/** Registers the service worker (production only, so development hot-reload isn't affected). */
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("service worker not registered:", e));
    }
  }, []);
  return null;
}
