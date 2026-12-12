export const metadata = { title: "سياسة الخصوصية" };
export default function Privacy() {
  return (
    <>
      <h1 className="text-3xl font-bold text-emerald-deep">سياسة الخصوصية</h1>
      <p className="rounded-xl bg-gold/15 p-4 text-sm">مسودة للإطلاق التجريبي — تتطلب مراجعة قانونية.</p>
      <h2 className="text-xl font-bold">ما نجمعه</h2><ul className="list-disc ps-5"><li>رقم الهاتف والاسم والمدينة.</li><li>العروض والصور التي تنشرها (تُزال بيانات EXIF والموقع من الصور تلقائياً).</li><li>الرسائل بينك وبين المستخدمين الآخرين.</li><li>عنوان IP ونوع المتصفح لأغراض الأمان.</li></ul>
      <h2 className="text-xl font-bold">من يرى ماذا</h2><ul className="list-disc ps-5"><li>رقم هاتفك لا يظهر للمستخدمين الآخرين.</li><li>المحادثات خاصة بأطرافها. لا يطلع عليها فريق عكاظ إلا عند وجود بلاغ مفتوح عليها، ويُسجّل كل اطلاع في سجل تدقيق.</li><li>هذه القيود مفروضة على مستوى قاعدة البيانات وليس الواجهة فقط.</li></ul>
      <h2 className="text-xl font-bold">حقوقك</h2><p>يمكنك تعديل بياناتك، وحظر المستخدمين، وطلب حذف حسابك عبر <a className="text-brand underline" href="/support">الدعم</a>.</p>
    </>
  );
}
