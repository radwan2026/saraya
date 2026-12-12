"use client";
import { useFormStatus } from "react-dom";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, AlertTriangle, CheckCircle2, X } from "lucide-react";
import { btn, cx } from "./index";

export function SubmitButton({ children, variant = "primary", size = "md", className, pendingText, ...rest }:
  { children: ReactNode; variant?: Parameters<typeof btn>[0]; size?: Parameters<typeof btn>[1]; className?: string; pendingText?: string; name?: string; value?: string; formAction?: (fd: FormData) => void }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={btn(variant, size, className)} {...rest}>
      {pending && <Loader2 className="h-4 w-4 animate-spin" />}{pending && pendingText ? pendingText : children}
    </button>
  );
}

/** Submit button that asks for confirmation in an accessible dialog before submitting its form. */
export function ConfirmSubmit({ children, title, body, confirmText = "تأكيد", variant = "primary", size = "md", className, danger }:
  { children: ReactNode; title: string; body?: string; confirmText?: string; variant?: Parameters<typeof btn>[0]; size?: Parameters<typeof btn>[1]; className?: string; danger?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const { pending } = useFormStatus();
  return (
    <>
      <button type="button" ref={btnRef} disabled={pending} className={btn(variant, size, className)} onClick={() => ref.current?.showModal()}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}{children}
      </button>
      <dialog ref={ref} className="w-[min(92vw,420px)] rounded-2xl p-0 shadow-lift backdrop:bg-charcoal/50" aria-labelledby="cf-title">
        <div className="p-6">
          <div className={cx("mb-3 grid h-11 w-11 place-items-center rounded-full", danger ? "bg-red-50 text-red-600" : "bg-brand-50 text-brand")}><AlertTriangle className="h-5 w-5" /></div>
          <h2 id="cf-title" className="text-lg font-bold">{title}</h2>
          {body && <p className="mt-1.5 text-sm text-charcoal/70">{body}</p>}
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={btn("ghost", "md")} onClick={() => ref.current?.close()}>تراجع</button>
            <button type="button" className={btn(danger ? "danger" : "primary", "md")} onClick={() => { ref.current?.close(); btnRef.current?.form?.requestSubmit(); }}>{confirmText}</button>
          </div>
        </div>
      </dialog>
    </>
  );
}

export type ActionState = { ok?: boolean; error?: string; fields?: Record<string, string>; message?: string; devCode?: string } | null;

export function FormStatus({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) return <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{state.error}</div>;
  if (state.message) return <div role="status" className="flex items-start gap-2 rounded-xl border border-brand/30 bg-brand-50 px-4 py-3 text-sm text-emerald-deep"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{state.message}</div>;
  return null;
}

/** Shows one-shot flash messages set by server actions (cookie okaz_flash). */
export function Flash() {
  const [msg, setMsg] = useState<{ t: string; k: string } | null>(null);
  useEffect(() => {
    const read = () => {
      const m = document.cookie.match(/(?:^|; )okaz_flash=([^;]+)/);
      if (m) {
        try { setMsg(JSON.parse(decodeURIComponent(m[1]))); } catch { /* ignore */ }
        document.cookie = "okaz_flash=; Max-Age=0; path=/";
      }
    };
    read();
    const id = setInterval(read, 700);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), 5000); return () => clearTimeout(t); } }, [msg]);
  if (!msg) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 top-4 z-[60] mx-auto flex w-[min(92vw,480px)] items-center gap-3 rounded-2xl border bg-white px-4 py-3 shadow-lift animate-[fadeIn_.2s_ease-out]"
      style={{ borderColor: msg.k === "error" ? "#fecaca" : "#cfe8dc" }}>
      {msg.k === "error" ? <AlertTriangle className="h-5 w-5 text-red-600" /> : <CheckCircle2 className="h-5 w-5 text-brand" />}
      <p className="flex-1 text-sm font-semibold">{msg.t}</p>
      <button aria-label="إغلاق" onClick={() => setMsg(null)} className="text-charcoal/50 hover:text-charcoal"><X className="h-4 w-4" /></button>
    </div>
  );
}
