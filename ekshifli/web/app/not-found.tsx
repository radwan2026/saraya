import Link from "next/link";
export default function NotFound() {
  return <div className="narrow page"><div className="empty"><h1>الصفحة غير موجودة</h1><p>قد يكون الرابط قديماً أو ناقصاً.</p><Link className="btn" href="/">ارجع للرئيسية</Link></div></div>;
}
