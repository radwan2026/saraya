import { load } from "@/server/web";
import { adminCircles } from "@/server/services/admin";
import { PageHeader, StatusBadge, Badge } from "@/components/ui";
import { GROUP_STATUS, dateAr } from "@/lib/format";
import { requireStaffPerm, Table, Td } from "../_lib";

const MS: Record<string, string> = { pending: "gray", accepted: "green", rejected: "red" };
export default async function AdminCircles() {
  await requireStaffPerm("circles.view");
  const rows = await load((q) => adminCircles(q));
  return (
    <>
      <PageHeader title="دوائر عكاظ" subtitle="تبادلات متعددة الأطراف — تكتمل فقط بموافقة جميع الأعضاء" />
      <Table head={["الأعضاء وحالاتهم", "درجة التوافق", "الحالة", "تاريخ الإنشاء"]} empty={!rows.length}>
        {rows.map((g) => (
          <tr key={g.id}><Td><div className="flex flex-wrap gap-1">{g.members.map((m, i) => <Badge key={i} tone={MS[m.status] ?? "gray"}>{m.name}</Badge>)}</div></Td>
            <Td>{Math.round(Number(g.score))}</Td><Td><StatusBadge map={GROUP_STATUS} status={g.status} /></Td><Td>{dateAr(g.created_at)}</Td></tr>
        ))}
      </Table>
    </>
  );
}
