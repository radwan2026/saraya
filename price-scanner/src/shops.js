import { createHmac, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

const hashPassword = promisify(scrypt);
export const GRACE_DAYS = 3; // بعد انتهاء الاشتراك يبقى المحل يعمل هذه المدة
const SESSION_MS = 30 * 864e5;

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s) => new Date(`${s}T12:00`);

/** نهاية المدة: '14d' تجربة، أو عدد أشهر. 31 يناير + شهر = آخر فبراير */
export function extend(from, period) {
  const d = parse(from);
  if (period === '14d') {
    d.setDate(d.getDate() + 14);
    return iso(d);
  }
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + Number(period));
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return iso(d);
}
export const PERIODS = ['14d', '1', '3', '6', '12'];

// دون الأحرف المتشابهة مثل 0 وo و1 وl
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const newPassword = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** المحلات المشتركة. dir = null يعني بلا حفظ */
export class Shops {
  #data = null;
  #version = null;

  constructor({ dir = null, now = () => new Date() } = {}) {
    Object.assign(this, { dir, now });
    if (dir) mkdirSync(join(dir, 'shops'), { recursive: true });
    this.#load();
    if (!this.#data.secret) {
      this.#data.secret = randomBytes(32).toString('hex');
      this.#save();
    }
  }

  get #file() {
    return join(this.dir, 'shops.json');
  }

  #stamp() {
    const s = statSync(this.#file, { throwIfNoEntry: false });
    return s && `${s.mtimeMs}-${s.size}-${s.ino}`;
  }

  /** يقرأ الملف إن غيّرته نسخة أخرى من التطبيق */
  #load() {
    if (!this.dir) {
      this.#data ??= { shops: [] };
      return;
    }
    const version = this.#stamp();
    if (this.#data && version === this.#version) return;
    this.#data = existsSync(this.#file) ? JSON.parse(readFileSync(this.#file, 'utf8')) : { shops: [] };
    this.#version = version;
  }

  #save() {
    if (!this.dir) return;
    const temp = `${this.#file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(this.#data), { mode: 0o600 });
    renameSync(temp, this.#file);
    this.#version = this.#stamp();
  }

  /** المعرّف في اسم المجلد يمنع محلًا جديدًا من وراثة بيانات محل حُذف بالرابط نفسه */
  folder(shop) {
    return this.dir && join(this.dir, 'shops', `${shop.slug}-${shop.id}`);
  }

  get(slug) {
    this.#load();
    return this.#data.shops.find((s) => s.slug === slug) ?? null;
  }

  status(shop) {
    if (shop.suspended) return 'suspended';
    const today = iso(this.now());
    if (today <= shop.paidUntil) return 'active';
    const last = parse(shop.paidUntil);
    last.setDate(last.getDate() + GRACE_DAYS);
    return today <= iso(last) ? 'grace' : 'expired';
  }

  /** بيانات المحل دون كلمة المرور */
  view(shop) {
    const { slug, name, phone, createdAt, paidUntil } = shop;
    return { slug, name, phone, createdAt, paidUntil, status: this.status(shop) };
  }

  list() {
    this.#load();
    return this.#data.shops.map((s) => this.view(s)).sort((a, b) => a.paidUntil.localeCompare(b.paidUntil));
  }

  async create({ slug, name, phone, period }) {
    if (this.get(slug)) throw new Error('هذا الرابط مستخدم لمحل آخر');
    const today = iso(this.now());
    const password = newPassword();
    const secret = await this.#secretFor(password);
    if (this.get(slug)) throw new Error('هذا الرابط مستخدم لمحل آخر');
    const shop = { id: randomUUID().slice(0, 8), slug, name, phone, ...secret, createdAt: today, paidUntil: extend(today, period), suspended: false, renewals: [{ at: today, period }] };
    this.#data.shops.push(shop);
    this.#save();
    return { shop: this.view(shop), password };
  }

  /** يبدأ التجديد من نهاية الاشتراك الحالي، أو من اليوم إن انتهى */
  renew(slug, period) {
    const shop = this.get(slug);
    const today = iso(this.now());
    shop.paidUntil = extend(shop.paidUntil > today ? shop.paidUntil : today, period);
    shop.renewals.push({ at: today, period });
    this.#save();
    return this.view(shop);
  }

  suspend(slug, value) {
    const shop = this.get(slug);
    shop.suspended = value;
    this.#save();
    return this.view(shop);
  }

  /** يخرج المحل من القائمة، وتُنقل بياناته إلى مجلد جانبي بدل مسحها */
  remove(slug) {
    const folder = this.folder(this.get(slug));
    this.#data.shops = this.#data.shops.filter((s) => s.slug !== slug);
    this.#save();
    if (this.dir && existsSync(folder)) {
      mkdirSync(join(this.dir, 'shops-removed'), { recursive: true });
      renameSync(folder, join(this.dir, 'shops-removed', basename(folder)));
    }
  }

  async #secretFor(password) {
    const salt = randomBytes(16).toString('hex');
    return { salt, hash: (await hashPassword(password, salt, 32)).toString('hex') };
  }

  /** كلمة مرور جديدة. تغييرها يُنهي كل جلسات الدخول السابقة */
  async setPassword(slug, password = newPassword()) {
    const secret = await this.#secretFor(password);
    Object.assign(this.get(slug), secret);
    this.#save();
    return password;
  }

  async checkPassword(slug, password) {
    const shop = this.get(slug);
    const given = await hashPassword(String(password), shop.salt, 32);
    return timingSafeEqual(given, Buffer.from(shop.hash, 'hex'));
  }

  #sign(shop, expires) {
    return createHmac('sha256', this.#data.secret).update(`${shop.id}|${expires}|${shop.salt}`).digest('hex');
  }

  session(slug) {
    const expires = Date.now() + SESSION_MS;
    return { token: `${expires}.${this.#sign(this.get(slug), expires)}`, maxAge: SESSION_MS / 1000 };
  }

  validSession(slug, token) {
    const m = /^(\d{13})\.([0-9a-f]{64})$/.exec(token ?? '');
    const shop = this.get(slug);
    if (!m || !shop || Number(m[1]) < Date.now()) return false;
    return timingSafeEqual(Buffer.from(m[2], 'hex'), Buffer.from(this.#sign(shop, m[1]), 'hex'));
  }
}
