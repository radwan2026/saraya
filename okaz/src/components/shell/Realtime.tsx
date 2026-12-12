"use client";
import { useEffect, useState } from "react";

/** One EventSource per tab; re-broadcasts server events on window for components to consume. */
export function Realtime() {
  useEffect(() => {
    let es: EventSource | null = null;
    let retry = 1000;
    const connect = () => {
      es = new EventSource("/api/v1/stream");
      es.onmessage = (e) => {
        retry = 1000;
        try { window.dispatchEvent(new CustomEvent("okaz:event", { detail: JSON.parse(e.data) })); } catch { /* ignore */ }
      };
      es.onerror = () => { es?.close(); setTimeout(connect, (retry = Math.min(retry * 2, 30000))); };
    };
    connect();
    return () => es?.close();
  }, []);
  return null;
}

export function LiveCount({ kind, initial }: { kind: "messages" | "notifications" | "offers"; initial: number }) {
  const [n, setN] = useState(initial);
  useEffect(() => setN(initial), [initial]);
  useEffect(() => {
    const on = async () => {
      const r = await fetch("/api/v1/me/counts", { cache: "no-store" }).catch(() => null);
      if (r?.ok) setN((await r.json())[kind] ?? 0);
    };
    window.addEventListener("okaz:event", on);
    return () => window.removeEventListener("okaz:event", on);
  }, [kind]);
  if (!n) return null;
  return <span className="absolute -end-0.5 -top-0.5 grid min-w-[1.15rem] place-items-center rounded-full bg-gold px-1 text-[0.65rem] font-bold text-emerald-deep ring-2 ring-white">{n > 99 ? "99+" : n}</span>;
}
