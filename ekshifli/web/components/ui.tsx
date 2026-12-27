"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { api, type ApiError } from "@/lib/api";
import { useApp } from "./app";
import { Icon } from "./icons";

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export const Badge = ({ kind = "", children }: { kind?: string; children: React.ReactNode }) => <span className={`badge ${kind}`}>{children}</span>;
export const Demo = ({ on }: { on?: boolean }) => (on ? <Badge kind="demo">بيانات تجريبية</Badge> : null);

export function Loading({ text = "جارٍ التحميل" }: { text?: string }) {
  return <p className="loading" role="status">{text}</p>;
}

export function ErrorBox({ error, retry }: { error: ApiError | Error; retry?: () => void }) {
  return (
    <div className="note bad" role="alert">
      <p>{error.message}</p>
      {retry && <button className="btn small ghost" onClick={retry}>أعد المحاولة</button>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children}</div>;
}

export function Modal({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      {open && (
        <div className="modal">
          <div className="modal-head">
            <h2 id={id}>{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="إغلاق"><Icon name="close" /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** تبويبات محفوظة في الرابط حتى تعمل الإشعارات والرجوع. */
export function useTab(tabs: string[]) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const t = params.get("tab");
  return [t && tabs.includes(t) ? t : tabs[0], (x: string) => router.replace(`${path}?tab=${x}`, { scroll: false })] as const;
}

export function Tabs({ items, value, onChange }: { items: [string, string, number?][]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="tabs" role="group">
      {items.map(([k, label, n]) => (
        <button key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{label}{!!n && <span className="count">{n}</span>}</button>
      ))}
    </div>
  );
}

export function Stars({ rating }: { rating?: { avg: number; count: number } | null }) {
  if (!rating) return <span className="muted">بلا تقييمات بعد</span>;
  return <span className="stars"><Icon name="star" /> <b>{rating.avg}</b> من {rating.count} {rating.count === 1 ? "تقييم" : "تقييمات"}</span>;
}

/** زر ينفذ عملية ويعرض حالتها ويمنع الضغط المكرر. */
export function Action({ run, children, className = "btn small", done, confirm: ask, disabled }: { run: () => Promise<unknown>; children: React.ReactNode; className?: string; done?: string; confirm?: string; disabled?: boolean }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className={className} disabled={busy || disabled} onClick={async () => {
      if (ask && !window.confirm(ask)) return;
      setBusy(true);
      try {
        await run();
        if (done) toast(done);
      } catch (e) {
        toast((e as Error).message, true);
      } finally {
        setBusy(false);
      }
    }}>{children}</button>
  );
}

export function Form({ onSubmit, submit, children, className = "stack" }: { onSubmit: (f: Record<string, string>) => Promise<unknown>; submit: string; children: React.ReactNode; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form className={className} onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      setError("");
      try {
        await onSubmit(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
    }}>
      {children}
      {error && <p className="note bad" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "لحظة…" : submit}</button>
    </form>
  );
}

const KINDS: Record<string, string> = {
  misleading_price: "السعر مضلل", unavailable: "القطعة غير متوفرة فعلاً", wrong_part: "القطعة لا تناسب أو تختلف عن الوصف",
  wrong_diagnosis: "التشخيص خاطئ", safety: "مشكلة سلامة", behavior: "سوء تعامل", other: "سبب آخر",
};

export function ReportButton({ type, id, kinds }: { type: string; id: string | number; kinds: string[] }) {
  const [open, setOpen] = useState(false);
  const { toast } = useApp();
  return (
    <>
      <button type="button" className="link" onClick={() => setOpen(true)}>إبلاغ عن مشكلة</button>
      <Modal title="إبلاغ الإدارة" open={open} onClose={() => setOpen(false)}>
        <Form submit="إرسال البلاغ" onSubmit={async (f) => {
          await api("/reports", { json: { ...f, target_type: type, target_id: String(id) } });
          setOpen(false);
          toast("وصل بلاغك إلى الإدارة");
        }}>
          <Field label="نوع المشكلة"><select name="kind">{kinds.map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}</select></Field>
          <Field label="ماذا حدث؟"><textarea name="text" required minLength={5} rows={4} /></Field>
        </Form>
      </Modal>
    </>
  );
}
export const REPORT_KINDS = KINDS;

export function LoginPrompt({ text }: { text: string }) {
  const path = usePathname();
  return <p className="note">{text} <Link href={`/login?next=${encodeURIComponent(path)}`}>سجّل الدخول</Link></p>;
}
