# اكشفلي على cPanel

يحتاج Python 3.10 أو أحدث، وNode.js 20.9 أو أحدث، وPostgreSQL 10 أو أحدث. ابنِ الحزمتين بالأمر `bash cpanel/build.sh`، فتظهران في `cpanel/dist`.

1. **Domains:** أنشئ نطاقاً فرعياً للمنصة، وتأكد من شهادته في SSL/TLS Status.
2. **PostgreSQL Databases:** أنشئ قاعدة ومستخدماً، وأضف المستخدم إلى القاعدة.
3. **File Manager:** ارفع الحزمتين إلى المجلد الرئيسي للحساب (وليس `public_html`) وفك ضغطهما.
4. عدّل `ekshifli-api/settings.env`: بيانات القاعدة وحساب الإدارة.
5. **Setup Python App:** Application root `ekshifli-api`، وURL النطاق مع `api`، وStartup file `passenger_wsgi.py`، وEntry point `application`. أضف `requirements.txt` ثم Run Pip Install، ثم نفّذ السكربت `install.py`، ثم Restart.
6. **Setup Node.js App:** Mode ‏Production، وApplication root `ekshifli-web`، وURL النطاق نفسه بلا مسار، وStartup file `app.js`، ومتغير `API_URL` بقيمة `https://النطاق`. لا تشغّل NPM Install.
7. مسار `/api` يرث إعدادات Node من `public_html/.htaccess`، فيفشل بالخطأ `Cannot find module '.../ekshifli-api/app.js'`. أضف في آخر `public_html/api/.htaccess`، بعد كتلة CLOUDLINUX:
   ```
   PassengerAppType wsgi
   PassengerStartupFile passenger_wsgi.py
   ```
8. امسح `ADMIN_PASSWORD` من `settings.env`.

نسيت كلمة مرور الإدارة: اكتب `ADMIN_PHONE` وكلمة جديدة في `ADMIN_PASSWORD` داخل `settings.env`، ثم نفّذ `reset_admin.py` من صفحة التطبيق.

للتحديث: ارفع الحزمتين الجديدتين مع الاحتفاظ بملف `settings.env` ومجلد `data`، ثم نفّذ `install.py` وأعد تشغيل التطبيقين.

حدود هذا الوضع: حدود الطلبات تُحسب لكل عملية على حدة، والمهام الدورية (حذف الوسائط والتذكيرات) تعمل ما دام الخادم مستيقظاً، فقد تتأخر إذا لم يزر الموقع أحد.
