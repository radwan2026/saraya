import Link from "next/link";
import { Avatar, Stars } from "./ui";
import { timeAgo } from "@/lib/format";
type R = { id: string; rating: number; comment: string | null; created_at: Date; reviewer_name: string; reviewer_id: string; commitment_rating: number; accuracy_rating: number; communication_rating: number };
export function ReviewList({ items, prefix = "" }: { items: R[]; prefix?: string }) {
  return (
    <ul className="space-y-3">{items.map((r) => (
      <li key={r.id} className="rounded-2xl bg-white p-4 shadow-card">
        <div className="flex items-center gap-3"><Avatar name={r.reviewer_name} size={36} />
          <div className="flex-1"><Link href={`/users/${r.reviewer_id}`} className="font-semibold hover:text-brand">{prefix}{r.reviewer_name}</Link><p className="text-xs text-charcoal/50">{timeAgo(r.created_at)}</p></div><Stars value={r.rating} /></div>
        {r.comment && <p className="mt-2 text-charcoal/80">{r.comment}</p>}
        <p className="mt-2 text-xs text-charcoal/55">الالتزام {r.commitment_rating}/5 · مطابقة الوصف {r.accuracy_rating}/5 · التعامل {r.communication_rating}/5</p>
      </li>))}</ul>
  );
}
