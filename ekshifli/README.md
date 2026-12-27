# اكشفلي

منصة ليبية تساعد صاحب السيارة على فهم العطل، ثم توصله إلى القطع والورش في مدينته.

- `api/`: الخادم (FastAPI وPostgreSQL). توثيق الواجهة البرمجية على `/api/docs`.
- `web/`: الواجهة (Next.js)، وتُثبت على الهاتف كتطبيق (PWA).

## التشغيل على خادم

تحتاج خادماً عليه Docker، ونطاقاً يشير إليه. شهادة HTTPS تصدر تلقائياً.

```bash
cp .env.example .env
```

عدّل `DOMAIN` و`DB_PASSWORD` في `.env`، ثم:

```bash
docker compose up -d --build
```

أنشئ حساب الإدارة (يطلب كلمة المرور):

```bash
docker compose exec api python -m app.cli create-admin --name "اسمك" --phone 0912345678
```

بيانات افتراضية للعرض على الشركاء، وكلها موسومة «بيانات تجريبية». احذفها قبل الإطلاق:

```bash
docker compose exec api python -m app.cli seed-demo
```

```bash
docker compose exec api python -m app.cli remove-demo
```

نسخة احتياطية لقاعدة البيانات (الصور والتسجيلات في وحدة التخزين `media`):

```bash
docker compose exec -T db pg_dump -U ekshifli -Fc ekshifli > ekshifli.dump
```

## التشغيل على cPanel

لاستضافة فيها Setup Python App وSetup Node.js App وPostgreSQL. الخطوات في [`cpanel/README.md`](cpanel/README.md).

## التطوير

يحتاج Python 3.13 وNode 22 وPostgreSQL 16 عليه مستخدم وقاعدة باسم `ekshifli` (كلمة المرور نفسها)، وقاعدة `ekshifli_test` للاختبارات.

```bash
cd api && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt && .venv/bin/alembic upgrade head && .venv/bin/python -m app.cli seed
```

```bash
cd api && COOKIE_SECURE=false .venv/bin/uvicorn app.main:app --reload
```

```bash
cd web && npm install && npm run dev
```

الاختبارات:

```bash
cd api && .venv/bin/pytest -q -n 4
```

## كيف يعمل الكشف

النتائج تأتي من قاعدة معرفة ثابتة في `api/app/diagnosis/knowledge.py`: أعراض ولمبات ورموز OBD وأسئلة وأسباب. لا يخترع النموذج أسباباً.

- **بدون مفتاح ذكاء اصطناعي** يعمل الكشف كاملاً عدا التعرف على الصور وقراءة ملصقات القطع. يختار المستخدم اللمبات بنفسه.
- **مع `ANTHROPIC_API_KEY`** يحوّل النموذج الوصف الحر والصور إلى أعراض ورموز معروفة في القاعدة. تحتفظ Anthropic بالطلبات 30 يوماً مع النموذج الافتراضي، وهذا مذكور في صفحة الخصوصية. يمكن تغيير النموذج بالمتغير `AI_MODEL`.
- **الصوت** تجريبي: يفحص جودة التسجيل ونطاق الترددات، ولا يحدد العطل من الصوت.
- إشارة الخطر توقف اقتراح القطع والطلب من التقرير.

## قبل الإطلاق

1. يراجع مستشار فني قاعدة المعرفة، ثم تُحوّل `KB_REVIEWED` إلى `True`. إلى ذلك الحين يظهر للمستخدم أنها مسودة.
2. تُدخل بيانات القطع والتوافق من مصدر مرخص عبر لوحة الإدارة. القائمة الأساسية عامة بلا أرقام ولا توافق.
3. تُراجع صفحتا الخصوصية والشروط قانونياً.

## حدود معروفة

- لا يوجد تحقق من رقم الهاتف برسالة SMS. استعادة كلمة المرور تتم عبر الإدارة.
- الإشعارات داخل المنصة فقط.
- حدود الطلبات محفوظة في الذاكرة، لذلك يعمل الخادم بعملية واحدة. للتوسع انقلها إلى مخزن مشترك.
- غير مبني، لأنه مرحلة لاحقة في وثيقة المشروع: الدفع الإلكتروني، التوصيل والمساعدة على الطريق، حسابات الأساطيل، التقرير المتقدم المدفوع، والربط مع TecDoc.

## ربط نظام مخزون

بعد سماح الإدارة يصدر التاجر مفتاحاً من لوحته:

```bash
curl -X POST https://DOMAIN/api/integrations/inventory -H "X-API-Key: KEY" -H "Content-Type: application/json" -d '{"items":[{"sku":"A1","number":"OEM","name":"فلتر زيت","price":20,"quantity":5,"condition":"alternative"}]}'
```
