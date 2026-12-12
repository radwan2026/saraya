"use client";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { Send, ImagePlus, Check, CheckCheck, X } from "lucide-react";
import { sendMessageAction, markReadAction } from "@/app/actions/social";
import { ReportDialog } from "@/components/ReportDialog";
import { cx } from "@/components/ui";

type M = { id: string; sender_id: string; body: string | null; image_url: string | null; created_at: string; deleted: boolean };

export function Chat({ conversationId, me, initial, names, othersRead, blocked, readOnly, isGroup }: {
  conversationId: string; me: string; initial: M[]; names: Record<string, string>; othersRead: Record<string, string | null>; blocked: boolean; readOnly: boolean; isGroup: boolean;
}) {
  const [msgs, setMsgs] = useState(initial);
  const [read, setRead] = useState(othersRead);
  const [state, action, pending] = useActionState(sendMessageAction, null);
  const [preview, setPreview] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/v1/conversations/${conversationId}/messages`, { cache: "no-store" });
    if (!r.ok) return;
    const j = await r.json();
    setMsgs(j.data.messages);
    setRead(j.data.othersRead);
    if (j.data.messages.some((m: M) => m.sender_id !== me)) markReadAction(conversationId).catch(() => {});
  }, [conversationId, me]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.conversationId === conversationId) refresh(); };
    window.addEventListener("okaz:event", on);
    const poll = setInterval(refresh, 15000); // fallback if SSE is blocked by a proxy
    return () => { window.removeEventListener("okaz:event", on); clearInterval(poll); };
  }, [conversationId, refresh]);
  useEffect(() => { if (state?.ok) { formRef.current?.reset(); setPreview(null); refresh(); } }, [state, refresh]);

  const lastMine = [...msgs].reverse().find((m) => m.sender_id === me);
  const seen = lastMine && Object.values(read).some((r) => r && r >= lastMine.created_at);
  return (
    <>
      <div className="flex-1 space-y-2 overflow-y-auto bg-ivory px-3 py-4" aria-live="polite" aria-label="الرسائل">
        {msgs.length === 0 && <p className="mt-10 text-center text-sm text-charcoal/50">ابدأ المحادثة بالتحية والتعريف بما تريده 👋<br />لا تشارك معلومات مالية أو كلمات مرور.</p>}
        {msgs.map((m) => {
          const mine = m.sender_id === me;
          return (
            <div key={m.id} className={cx("group flex", mine ? "justify-start" : "justify-end")}>
              <div className={cx("max-w-[80%] rounded-2xl px-3.5 py-2 text-[0.95rem] shadow-sm", mine ? "rounded-ss-sm bg-brand text-white" : "rounded-se-sm bg-white text-charcoal")}>
                {isGroup && !mine && <p className="mb-0.5 text-xs font-bold text-gold-dark">{names[m.sender_id]}</p>}
                {m.deleted ? <p className="italic opacity-70">تم حذف هذه الرسالة</p> : <>
                  {m.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <a href={m.image_url} target="_blank" rel="noreferrer"><img src={m.image_url} alt="صورة مرسلة" className="mb-1 max-h-64 rounded-xl" /></a>}
                  {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                </>}
                <p className={cx("mt-0.5 flex items-center gap-1 text-[0.68rem]", mine ? "text-white/70" : "text-charcoal/45")}>
                  {new Date(m.created_at).toLocaleTimeString("ar-LY", { hour: "2-digit", minute: "2-digit" })}
                  {mine && m.id === lastMine?.id && (seen ? <CheckCheck className="h-3.5 w-3.5" aria-label="مقروءة" /> : <Check className="h-3.5 w-3.5" aria-label="مرسلة" />)}
                  {!mine && !m.deleted && !readOnly && <span className="opacity-0 transition group-hover:opacity-100"><ReportDialog targetType="message" targetId={m.id} compact label="" /></span>}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      {readOnly ? null : blocked ? (
        <p className="border-t border-mist bg-white p-4 text-center text-sm text-charcoal/60 md:rounded-b-2xl">لا يمكن إرسال رسائل في هذه المحادثة بسبب الحظر.</p>
      ) : (
        <form ref={formRef} action={action} className="border-t border-mist bg-white p-3 md:rounded-b-2xl">
          <input type="hidden" name="conversationId" value={conversationId} />
          {state?.error && <p role="alert" className="mb-2 text-sm text-red-600">{state.error}</p>}
          {preview && <div className="relative mb-2 inline-block">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={preview} alt="معاينة" className="h-20 rounded-lg" />
            <button type="button" onClick={() => { setPreview(null); const i = formRef.current?.elements.namedItem("image") as HTMLInputElement; if (i) i.value = ""; }} className="absolute -end-2 -top-2 rounded-full bg-white p-0.5 shadow" aria-label="إزالة الصورة"><X className="h-4 w-4" /></button></div>}
          <div className="flex items-end gap-2">
            <label className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl text-charcoal/60 hover:bg-mist" aria-label="إرفاق صورة">
              <ImagePlus className="h-5 w-5" />
              <input type="file" name="image" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : null); }} />
            </label>
            <textarea name="body" rows={1} maxLength={2000} placeholder="اكتب رسالتك…" aria-label="نص الرسالة"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); formRef.current?.requestSubmit(); } }}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-charcoal/15 px-3.5 py-2.5 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
            <button disabled={pending} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand text-white hover:bg-emerald-deep disabled:opacity-50" aria-label="إرسال"><Send className="h-5 w-5 -scale-x-100" /></button>
          </div>
        </form>
      )}
    </>
  );
}
