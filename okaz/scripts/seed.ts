/**
 * Seeds reference data (always) and DEMO data (only when ALLOW_DEMO_SEED=true).
 * Demo users/listings are flagged is_demo=true and shown with a "تجريبي" badge in the UI.
 */
import "dotenv/config";
import { Client } from "pg";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const DEMO_PASSWORD = "Okaz@2026";

export const PERMISSIONS: [string, string][] = [
  ["users.manage", "إدارة المستخدمين وإيقاف الحسابات"],
  ["businesses.verify", "إدارة التجار والشركات وتوثيقها"],
  ["products.moderate", "مراجعة المنتجات والخدمات والصور والمحتوى"],
  ["categories.manage", "إدارة التصنيفات"],
  ["cities.manage", "إدارة المدن والمناطق"],
  ["offers.view", "متابعة عروض التبادل"],
  ["transactions.manage", "متابعة العمليات وحل النزاعات"],
  ["circles.view", "متابعة دوائر عكاظ"],
  ["reports.manage", "إدارة البلاغات والمحادثات المُبلّغ عنها"],
  ["subscriptions.manage", "إدارة الباقات والاشتراكات"],
  ["ads.manage", "إدارة الإعلانات المميزة والبانرات"],
  ["payments.manage", "تأكيد مدفوعات خدمات المنصة"],
  ["analytics.view", "التقارير والتحليلات"],
  ["admins.manage", "إدارة المشرفين والصلاحيات"],
  ["audit.view", "الاطلاع على سجل التدقيق"],
  ["settings.manage", "إعدادات المنصة والسياسات والرسوم"],
];
const ROLES: { code: string; name: string; perms: string[] | "all" }[] = [
  { code: "super_admin", name: "المدير العام", perms: "all" },
  { code: "admin", name: "مشرف", perms: PERMISSIONS.map((p) => p[0]).filter((p) => !["admins.manage", "settings.manage", "audit.view"].includes(p)) },
  { code: "moderator", name: "مراجع محتوى", perms: ["products.moderate", "reports.manage", "offers.view"] },
];

const CITIES: [string, string, string, string[]][] = [
  ["tripoli", "طرابلس", "Tripoli", ["حي الأندلس", "قرقارش", "جنزور", "سوق الجمعة", "تاجوراء", "عين زارة", "الدهماني", "بن عاشور", "الظهرة", "فشلوم", "أبوسليم", "الهضبة", "النوفليين", "السراج", "صلاح الدين", "الفرناج"]],
  ["benghazi", "بنغازي", "Benghazi", ["الفويهات", "السلماني", "الكيش", "البركة", "الصابري", "سيدي حسين", "الحدائق", "قاريونس"]],
  ["misrata", "مصراتة", "Misrata", ["المركز", "الزروق", "قصر أحمد", "الغيران"]],
  ["zawiya", "الزاوية", "Zawiya", ["المركز", "الحرشة"]],
  ["zliten", "زليتن", "Zliten", ["المركز"]],
  ["khoms", "الخمس", "Khoms", ["المركز"]],
  ["gharyan", "غريان", "Gharyan", ["المركز"]],
  ["sabha", "سبها", "Sabha", ["المركز", "المنشية"]],
  ["sirte", "سرت", "Sirte", ["المركز"]],
  ["bayda", "البيضاء", "Bayda", ["المركز"]],
  ["tobruk", "طبرق", "Tobruk", ["المركز"]],
  ["derna", "درنة", "Derna", ["المركز"]],
  ["ajdabiya", "أجدابيا", "Ajdabiya", ["المركز"]],
  ["zuwara", "زوارة", "Zuwara", ["المركز"]],
];

const CATEGORIES: { slug: string; ar: string; en: string; icon: string; service?: boolean; subs: [string, string][]; color: string }[] = [
  { slug: "phones-electronics", ar: "هواتف وإلكترونيات", en: "Phones & Electronics", icon: "smartphone", color: "#08764F",
    subs: [["phones", "هواتف ذكية"], ["laptops", "حواسيب محمولة"], ["tablets", "أجهزة لوحية"], ["gaming", "ألعاب فيديو"], ["accessories", "إكسسوارات"], ["cameras", "كاميرات"]] },
  { slug: "furniture", ar: "أثاث", en: "Furniture", icon: "sofa", color: "#7A5A2E",
    subs: [["living", "صالونات وجلسات"], ["bedroom", "غرف نوم"], ["office-furniture", "أثاث مكتبي"], ["kitchen-furniture", "مطابخ"], ["decor", "ديكور"]] },
  { slug: "home-appliances", ar: "أجهزة منزلية", en: "Home Appliances", icon: "refrigerator", color: "#2F6F8F",
    subs: [["fridges", "ثلاجات"], ["washers", "غسالات"], ["ac", "مكيفات"], ["kitchen-appliances", "أجهزة مطبخ"], ["tv", "شاشات وتلفزيونات"]] },
  { slug: "cars-parts", ar: "سيارات وقطع غيار", en: "Cars & Parts", icon: "car", color: "#3B4A44",
    subs: [["cars", "سيارات"], ["parts", "قطع غيار"], ["tires", "إطارات وجنوط"], ["car-accessories", "إكسسوارات سيارات"]] },
  { slug: "equipment-tools", ar: "معدات وأدوات", en: "Equipment & Tools", icon: "wrench", color: "#8A6D1F",
    subs: [["power-tools", "عدد كهربائية"], ["construction", "معدات بناء"], ["generators", "مولدات"], ["farming", "معدات زراعية"]] },
  { slug: "design-services", ar: "خدمات التصميم", en: "Design Services", icon: "palette", service: true, color: "#9A3B5C",
    subs: [["logo", "تصميم شعارات"], ["social", "تصاميم سوشيال ميديا"], ["interior", "تصميم داخلي"], ["print", "مطبوعات"]] },
  { slug: "programming", ar: "خدمات البرمجة", en: "Programming", icon: "code", service: true, color: "#1F4E79",
    subs: [["web", "مواقع إلكترونية"], ["mobile", "تطبيقات هاتف"], ["systems", "أنظمة إدارة"]] },
  { slug: "maintenance", ar: "خدمات الصيانة", en: "Maintenance", icon: "hammer", service: true, color: "#6B4E16",
    subs: [["electrical", "كهرباء"], ["plumbing", "سباكة"], ["ac-repair", "صيانة مكيفات"], ["phone-repair", "صيانة هواتف"], ["car-repair", "ميكانيكا سيارات"]] },
  { slug: "training", ar: "خدمات التدريب", en: "Training", icon: "graduation-cap", service: true, color: "#4B3F8F",
    subs: [["languages", "لغات"], ["tutoring", "دروس تقوية"], ["skills", "مهارات مهنية"], ["sports", "تدريب رياضي"]] },
  { slug: "commercial", ar: "منتجات تجارية ومخزون", en: "Commercial Stock", icon: "package", color: "#0E5E5A",
    subs: [["wholesale", "بضائع بالجملة"], ["clothing", "ملابس"], ["food", "مواد غذائية"], ["building-materials", "مواد بناء"]] },
  { slug: "transport", ar: "نقل وتوصيل", en: "Transport", icon: "truck", service: true, color: "#5C5C1F",
    subs: [["moving", "نقل أثاث"], ["delivery", "توصيل"]] },
];

const PLANS = [
  { code: "featured_week", name: "إعلان مميز — أسبوع", kind: "featured", price: 10, days: 7, max: null, features: ["ظهور في قسم العروض المميزة", "أولوية في نتائج البحث", "شارة مميز"] },
  { code: "featured_month", name: "إعلان مميز — شهر", kind: "featured", price: 25, days: 30, max: null, features: ["ظهور في قسم العروض المميزة لمدة شهر", "أولوية في نتائج البحث", "شارة مميز"] },
  { code: "store_basic", name: "متجر أساسي", kind: "store", price: 50, days: 30, max: 60, features: ["صفحة متجر مستقلة", "حتى 60 عرضاً نشطاً", "إحصائيات المتجر"] },
  { code: "store_pro", name: "متجر احترافي", kind: "store", price: 100, days: 30, max: null, features: ["عروض نشطة غير محدودة", "أولوية في المتاجر المميزة", "فريق عمل وصلاحيات", "إحصائيات متقدمة"] },
  { code: "enterprise", name: "باقة الشركات", kind: "enterprise", price: 400, days: 30, max: null, features: ["تبادل B2B", "أعضاء فريق غير محدودين", "مدير حساب", "تقارير نشاط"] },
];

// ───────────────────────── demo data ─────────────────────────
type DemoUser = { key: string; phone: string; name: string; type: "individual" | "merchant" | "business"; city: string; roles?: string[]; bio?: string };
const USERS: DemoUser[] = [
  { key: "super", phone: "+218910000001", name: "المدير العام (تجريبي)", type: "individual", city: "tripoli", roles: ["super_admin"] },
  { key: "admin", phone: "+218910000002", name: "مشرف عكاظ (تجريبي)", type: "individual", city: "tripoli", roles: ["admin"] },
  { key: "ahmed", phone: "+218911111111", name: "أحمد الطرابلسي", type: "individual", city: "tripoli", bio: "أحب التبادل بدل البيع. مهتم بالأثاث والأجهزة." },
  { key: "sara", phone: "+218922222222", name: "سارة المصراتي", type: "individual", city: "tripoli", bio: "مصممة جرافيك مستقلة." },
  { key: "khaled", phone: "+218913333333", name: "خالد البنغازي", type: "individual", city: "tripoli" },
  { key: "merchant", phone: "+218914444444", name: "محمد — متجر النور", type: "merchant", city: "tripoli" },
  { key: "company", phone: "+218925555555", name: "شركة المدار للمعدات", type: "business", city: "misrata" },
  { key: "staff", phone: "+218916666666", name: "يوسف (موظف المدار)", type: "individual", city: "misrata" },
  { key: "huda", phone: "+218917777777", name: "هدى الزاوي", type: "individual", city: "benghazi" },
  { key: "omar", phone: "+218918888888", name: "عمر الفيتوري", type: "individual", city: "tripoli" },
];

type DemoProduct = {
  key: string; owner: string; kind: string; cat: string; sub?: string; title: string; desc: string; cond: string; value: number; city: string; district?: string;
  wants: { cat?: string; kw?: string }[]; wantedText: string; photos?: string[]; cash?: boolean; multi?: boolean; direct?: boolean; qty?: number; store?: boolean; featured?: number;
};
const PRODUCTS: DemoProduct[] = [
  // Circle seed: ahmed(phone → wants furniture), merchant(sofa → wants appliance), khaled(fridge → wants phone)
  { key: "p1", owner: "ahmed", kind: "product", cat: "phones-electronics", sub: "phones", title: "آيفون 13 برو 256 جيجا", desc: "هاتف آيفون 13 برو بحالة ممتازة، البطارية 88٪، مع الكرتونة والشاحن الأصلي. لا توجد خدوش.", cond: "like_new", value: 3200, city: "tripoli", district: "حي الأندلس", wants: [{ cat: "furniture", kw: "صالون كنب" }], wantedText: "أبحث عن صالون أو طقم كنب بحالة جيدة", cash: true , photos: ["iphone"] },
  { key: "p2", owner: "merchant", kind: "product", cat: "furniture", sub: "living", title: "طقم كنب تركي 7 مقاعد", desc: "طقم كنب تركي جديد قماش مقاوم للبقع، لون بيج، 7 مقاعد مع طاولة وسط.", cond: "new", value: 3500, city: "tripoli", district: "سوق الجمعة", wants: [{ cat: "home-appliances", kw: "ثلاجة غسالة" }], wantedText: "أقبل ثلاجة أو غسالة حديثة", store: true, featured: 10 , photos: ["sofa", "sofa-grey"] },
  { key: "p3", owner: "khaled", kind: "product", cat: "home-appliances", sub: "washers", title: "غسالة أوتوماتيك سامسونج 9 كيلو", desc: "غسالة تحميل أمامي إنفرتر، استعمال سنة واحدة، 14 برنامج غسيل وموفرة للماء والكهرباء.", cond: "good", value: 2900, city: "tripoli", district: "جنزور", wants: [{ cat: "phones-electronics", kw: "ايفون هاتف" }], wantedText: "أريد هاتف آيفون حديث" , photos: ["washer"] },
  // Direct mutual: sara (design service ↔ wants laptop) / omar (laptop ↔ wants logo design)
  { key: "p4", owner: "sara", kind: "skill", cat: "design-services", sub: "logo", title: "تصميم هوية بصرية كاملة لمشروعك", desc: "تصميم شعار + ألوان + بطاقات عمل + قوالب سوشيال ميديا. خبرة 6 سنوات، 3 تعديلات مجانية.", cond: "not_applicable", value: 1200, city: "tripoli", wants: [{ cat: "phones-electronics", kw: "لابتوب ماك" }], wantedText: "أبحث عن لابتوب للتصميم (ماك بوك أو ما يعادله)", cash: true },
  { key: "p5", owner: "omar", kind: "product", cat: "phones-electronics", sub: "laptops", title: "لابتوب ماك بوك إير M1", desc: "ماك بوك إير M1 رام 8 جيجا، تخزين 256، حالة ممتازة، دورات البطارية 210.", cond: "like_new", value: 2600, city: "tripoli", district: "الدهماني", wants: [{ cat: "design-services", kw: "تصميم شعار هوية" }, { cat: "programming" }], wantedText: "أحتاج تصميم هوية لمشروعي الجديد أو برمجة موقع", cash: true },
  { key: "p6", owner: "company", kind: "equipment", cat: "equipment-tools", sub: "generators", title: "مولد كهربائي 10 كيلو فولت ديزل", desc: "مولد ديزل صامت 10KVA، ساعات تشغيل قليلة، مناسب للمحلات والمنازل.", cond: "good", value: 7500, city: "misrata", district: "المركز", wants: [{ cat: "cars-parts", kw: "شاحنة نقل" }, { cat: "transport" }], wantedText: "نقبل سيارة نقل صغيرة أو عقد خدمات نقل", store: true, cash: true, featured: 25 },
  { key: "p7", owner: "company", kind: "stock", cat: "commercial", sub: "building-materials", title: "مخزون بلاط سيراميك 600 متر", desc: "بلاط سيراميك إسباني 60×60 لون رمادي، 600 متر مربع متاحة للتبادل على دفعات.", cond: "new", value: 18000, city: "misrata", qty: 6, wants: [{ cat: "equipment-tools", kw: "رافعة خلاطة" }, { cat: "cars-parts" }], wantedText: "معدات بناء أو مركبات عمل", store: true, cash: true },
  { key: "p8", owner: "huda", kind: "service", cat: "training", sub: "languages", title: "دروس لغة إنجليزية للمبتدئين (10 حصص)", desc: "حصص أونلاين أو حضورية في بنغازي، منهج محادثة وقواعد، شهادة إتمام.", cond: "not_applicable", value: 600, city: "benghazi", district: "الفويهات", wants: [{ cat: "home-appliances", kw: "مكيف" }], wantedText: "أقبل مكيف أو جهاز منزلي" },
  { key: "p9", owner: "merchant", kind: "product", cat: "phones-electronics", sub: "gaming", title: "بلايستيشن 5 مع يدتين", desc: "جهاز PS5 نسخة الديسك، مع يدتين و3 ألعاب. ضمان المحل 3 أشهر.", cond: "like_new", value: 2400, city: "tripoli", district: "سوق الجمعة", wants: [{ cat: "phones-electronics", kw: "ايفون سامسونج" }], wantedText: "هواتف حديثة", store: true, cash: true , photos: ["ps5"] },
  { key: "p10", owner: "ahmed", kind: "product", cat: "cars-parts", sub: "tires", title: "4 إطارات ميشلان مقاس 17", desc: "إطارات ميشلان استعمال خفيف (5000 كم) مقاس 225/65 R17.", cond: "good", value: 1400, city: "tripoli", wants: [{ cat: "maintenance", kw: "مكيف صيانة" }], wantedText: "صيانة مكيفات المنزل أو أدوات كهربائية" },
  { key: "p11", owner: "khaled", kind: "service", cat: "maintenance", sub: "ac-repair", title: "صيانة وتركيب مكيفات سبليت", desc: "تركيب وصيانة وتعبئة غاز لجميع أنواع المكيفات في طرابلس الكبرى.", cond: "not_applicable", value: 300, city: "tripoli", wants: [{ cat: "cars-parts", kw: "إطارات" }, { cat: "equipment-tools" }], wantedText: "إطارات أو عدد كهربائية" , photos: ["ac"] },
  { key: "p12", owner: "omar", kind: "product", cat: "furniture", sub: "office-furniture", title: "مكتب خشبي مع كرسي طبي", desc: "مكتب عمل 140 سم خشب زان مع كرسي طبي مريح قابل للتعديل.", cond: "good", value: 900, city: "tripoli", district: "بن عاشور", wants: [{ cat: "training", kw: "انجليزي دورة" }], wantedText: "دورة لغة إنجليزية أو تدريب مهني" },
  { key: "p13", owner: "sara", kind: "product", cat: "home-appliances", sub: "kitchen-appliances", title: "ماكينة قهوة ديلونجي أوتوماتيك", desc: "ماكينة إسبريسو أوتوماتيك بمطحنة مدمجة، تعمل بشكل ممتاز.", cond: "like_new", value: 1500, city: "tripoli", wants: [{ cat: "furniture", kw: "مكتب" }], wantedText: "مكتب أو رفوف للاستوديو" },
  { key: "p14", owner: "huda", kind: "product", cat: "furniture", sub: "bedroom", title: "غرفة نوم أطفال كاملة", desc: "سرير دورين + دولاب + مكتب صغير، خشب MDF أبيض.", cond: "good", value: 2200, city: "benghazi", wants: [{ cat: "phones-electronics", kw: "لابتوب" }], wantedText: "لابتوب للدراسة" },
  { key: "p15", owner: "merchant", kind: "product", cat: "home-appliances", sub: "tv", title: "شاشة إل جي 55 بوصة 4K", desc: "شاشة ذكية LG UHD بنظام webOS، جديدة بالكرتونة.", cond: "new", value: 2700, city: "tripoli", wants: [{ cat: "furniture" }], wantedText: "أثاث منزلي جديد", store: true },
  { key: "p16", owner: "company", kind: "service", cat: "transport", sub: "moving", title: "نقل أثاث ومعدات بين المدن", desc: "شاحنة 7 طن مع عمال تحميل، نقل بين مصراتة وطرابلس وبنغازي.", cond: "not_applicable", value: 800, city: "misrata", wants: [{ cat: "programming", kw: "نظام إدارة موقع" }], wantedText: "برمجة نظام إدارة مخزون", store: true },
  { key: "p17", owner: "ahmed", kind: "skill", cat: "programming", sub: "web", title: "برمجة موقع تعريفي لمشروعك", desc: "موقع سريع ومتجاوب مع الهاتف، لوحة تحكم بسيطة، استضافة سنة أولى.", cond: "not_applicable", value: 1800, city: "tripoli", wants: [{ cat: "transport" }, { cat: "equipment-tools", kw: "مولد" }], wantedText: "خدمات نقل أو مولد كهربائي", cash: true },
  { key: "p18", owner: "omar", kind: "product", cat: "cars-parts", sub: "parts", title: "قطع غيار تويوتا كامري 2015", desc: "مصابيح أمامية أصلية + مرايا جانبية + شبك أمامي.", cond: "good", value: 650, city: "tripoli", wants: [{ kw: "سماعات بلوتوث ساعة ذكية" }], wantedText: "سماعات أو ساعة ذكية" },
  { key: "p19", owner: "company", kind: "equipment", cat: "equipment-tools", sub: "power-tools", title: "طقم أدوات متكامل 120 قطعة", desc: "حقيبة عدّة احترافية: مفكات، مفاتيح، كماشات، لقم وعدة قياس. مناسبة للورش والصيانة المنزلية.", cond: "like_new", value: 600, city: "tripoli", district: "تاجوراء", wants: [{ cat: "commercial", kw: "مواد بناء" }], wantedText: "مواد بناء أو بضائع بالجملة", store: true, featured: 5, photos: ["tools"] },
  { key: "p20", owner: "huda", kind: "product", cat: "furniture", sub: "kitchen-furniture", title: "طاولة طعام خشبية مع 6 كراسي", desc: "طاولة خشب زان طبيعي 180 سم مع 6 كراسي مريحة، حالة ممتازة.", cond: "good", value: 800, city: "tripoli", district: "أبو سليم", wants: [{ cat: "home-appliances", kw: "مكيف" }], wantedText: "مكيف أو جهاز منزلي", photos: ["dining-table"] },
  { key: "p21", owner: "omar", kind: "product", cat: "cars-parts", sub: "cars", title: "سيارة سيدان أوتوماتيك موديل 2019", desc: "سيارة سيدان أوتوماتيك، محرك 1.6، ممشى 85 ألف كم، صيانة دورية بالوكالة.", cond: "good", value: 42000, city: "tripoli", district: "حي الأندلس", wants: [{ cat: "cars-parts", kw: "سيارة عائلية" }], wantedText: "سيارة عائلية أكبر مع فرق نقدي", cash: true, photos: ["car"] },
];

const COLORS: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.slug, c.color]));

async function placeholder(cat: string, variant: number): Promise<Buffer> {
  const icon = CATEGORIES.find((c) => c.slug === cat)!.icon;
  let svg = fs.readFileSync(path.join(process.cwd(), "node_modules/lucide-static/icons", `${icon}.svg`), "utf8");
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  const c = COLORS[cat] ?? "#08764F";
  const angle = [135, 160, 110][variant % 3];
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
    <defs><linearGradient id="g" gradientTransform="rotate(${angle} .5 .5)"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="#064B35"/></linearGradient>
    <pattern id="d" width="48" height="48" patternUnits="userSpaceOnUse"><circle cx="24" cy="24" r="2" fill="#D9B36C" opacity=".25"/></pattern></defs>
    <rect width="1200" height="900" fill="url(#g)"/><rect width="1200" height="900" fill="url(#d)"/>
    <circle cx="600" cy="450" r="${230 + variant * 12}" fill="#F7F4EA" opacity=".08"/>
    <circle cx="600" cy="450" r="300" fill="none" stroke="#D9B36C" stroke-width="3" opacity=".35" stroke-dasharray="14 18"/>
    <g transform="translate(420 270) scale(15)" fill="none" stroke="#F7F4EA" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${inner}</g>
  </svg>`;
  return sharp(Buffer.from(doc)).webp({ quality: 80 }).toBuffer();
}

async function main() {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) throw new Error("DATABASE_ADMIN_URL missing");
  const demo = process.env.ALLOW_DEMO_SEED === "true";
  if (demo && process.env.NODE_ENV === "production" && !process.argv.includes("--force-demo")) {
    throw new Error("Refusing to seed DEMO data in production. Set NODE_ENV!=production or pass --force-demo on a staging environment.");
  }
  const c = new Client({ connectionString: url });
  await c.connect();
  const one = async <T = any>(sql: string, p: unknown[] = []) => (await c.query(sql, p)).rows[0] as T;
  try {
    await c.query("begin");
    // reference data — idempotent
    for (const [code, desc] of PERMISSIONS) await c.query(`insert into permissions(code, description) values ($1,$2) on conflict (code) do update set description = excluded.description`, [code, desc]);
    for (const r of ROLES) {
      const role = await one<{ id: number }>(`insert into roles(code, name_ar) values ($1,$2) on conflict (code) do update set name_ar = excluded.name_ar returning id`, [r.code, r.name]);
      const perms = r.perms === "all" ? PERMISSIONS.map((p) => p[0]) : r.perms;
      if (r.perms === "all" || !(await one(`select 1 from role_permissions where role_id = $1 limit 1`, [role.id]))) {
        await c.query(`insert into role_permissions(role_id, permission_id) select $1, id from permissions where code = any($2) on conflict do nothing`, [role.id, perms]);
      }
    }
    for (const [i, [slug, ar, en, districts]] of CITIES.entries()) {
      const city = await one<{ id: number }>(`insert into cities(slug, name_ar, name_en, sort) values ($1,$2,$3,$4) on conflict (slug) do update set name_ar = excluded.name_ar returning id`, [slug, ar, en, i]);
      for (const d of districts) await c.query(`insert into districts(city_id, name_ar) values ($1,$2) on conflict do nothing`, [city.id, d]);
    }
    for (const [i, cat] of CATEGORIES.entries()) {
      const row = await one<{ id: number }>(`insert into categories(slug, name_ar, name_en, icon, is_service, sort) values ($1,$2,$3,$4,$5,$6)
        on conflict (slug) do update set name_ar = excluded.name_ar, icon = excluded.icon returning id`, [cat.slug, cat.ar, cat.en, cat.icon, !!cat.service, i]);
      for (const [j, [s, n]] of cat.subs.entries()) await c.query(`insert into subcategories(category_id, slug, name_ar, sort) values ($1,$2,$3,$4) on conflict do nothing`, [row.id, s, n, j]);
    }
    for (const [i, p] of PLANS.entries()) {
      await c.query(`insert into subscription_plans(code, name_ar, kind, price, duration_days, max_active_listings, features, sort) values ($1,$2,$3,$4,$5,$6,$7,$8)
        on conflict (code) do nothing`, [p.code, p.name, p.kind, p.price, p.days, p.max, JSON.stringify(p.features), i]);
    }
    console.log("✓ reference data (roles, permissions, cities, categories, plans)");

    if (!demo) { await c.query("commit"); console.log("ℹ ALLOW_DEMO_SEED != true → demo data skipped"); return; }
    if (await one(`select 1 from users where is_demo limit 1`)) { await c.query("commit"); console.log("ℹ demo data already present"); return; }

    const hash = await bcrypt.hash(DEMO_PASSWORD, 11);
    const city = async (slug: string) => (await one<{ id: number }>(`select id from cities where slug = $1`, [slug])).id;
    const uid: Record<string, string> = {};
    for (const u of USERS) {
      const row = await one<{ id: string }>(`insert into users(phone, account_type, phone_verified_at, is_demo, created_at) values ($1,$2,now(),true, now() - interval '90 days') returning id`, [u.phone, u.type]);
      uid[u.key] = row.id;
      await c.query(`insert into user_credentials(user_id, password_hash) values ($1,$2)`, [row.id, hash]);
      await c.query(`insert into user_profiles(user_id, display_name, bio, city_id) values ($1,$2,$3,$4)`, [row.id, u.name, u.bio ?? null, await city(u.city)]);
      for (const r of u.roles ?? []) await c.query(`insert into user_roles(user_id, role_id) select $1, id from roles where code = $2`, [row.id, r]);
    }
    const store1 = await one<{ id: string }>(`insert into business_profiles(owner_id, kind, name, slug, description, city_id, public_phone, commercial_register_no, verification_status, verified_at, is_demo)
      values ($1,'merchant','متجر النور للإلكترونيات والأثاث','alnoor-store','متجر تجريبي لعرض إمكانيات المتاجر في عكاظ: إلكترونيات وأثاث منزلي جديد مع ضمان.',$2,'091-444-4444','TRP-2024-1187','verified',now(),true) returning id`,
      [uid.merchant, await city("tripoli")]);
    const store2 = await one<{ id: string }>(`insert into business_profiles(owner_id, kind, name, slug, description, city_id, public_phone, commercial_register_no, verification_status, is_demo)
      values ($1,'company','شركة المدار للمعدات والمقاولات','almadar-equipment','شركة تجريبية: معدات ومولدات ومواد بناء وخدمات نقل للشركات (B2B).',$2,'092-555-5555','MSR-2021-0442','pending',true) returning id`,
      [uid.company, await city("misrata")]);
    await c.query(`insert into business_members(business_id, user_id, role) values ($1,$2,'owner'),($3,$4,'owner'),($3,$5,'manager')`, [store1.id, uid.merchant, store2.id, uid.company, uid.staff]);
    const proPlan = await one<{ id: number }>(`select id from subscription_plans where code = 'store_pro'`);
    const pay = await one<{ id: string }>(`insert into payments(user_id, amount, purpose, method, status, note, confirmed_by, confirmed_at) values ($1,100,'subscription','bank_transfer','confirmed','دفعة تجريبية مسجلة يدوياً — غير معالجة إلكترونياً',$2,now()) returning id`, [uid.merchant, uid.super]);
    await c.query(`insert into subscriptions(user_id, business_id, plan_id, status, starts_at, ends_at, payment_id) values ($1,$2,$3,'active',now(),now() + interval '30 days',$4)`, [uid.merchant, store1.id, proPlan.id, pay.id]);

    const uploads = path.join(process.cwd(), "uploads", "demo");
    fs.mkdirSync(uploads, { recursive: true });
    const pid: Record<string, string> = {};
    for (const [i, p] of PRODUCTS.entries()) {
      const cat = await one<{ id: number }>(`select id from categories where slug = $1`, [p.cat]);
      const sub = p.sub ? await one<{ id: number }>(`select id from subcategories where category_id = $1 and slug = $2`, [cat.id, p.sub]) : null;
      const cityId = await city(p.city);
      const dist = p.district ? await one<{ id: number }>(`select id from districts where city_id = $1 and name_ar = $2`, [cityId, p.district]) : null;
      const row = await one<{ id: string }>(
        `insert into products(owner_id, business_id, kind, title, description, category_id, subcategory_id, condition, quantity, estimated_value, city_id, district_id,
           accepts_direct, accepts_cash_difference, accepts_multi_party, wanted_description, status, draft_step, featured_until, is_demo, published_at, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'active',5,$17,true, now() - ($18 || ' hours')::interval, now() - ($18 || ' hours')::interval) returning id`,
        [uid[p.owner], p.store ? (p.owner === "merchant" ? store1.id : store2.id) : null, p.kind, p.title, p.desc, cat.id, sub?.id ?? null, p.cond, p.qty ?? 1, p.value,
          cityId, dist?.id ?? null, p.direct ?? true, !!p.cash, p.multi ?? true, p.wantedText,
          p.featured ? new Date(Date.now() + p.featured * 86400_000) : null, String(i * 7 + 1)]);
      pid[p.key] = row.id;
      for (const w of p.wants) {
        const wc = w.cat ? await one<{ id: number }>(`select id from categories where slug = $1`, [w.cat]) : null;
        await c.query(`insert into product_wanted_items(product_id, category_id, keywords) values ($1,$2,$3)`, [row.id, wc?.id ?? null, w.kw ?? null]);
      }
      const nImages = p.photos?.length ?? (p.kind === "product" || p.kind === "equipment" || p.kind === "stock" ? 2 : 1);
      for (let v = 0; v < nImages; v++) {
        const name = `${p.key}-${v}-${randomUUID().slice(0, 8)}.webp`;
        const buf = p.photos ? fs.readFileSync(path.join(__dirname, "demo-assets", `${p.photos[v]}.webp`)) : await placeholder(p.cat, i + v);
        fs.writeFileSync(path.join(uploads, name), buf);
        await c.query(`insert into product_images(product_id, url, width, height, sort) values ($1,$2,1200,900,$3)`, [row.id, `/media/demo/${name}`, v]);
      }
    }
    await c.query(`insert into advertisements(placement, product_id, user_id, plan_id, status, starts_at, ends_at)
      select 'featured', p.id, p.owner_id, (select id from subscription_plans where code = 'featured_week'), 'active', now(), p.featured_until from products p where p.featured_until is not null and p.is_demo`);

    // A pending offer to Ahmed, and a completed exchange with reviews to show trust signals.
    const expires = "now() + interval '7 days'";
    const o1 = await one<{ id: string }>(`insert into exchange_offers(product_id, from_user_id, to_user_id, message, expires_at, cash_difference, cash_direction)
      values ($1,$2,$3,'السلام عليكم، الماك بوك بحالة ممتازة وأقدر أضيف 300 دينار فرق.', ${expires}, 300, 'offerer_pays') returning id`, [pid.p1, uid.omar, uid.ahmed]);
    await c.query(`insert into exchange_offer_items(offer_id, product_id, side) values ($1,$2,'offered'),($1,$3,'requested')`, [o1.id, pid.p5, pid.p1]);

    const done = await one<{ id: string }>(`insert into products(owner_id, kind, title, description, category_id, condition, estimated_value, city_id, status, wanted_description, is_demo, published_at)
      values ($1,'product','دراجة هوائية جبلية','دراجة جبلية 26 إنش', (select id from categories where slug='equipment-tools'),'good',700,$2,'exchanged','أي جهاز إلكتروني',true, now() - interval '30 days') returning id`, [uid.sara, await city("tripoli")]);
    const done2 = await one<{ id: string }>(`insert into products(owner_id, kind, title, description, category_id, condition, estimated_value, city_id, status, wanted_description, is_demo, published_at)
      values ($1,'product','سماعات سوني لاسلكية','سماعات عازلة للضوضاء', (select id from categories where slug='phones-electronics'),'like_new',750,$2,'exchanged','دراجة',true, now() - interval '30 days') returning id`, [uid.ahmed, await city("tripoli")]);
    const o2 = await one<{ id: string }>(`insert into exchange_offers(product_id, from_user_id, to_user_id, status, expires_at, responded_at, created_at) values ($1,$2,$3,'accepted', now() - interval '20 days', now() - interval '25 days', now() - interval '26 days') returning id`, [done.id, uid.ahmed, uid.sara]);
    await c.query(`insert into exchange_offer_items(offer_id, product_id, side) values ($1,$2,'offered'),($1,$3,'requested')`, [o2.id, done2.id, done.id]);
    const tx = await one<{ id: string }>(`insert into exchange_transactions(offer_id, status, meeting_at, meeting_place, completed_at, created_at) values ($1,'completed', now() - interval '22 days','مقهى في حي الأندلس', now() - interval '22 days', now() - interval '25 days') returning id`, [o2.id]);
    await c.query(`insert into transaction_parties(transaction_id, user_id, schedule_agreed_at, delivery_confirmed_at) values ($1,$2,now(),now()),($1,$3,now(),now())`, [tx.id, uid.ahmed, uid.sara]);
    await c.query(`insert into transaction_items(transaction_id, product_id, from_user_id, to_user_id, value_snapshot, title_snapshot) values ($1,$2,$3,$4,750,'سماعات سوني لاسلكية'),($1,$5,$4,$3,700,'دراجة هوائية جبلية')`, [tx.id, done2.id, uid.ahmed, uid.sara, done.id]);
    for (const [t, ev, from, to] of [["created", null, null, "accepted"], ["schedule_agreed", uid.sara, "accepted", "scheduled"], ["delivery_confirmed", uid.ahmed, "scheduled", "inspection"], ["delivery_confirmed", uid.sara, "inspection", "completed"]] as const) {
      await c.query(`insert into transaction_events(transaction_id, actor_id, type, from_status, to_status, created_at) values ($1,$2,$3,$4,$5, now() - interval '22 days')`, [tx.id, ev, t, from, to]);
    }
    await c.query(`insert into reviews(transaction_id, reviewer_id, reviewee_id, rating, commitment_rating, accuracy_rating, communication_rating, comment) values
      ($1,$2,$3,5,5,5,5,'تعامل راقٍ والتزام بالموعد، السماعات مطابقة للوصف تماماً.'),($1,$3,$2,5,5,4,5,'شكراً سارة، تبادل سهل وسريع.')`, [tx.id, uid.ahmed, uid.sara]);

    await c.query(`insert into notifications(user_id, type, title, body, link) values ($1,'offer_received','عرض تبادل جديد على «آيفون 13 برو 256 جيجا»','من عمر الفيتوري',$2)`, [uid.ahmed, `/offers/${o1.id}`]);
    await c.query("commit");
    console.log(`✓ demo data: ${USERS.length} users, ${PRODUCTS.length + 2} listings, 2 stores, offers, 1 completed exchange`);
    console.log(`  test password for every demo account: ${DEMO_PASSWORD}`);
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
export { main as seed };
