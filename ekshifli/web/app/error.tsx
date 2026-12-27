"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div className="narrow page"><div className="empty"><h1>تعذر فتح الصفحة</h1><p>قد تكون الخدمة متوقفة مؤقتاً.</p><button className="btn" onClick={reset}>أعد المحاولة</button></div></div>;
}
