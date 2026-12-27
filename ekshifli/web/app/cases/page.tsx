"use client";
import Link from "next/link";
import { useApp } from "@/components/app";
import { Badge, Empty, ErrorBox, Loading, LoginPrompt } from "@/components/ui";
import { useApi } from "@/lib/api";
import { date } from "@/lib/format";

export default function Cases() {
  const { user, ready } = useApp();
  const { data, error, reload } = useApi<any[]>("/cases");
  return (
    <div className="narrow page stack">
      <div className="row apart"><h1>سجل الكشوفات</h1><Link className="btn small" href="/diagnose">كشف جديد</Link></div>
      {ready && !user && !!data?.length && <LoginPrompt text="هذه الكشوفات محفوظة على هذا الجهاز فقط. لحفظها في حسابك" />}
      {error ? <ErrorBox error={error} retry={reload} /> : !data ? <Loading /> : !data.length ? <Empty title="لا توجد كشوفات بعد"><Link className="btn" href="/diagnose">ابدأ أول كشف</Link></Empty> : (
        <ul className="list">{data.map((c) => (
          <li key={c.id}>
            <div className="row apart"><h3><Link href={`/cases/${c.id}`}>{c.summary || "كشف غير مكتمل"}</Link></h3>
              {c.status === "open" ? <Badge kind="warn">لم يكتمل</Badge> : c.status === "confirmed" ? <Badge kind="ok">نتيجة مؤكدة</Badge> : c.urgency === "stop" ? <Badge kind="bad">إشارة خطر</Badge> : null}</div>
            <p className="muted">{c.vehicle}. {date(c.created_at)}</p>
          </li>))}</ul>
      )}
    </div>
  );
}
