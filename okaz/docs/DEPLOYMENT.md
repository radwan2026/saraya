# النشر على بيئة الإنتاج

## الخيار 1: VPS أو Docker (موصى به لليبيا للتحكم الكامل)

1. **قاعدة البيانات:** PostgreSQL 14 أو أحدث (مُدار أو على الخادم) مع نسخ احتياطي يومي وPITR.
   - شغّل الأمر التالي مرة واحدة بمستخدم superuser:
     ```bash
     DATABASE_SUPERUSER_URL=… DB_APP_PASSWORD=… DB_OWNER_PASSWORD=… npm run db:setup
     ```
   - إن كان المزود لا يتيح superuser، أنشئ الأدوار يدوياً:
     ```sql
     create role okaz_owner login password '…';
     create role okaz_app login password '…' nobypassrls;
     create database okaz owner okaz_owner;
     ```
2. **متغيرات البيئة:** انسخ `.env.example` واضبط القيم التالية:
   - `NODE_ENV=production`
   - `APP_URL=https://okaz.ly`
   - `SESSION_SECRET=$(openssl rand -hex 32)`
   - `DATABASE_URL`: دور `okaz_app`
   - `DATABASE_ADMIN_URL`: دور `okaz_owner`، للترحيل فقط
   - `ALLOW_DEMO_SEED=false`
   - `OTP_PROVIDER=http` مع بيانات مزود SMS
   - `STORAGE_DRIVER=s3` مع بيانات الـbucket و`CDN_BASE_URL`
3. **البناء والتشغيل:**
   ```bash
   npm ci
   npm run db:migrate
   npm run db:seed          # يضيف البيانات المرجعية فقط عند ALLOW_DEMO_SEED=false
   npm run build
   npm start                # المنفذ 3000 — ضعه خلف Nginx/Caddy مع HTTPS
   ```
4. **Reverse proxy:**
   - مرّر `X-Forwarded-For`.
   - عطّل الـbuffering لمسار `/api/v1/stream`، لأنه SSE: `proxy_buffering off;` و`proxy_read_timeout 1h;`.
5. **أول مدير عام:** سجّل حساباً عادياً من الموقع، ثم امنحه الدور مرة واحدة:
   ```sql
   insert into user_roles(user_id, role_id)
   select u.id, r.id from users u, roles r where u.phone = '+2189XXXXXXXX' and r.code = 'super_admin';
   ```
   بعدها يدير المشرفين من `/admin/staff`.
6. **المهام الدورية:**
   - انتهاء العروض والدوائر والإعلانات يتم تلقائياً عند الوصول إليها.
   - يُستحسن أيضاً استدعاء `/api/v1/health` للمراقبة.

## الخيار 2: Vercel + Supabase

**Supabase**
- استخدم PostgreSQL من Supabase.
- أنشئ الدورين `okaz_owner` و`okaz_app` من SQL Editor كما في الخطوة 1.
- استخدم **Session pooler** أو اتصالاً مباشراً، لأن `set_config(..., true)` يتطلب معاملات.

**التخزين**
- `STORAGE_DRIVER=s3`.
- `S3_ENDPOINT=https://<project>.supabase.co/storage/v1/s3` مع مفاتيح S3 من Supabase.
- bucket عام للقراءة.

**Vercel**
- اضبط متغيرات البيئة.
- أمر البناء: `npm run db:migrate && npm run build`.

**ملاحظة عن الوقت الحقيقي على Vercel**
- SSE يعمل، لكن الدوال قصيرة العمر.
- العميل يعيد الاتصال تلقائياً، وهناك polling احتياطي كل 15 ثانية.
- للحمل العالي استخدم VPS أو Supabase Realtime.

## قائمة التحقق قبل الإطلاق

- [ ] `npm test` ناجح على قاعدة staging.
- [ ] `npm run test:e2e` على رابط staging: `BASE_URL=https://staging…`.
- [ ] اختبار إرسال OTP حقيقي إلى رقم ليبي.
- [ ] رفع صورة وظهورها عبر الـCDN.
- [ ] لا توجد بيانات `is_demo=true` في قاعدة الإنتاج:
  ```sql
  select count(*) from users where is_demo;
  ```
- [ ] مراجعة قانونية لشروط الاستخدام وسياسة الخصوصية (المسودات في `/terms` و`/privacy`).
- [ ] HTTPS وHSTS، والنسخ الاحتياطي، والمراقبة (Sentry أو سجلات الخادم).
- [ ] تغيير كلمات مرور الحسابات الإدارية.
