"use client";
import Link from "next/link";
import { useState } from "react";
import { useRequireUser } from "@/components/app";
import { Empty, ErrorBox, Loading, Modal } from "@/components/ui";
import type { Vehicle } from "@/components/vehicle";
import { VehicleForm } from "@/components/vehicle-form";
import { useApi } from "@/lib/api";

export default function Garage() {
  const user = useRequireUser();
  const { data, error, reload } = useApi<Vehicle[]>(user ? "/vehicles" : null);
  const [adding, setAdding] = useState(false);
  return (
    <div className="narrow page stack">
      <div className="row apart"><h1>كراجي</h1><button className="btn small" onClick={() => setAdding(true)}>أضف سيارة</button></div>
      {error ? <ErrorBox error={error} retry={reload} /> : !data ? <Loading /> : !data.length ? <Empty title="كراجك فارغ"><p>أضف سيارتك مرة واحدة، ثم استخدمها في الكشف والبحث عن القطع وتذكيرات الصيانة.</p></Empty> : (
        <ul className="list">{data.map((v) => (
          <li key={v.id}><h3><Link href={`/garage/${v.id}`}>{v.nickname ?? v.label}</Link></h3><p className="muted">{v.nickname ? `${v.label}. ` : ""}{v.mileage ? `العداد ${v.mileage.toLocaleString("en-US")} كم` : ""}</p></li>))}</ul>
      )}
      <Modal title="إضافة سيارة" open={adding} onClose={() => setAdding(false)}><VehicleForm onSaved={() => { setAdding(false); reload(); }} /></Modal>
    </div>
  );
}
