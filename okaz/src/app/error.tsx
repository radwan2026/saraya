"use client";
import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto grid max-w-md place-items-center px-4 py-24 text-center">
      <AlertTriangle className="h-14 w-14 text-gold" />
      <h1 className="mt-4 text-2xl font-bold text-emerald-deep">حدث خطأ غير متوقع</h1>
      <p className="mt-2 text-charcoal/65">تم تسجيل المشكلة. حاول مرة أخرى.</p>
      {error.digest && <p className="mt-1 font-mono text-xs text-charcoal/40" dir="ltr">ref: {error.digest}</p>}
      <button onClick={reset} className="mt-6 h-11 rounded-xl bg-brand px-5 font-semibold text-white">إعادة المحاولة</button>
    </div>
  );
}
