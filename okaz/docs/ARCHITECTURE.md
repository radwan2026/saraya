# البنية التقنية — عكاظ

## المكونات

| الطبقة | التقنية |
|---|---|
| الواجهة | Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS + Lucide. الواجهة عربية RTL، وخطها IBM Plex Sans Arabic محلي بلا CDN. |
| منطق الأعمال | `src/server/services/*`: دوال TypeScript نقية تستقبل `Q` (اتصال داخل معاملة) و`Actor` (المستخدم الحالي) |
| الإدخال | Server Actions (`src/app/actions`) لنماذج الويب، وREST (`src/app/api/v1`) لتطبيقات الجوال والتكاملات. **كلاهما يستدعي نفس الخدمات.** |
| البيانات | PostgreSQL مع RLS. الاتصال يتم عبر دور غير مالك (`okaz_app`)، فتُطبَّق السياسات دائماً. |
| الوقت الحقيقي | `pg_notify('okaz_events')` ← مستمع LISTEN واحد لكل عملية Node ← Server-Sent Events على `/api/v1/stream`. يتحدث عداد الرسائل والإشعارات فوراً. |
| الصور | sharp: يتحقق من الصيغة الفعلية، ويحذف EXIF والموقع، ويغيّر الحجم ويحوّل إلى WebP. التخزين محلي أو S3-compatible. |
| PWA | `manifest.webmanifest` و`sw.js`: الصفحات network-first، والأصول الثابتة cache-first، مع صفحة offline. **لا يُخزَّن أي محتوى خاص أو API.** |

### لماذا Next.js بدل Supabase المُدار؟

البنية تحقق ما طلبه البرومبت: PostgreSQL، وRLS، وتخزين متوافق مع S3. وهي في الوقت نفسه قابلة للنشر على Supabase أو أي PostgreSQL مُدار، دون ارتباط بمزود واحد. تفاصيل النشر على Supabase في [DEPLOYMENT.md](DEPLOYMENT.md).

## سياق كل طلب

`src/server/db.ts`
1. كل طلب = معاملة واحدة.
2. في بدايتها تُضبط هذه القيم:
   ```sql
   set_config('app.user_id', …, true)
   set_config('app.is_staff', …, true)
   set_config('app.is_system', …, true)
   ```
3. سياسات RLS تقرأ هذه القيم.
4. `q.elevated(fn)` يرفع السياق مؤقتاً إلى «system». يُستخدم فقط بعد أن تتحقق الخدمة من الصلاحية، في عمليات مثل:
   - إنشاء عملية لأطراف متعددين؛
   - حجز منتجات الطرف الآخر؛
   - إرسال إشعارات.
5. الاستعلامات داخل المعاملة تُنفَّذ بالتسلسل، لذا `Promise.all` آمن.

## قاعدة البيانات

### ملف المخطط `001_schema.sql`

**الجداول:**

| المجال | الجداول |
|---|---|
| الحسابات | users، user_profiles، user_credentials، sessions، otp_codes، user_blocks |
| الصلاحيات | roles، permissions، role_permissions، user_roles |
| المتاجر | business_profiles، business_members |
| التصنيف والمواقع | categories، subcategories، cities، districts |
| العروض | products، product_images، product_wanted_items |
| عروض التبادل | exchange_offers، exchange_offer_items |
| العمليات | exchange_transactions، transaction_parties، transaction_items، transaction_events |
| الدوائر | exchange_groups، exchange_group_members، exchange_group_proposals |
| المحادثات | conversations، conversation_members، messages |
| الثقة والإبلاغ | reviews، reports |
| المحفوظات والإشعارات | saved_products، saved_searches، notifications |
| الأموال والإعلانات | subscription_plans، subscriptions، payments، advertisements |
| الإدارة | platform_settings، audit_logs |

**ميزات أخرى في المخطط:**
- `deleted_at` للحذف المنطقي.
- triggers لتحديث `updated_at`.
- دالة `okaz_norm()` لتطبيع العربية: أ/إ/آ ← ا، ة ← ه، ى ← ي، وحذف التشكيل.
- فهرس GIN trigram للبحث.
- view باسم `user_trust` لإشارات الثقة.
- تسلسل لأرقام العمليات بصيغة `OKZ-26-000123`.

### ملفات RLS

- `002_rls.sql`: البيانات الخاصة: المحادثات، العروض، العمليات، المدفوعات، البلاغات، الإشعارات.
- `003_rls_public_tables.sql`: كل ما عدا ذلك، أي القراءة العامة والكتابة للمالك أو المشرف فقط.

## محرك المطابقة

`src/server/services/matching.ts` يتكون من دوال نقية مختبرة. كل نتيجة تحمل أسباباً عربية مفهومة، مثل «يطابق التصنيف المطلوب» أو «في نفس المدينة».

**1. الحاجة أولاً (`needMatch`)**

لا يوجد تطابق إلا إذا كان العنصر يلبي ما يطلبه الطرف الآخر صراحة.

| الإشارة | النقاط |
|---|---|
| تطابق التصنيف المطلوب | +50 |
| تطابق التصنيف الفرعي | +15 إضافية |
| كلمة مفتاحية مطابقة | +12 لكل كلمة، بحد أقصى 36 |

- **تشابه السعر وحده لا يصنع تطابقاً أبداً.**
- لا يُطابَق المستخدم مع نفسه.

**2. التوافق (`compatibility`)**

يعدّل الترتيب فقط، ولا يصنع تطابقاً:
- نفس المدينة: +10
- تقارب القيمة: حتى +15
- الحالة جديد أو شبه جديد: +3

**3. التطابق المباشر (`directSuggestions`)**

- التطابق المتبادل يحصل على +25 ويأتي أولاً في الترتيب.
- معناه أن كل طرف يملك ما يريده الآخر.

**4. دائرة عكاظ (`findCircles`)**

- رسم بياني موجّه تكون فيه الحافة: «مالك X يريد Y».
- يُجرى بحث DFS عن دورات من 3 أو 4 مالكين مختلفين، كلهم وافقوا على التبادل متعدد الأطراف.
- تُحذف التكرارات الناتجة عن تدوير نفس الدورة.
- الفروع محدودة بـ15 لكل عقدة لضبط الأداء.

**طريقة التنفيذ في الدائرة:**
- الاقتراح يتحول إلى `exchange_group` بحالة `proposed`.
- لا يُنشأ `exchange_transaction` واحد يربط الجميع إلا عند موافقة **كل** الأعضاء.
- رفض أي عضو يلغي الدائرة.

المحرك مصمم لاستبدال دالة الترتيب بنموذج تعلم آلي لاحقاً دون تغيير الواجهات.

## سير العمل

حالات العروض والعمليات ودوال الانتقال موجودة في `workflow.ts`، كدوال نقية مختبرة.

**عرض التبادل:**

```
pending ─┬─ accept ──→ accepted (تُنشأ عملية + حجز المنتجات + إلغاء العروض المتعارضة)
         ├─ reject ──→ rejected
         ├─ counter ─→ countered (+ عرض جديد مرتبط parent_offer_id)
         ├─ withdraw → withdrawn (المرسل فقط)
         └─ (المدة)  → expired
```

**العملية:**

```
accepted → scheduled (كل الأطراف وافقت على الموعد)
         → inspection (طرف أكد التسليم)
         → completed (كل الأطراف أكدت) → التقييم متاح
أي حالة مفتوحة → cancelled | disputed → (قرار الإدارة) completed | cancelled
```

- كل انتقال يُسجَّل في `transaction_events`، وهو جدول append-only.
- الحالات Draft وPending وNegotiation وExpired موجودة في الـenum. العروض تغطي مرحلة التفاوض قبل إنشاء العملية، لذلك تبدأ العملية من `accepted`.

## الأموال

- **لا توجد محفظة ولا أرصدة.**
- القيمة التقديرية مرجع للتفاوض فقط.
- الفرق النقدي اتفاق مباشر بين الطرفين، ويُسجَّل للعلم فقط.
- رسوم المنصة (التمييز والمتاجر) تمر بهذه الخطوات:
  1. يُنشأ `payments` بالحالة `pending` ويكون `is_electronically_processed=false`.
  2. يؤكد موظف يملك صلاحية `payments.manage` استلام المبلغ يدوياً.
  3. عندها يُفعَّل الإعلان أو الاشتراك.
- **لا توجد أي بوابة دفع مفعّلة.**
