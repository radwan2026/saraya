"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useApp, useRequireUser } from "@/components/app";
import { Badge, Empty, ErrorBox, Loading } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { ago } from "@/lib/format";

export default function Notifications() {
  const user = useRequireUser();
  const { refresh } = useApp();
  const { data, error, reload } = useApi<any[]>(user ? "/notifications" : null);
  useEffect(() => { if (data?.some((n) => !n.read)) api("/notifications/read", { method: "POST" }).then(refresh).catch(() => {}); }, [data, refresh]);
  return <div className="narrow page stack"><h1>الإشعارات</h1>
    {error ? <ErrorBox error={error} retry={reload} /> : !data ? <Loading /> : !data.length ? <Empty title="لا توجد إشعارات"><p>تصلك هنا ردود التجار والورش ومواعيد الصيانة.</p></Empty> : (
      <ul className="list">{data.map((n) => <li key={n.id}><div className="row apart">{n.link ? <Link href={n.link}>{n.text}</Link> : <span>{n.text}</span>}{!n.read && <Badge kind="info">جديد</Badge>}</div><span className="muted small-text">{ago(n.created_at)}</span></li>)}</ul>)}</div>;
}
