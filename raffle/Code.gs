/**
 * نظام تسجيل المشتركين بالسحب العشوائي على الجوائز
 * ------------------------------------------------
 * يعمل كـ Google Apps Script مربوط بجدول Google Sheets
 * (يمكن تنزيل الجدول كملف Excel في أي وقت: ملف ← تنزيل ← Microsoft Excel).
 *
 * الصفحات:
 *   رابط التطبيق           ← فورم التسجيل (هذا الرابط يوضع في الـ QR)
 *   رابط التطبيق?page=draw ← صفحة السحب العشوائي (محمية بكلمة سر)
 */

// ===================== الإعدادات =====================
var CONFIG = {
  EVENT_TITLE: 'سحب الجوائز',            // عنوان يظهر أعلى الفورم وصفحة السحب
  ADMIN_PASSWORD: 'غيّر-كلمة-السر-هذه',  // كلمة سر صفحة السحب — غيّرها قبل النشر!
  PARTICIPANTS_SHEET: 'المشتركون',
  WINNERS_SHEET: 'الفائزون',
  BLOCK_DUPLICATE_NAME: true,  // منع تكرار نفس الاسم الثلاثي (إضافة إلى منع تكرار رقم الهاتف)
  PHONE_MATCH_DIGITS: 9,       // مقارنة آخر 9 أرقام من الهاتف (حتى يُعتبر 0791234567 و +962791234567 نفس الرقم)
  REGISTRATION_OPEN: true      // اجعلها false لإغلاق التسجيل
};
// =====================================================

function doGet(e) {
  var page = (e && e.parameter && e.parameter.page) || 'form';
  var file = page === 'draw' ? 'Draw' : 'Form';
  var t = HtmlService.createTemplateFromFile(file);
  t.eventTitle = CONFIG.EVENT_TITLE;
  return t.evaluate()
    .setTitle(CONFIG.EVENT_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ---------- أدوات تطبيع النص ----------

/** يحوّل الأرقام العربية/الفارسية إلى إنجليزية ويحذف كل ما ليس رقماً. */
function normalizePhone(phone) {
  var s = String(phone || '')
    .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
    .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  return s.replace(/\D/g, '');
}

/** مفتاح مقارنة الهاتف: آخر N أرقام. */
function phoneKey(phone) {
  var digits = normalizePhone(phone);
  return digits.slice(-CONFIG.PHONE_MATCH_DIGITS);
}

/** ينظّف الاسم للعرض: يحذف المسافات الزائدة. */
function cleanName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

/** مفتاح مقارنة الاسم: يوحّد الهمزات والتاء المربوطة والألف المقصورة ويحذف التشكيل. */
function nameKey(name) {
  return cleanName(name)
    .replace(/[ً-ْـ]/g, '') // تشكيل + تطويل
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/(^|\s)عبد\s+/g, '$1عبد')     // "عبد الله" = "عبدالله"
    .toLowerCase();
}

// ---------- الجداول ----------

function getSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#1f4e79').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.setRightToLeft(true);
  }
  return sh;
}

function participantsSheet_() {
  var sh = getSheet_(CONFIG.PARTICIPANTS_SHEET, ['#', 'الاسم الثلاثي', 'رقم الهاتف', 'وقت التسجيل', 'الجائزة']);
  sh.getRange('C:C').setNumberFormat('@'); // حتى لا يحذف الشيت الصفر من بداية الرقم
  return sh;
}

function winnersSheet_() {
  return getSheet_(CONFIG.WINNERS_SHEET, ['#', 'الاسم الثلاثي', 'رقم الهاتف', 'الجائزة', 'وقت السحب']);
}

/** يقرأ كل المشتركين كمصفوفة كائنات. */
function readParticipants_() {
  var sh = participantsSheet_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, 5).getValues();
  return values.map(function (r, i) {
    return { row: i + 2, id: r[0], name: String(r[1]), phone: String(r[2]), time: r[3], prize: String(r[4] || '') };
  });
}

// ---------- التسجيل (يُستدعى من الفورم) ----------

function register(name, phone) {
  if (!CONFIG.REGISTRATION_OPEN) {
    return { ok: false, message: 'التسجيل مغلق حالياً.' };
  }

  var display = cleanName(name);
  var words = display.split(' ').filter(Boolean);
  if (words.length < 3) {
    return { ok: false, message: 'الرجاء كتابة الاسم الثلاثي كاملاً (الاسم واسم الأب واسم العائلة).' };
  }
  if (!/^[؀-ۿa-zA-Z\s'-]+$/.test(display)) {
    return { ok: false, message: 'الاسم يجب أن يحتوي على حروف فقط.' };
  }

  var digits = normalizePhone(phone);
  if (digits.length < 9 || digits.length > 15) {
    return { ok: false, message: 'رقم الهاتف غير صحيح.' };
  }

  // قفل لمنع تسجيلين متزامنين لنفس الشخص
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var pKey = phoneKey(digits);
    var nKey = nameKey(display);
    var all = readParticipants_();
    for (var i = 0; i < all.length; i++) {
      if (phoneKey(all[i].phone) === pKey) {
        return { ok: false, duplicate: true, message: 'رقم الهاتف هذا مسجّل مسبقاً — لا يمكن التسجيل أكثر من مرة.' };
      }
      if (CONFIG.BLOCK_DUPLICATE_NAME && nameKey(all[i].name) === nKey) {
        return { ok: false, duplicate: true, message: 'هذا الاسم مسجّل مسبقاً — لا يمكن التسجيل أكثر من مرة.' };
      }
    }
    var id = all.length + 1;
    participantsSheet_().appendRow([id, display, digits, new Date(), '']);
    return { ok: true, id: id, message: 'تم تسجيلك بنجاح! رقم مشاركتك: ' + id + ' — بالتوفيق في السحب 🎉' };
  } finally {
    lock.releaseLock();
  }
}

// ---------- السحب (يُستدعى من صفحة السحب) ----------

function checkAdmin_(password) {
  if (String(password) !== String(CONFIG.ADMIN_PASSWORD)) {
    throw new Error('كلمة السر غير صحيحة.');
  }
}

/** معلومات للوحة السحب: عدد المشتركين، المؤهلين، الفائزين وأسماء المؤهلين للعرض المتحرك. */
function getDrawState(password) {
  checkAdmin_(password);
  var all = readParticipants_();
  var eligible = all.filter(function (p) { return !p.prize; });
  var winners = all.filter(function (p) { return p.prize; }).map(function (p) {
    return { id: p.id, name: p.name, phone: maskPhone_(p.phone), prize: p.prize };
  });
  return {
    total: all.length,
    eligibleCount: eligible.length,
    names: eligible.map(function (p) { return p.name; }),
    winners: winners
  };
}

/** يسحب فائزاً عشوائياً واحداً من غير الفائزين ويسجّله. */
function drawWinner(password, prize) {
  checkAdmin_(password);
  prize = cleanName(prize) || 'جائزة';
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var eligible = readParticipants_().filter(function (p) { return !p.prize; });
    if (!eligible.length) throw new Error('لا يوجد مشتركون مؤهلون للسحب.');
    var w = eligible[secureRandomInt_(eligible.length)];
    var now = new Date();
    participantsSheet_().getRange(w.row, 5).setValue(prize);
    var ws = winnersSheet_();
    ws.appendRow([ws.getLastRow(), w.name, w.phone, prize, now]);
    return { id: w.id, name: w.name, phone: maskPhone_(w.phone), prize: prize };
  } finally {
    lock.releaseLock();
  }
}

/** عدد عشوائي في [0, n) مبني على UUID عشوائي (أقوى من Math.random). */
function secureRandomInt_(n) {
  var hex = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  return parseInt(hex, 16) % n;
}

/** يُخفي منتصف رقم الهاتف عند العرض على الشاشة: 0791234567 ← 079****567 */
function maskPhone_(phone) {
  var s = String(phone);
  if (s.length <= 6) return s;
  return s.slice(0, 3) + '****' + s.slice(-3);
}
