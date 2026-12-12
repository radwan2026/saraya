# REST API — `/api/v1`

## الأساسيات

**الاستجابة**

- النجاح: `{ "data": … }`
- الخطأ:
  ```json
  { "error": { "code": "VALIDATION|UNAUTHORIZED|FORBIDDEN|NOT_FOUND|CONFLICT|RATE_LIMITED|INTERNAL", "message": "…", "fields": { … } } }
  ```

**المصادقة**

- `Authorization: Bearer <token>`: تحصل على الـtoken من `/auth/login` أو `/auth/register`.
- أو cookie الجلسة `okaz_session` من المتصفح. الطلبات المعدِّلة بالـcookie يجب أن تكون من نفس المصدر (حماية CSRF).

**الحدود والقيود**

- حد الطلبات: 300 في الدقيقة للمستخدم، و120 للزائر. توجد حدود أدق للدخول وOTP والرسائل والعروض والبلاغات.
- **كل الصلاحيات تُفرض في الخادم وفي قاعدة البيانات (RLS)**، لا في الواجهة فقط.

## المصادقة

| Method | Path | Body | ملاحظات |
|---|---|---|---|
| POST | `/auth/register` | `{ phone, password, displayName, accountType: "individual"\|"merchant"\|"business", cityId? }` | يرجع `{ userId, token, expiresIn, devCode? }` ويرسل OTP. `devCode` يظهر فقط مع مزود console في التطوير. |
| POST | `/auth/login` | `{ phone, password }` | يرجع `{ token, expiresIn }` (30 يوماً) |
| POST | `/auth/logout` | — | يلغي الجلسة الحالية |
| GET | `/auth/me` | — | بيانات الحساب والأدوار والصلاحيات والعدادات |
| POST | `/auth/otp` | `{ phone, purpose: "verify_phone"\|"reset_password" }` | رمز واحد في الدقيقة، و5 رموز في الساعة |
| POST | `/auth/verify-phone` | `{ code }` | |

الهاتف يُقبل بصيغ مثل `0912345678` و`+218912345678` و`00218…`. يُطبَّع إلى E.164، ويُقبل فقط ‎091–096.

## السوق

| Method | Path | ملاحظات |
|---|---|---|
| GET | `/products` | المعاملات: `q, category (slug), sub, city (slug), district, minValue, maxValue, condition, kind, exchange (direct\|cash\|multi), seller (individual\|merchant\|business), featured, sort (newest\|featured\|value_asc\|value_desc), page, owner, business` |
| POST | `/products` | `{ step1, step2?, step3?, step4?, publish? }` (الحقول مفصلة أدناه) |
| GET | `/products/:id` | `{ product, matches }` |
| GET | `/taxonomy` | التصنيفات والمدن والمناطق |

**حقول `POST /products`**

- **step1:** `{ kind: product|service|skill|equipment|stock, title, categoryId, subcategoryId?, businessId? }`
- **step2:** `{ description, condition, quantity }`
- **step3:** `{ estimatedValue, cityId, districtId?, negotiable }`
- **step4:** `{ wantedDescription, wantedCategoryIds[], wantedKeywords, acceptsDirect, acceptsCashDifference, acceptsMultiParty }`

**ملاحظة:** رفع الصور متاح حالياً من واجهة الويب فقط، ويحتاج النشر صورة واحدة على الأقل. لذلك أنشئ العرض عبر API كمسودة ثم أكمله من الويب، أو أضف endpoint رفع مخصصاً (مدرج في [FEATURES.md](FEATURES.md)).

## عروض التبادل

| Method | Path | Body |
|---|---|---|
| GET | `/offers?box=received\|sent\|negotiating\|all` | |
| POST | `/offers` | `{ requestedProductIds[], offeredProductIds[], cashDifference, cashDirection: none\|offerer_pays\|receiver_pays, message?, terms? }` |
| GET | `/offers/:id` | `{ offer, chain }` (سلسلة العروض المضادة) |
| POST | `/offers/:id` | `{ action: "accept"\|"reject"\|"withdraw", reason? }` أو `{ action: "counter", …offer fields }` |

## العمليات

| Method | Path | Body |
|---|---|---|
| GET | `/transactions?filter=active\|completed\|all` | |
| GET | `/transactions/:id` | للأطراف فقط، أو لمن يملك `transactions.manage` |
| POST | `/transactions/:id` | `{ action: "schedule", meetingAt, meetingPlace, meetingCityId? }`، أو `{ action: "agree" }`، أو `{ action: "confirm" }`، أو `{ action: "cancel"\|"dispute", reason }` |

## الدوائر والرسائل والإشعارات

| Method | Path | Body / ملاحظات |
|---|---|---|
| GET | `/circles` | `{ groups, proposals, suggestions }` |
| GET / POST | `/circles/:id` | `{ accept: boolean }` |
| GET | `/conversations` | |
| GET | `/conversations/:id/messages?after=ISO` | للأعضاء فقط |
| POST | `/conversations/:id/messages` | `{ body }` |
| GET / POST | `/notifications` | `{ id? }` لتعليم إشعار كمقروء، أو الكل إن لم يُحدد |
| GET | `/me/counts` | `{ notifications, messages, offers }` |
| GET | `/stream` | Server-Sent Events للتحديثات الفورية |
| POST | `/reports` | `{ targetType: product\|user\|message\|conversation\|business\|review, targetId, reason, details? }` |
| GET | `/health` | فحص الخادم وقاعدة البيانات |

## مثال

```bash
TOKEN=$(curl -s localhost:3000/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"phone":"0922222222","password":"Okaz@2026"}' | jq -r .data.token)
curl -s localhost:3000/api/v1/offers?box=received -H "authorization: Bearer $TOKEN"
```
