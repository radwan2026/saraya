import { join } from 'node:path';
import { createHandler, PUBLIC } from './app.js';
import { latinDigits } from './codes.js';
import { clientIp, HttpError, limiter, ownerAuth, readJson, requireHeader, sendFile, sendJson, wrap } from './http.js';
import { PERIODS } from './shops.js';
import { Store } from './store.js';

const COOKIE = 'saerli_shop';
const MAX_OPEN = 60; // عدد المحلات المفتوحة في الذاكرة معًا

/**
 * المنصة كاملة: سوق المالك على الجذر، وكل محل مشترك على ‎/s/<الرابط>‎ ببيانات وكلمة مرور منفصلة.
 * صفحة ‎/platform‎ للمالك وحده.
 */
export function createPlatform({ store, shops, config, adminPassword, demo = false, publicUrl, hosted = false }) {
  const requireOwner = ownerAuth(adminPassword);
  const root = createHandler({ store, config, requireAdmin: requireOwner, demo, publicUrl, hosted });
  const loginsByIp = limiter(10, 15 * 60000);
  const loginsByShop = limiter(200, 15 * 60000); // العنوان في الترويسة يمكن تزويره
  const open = new Map(); // slug -> { store, handler }، والأقدم استخدامًا أولًا

  const cookie = (req, slug, value, maxAge) =>
    `${COOKIE}=${value}; Path=/s/${slug}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${hosted || req.socket.encrypted ? '; Secure' : ''}`;
  const signIn = (req, res, slug) => {
    const { token, maxAge } = shops.session(slug);
    res.setHeader('Set-Cookie', cookie(req, slug, token, maxAge));
  };
  const signedIn = (req, slug) => {
    const token = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    return shops.validSession(slug, token);
  };

  function close(slug) {
    open.get(slug)?.store.close();
    open.delete(slug);
  }

  function openShop(shop) {
    const { slug } = shop;
    let entry = open.get(slug);
    if (entry && entry.id !== shop.id) entry = null; // حُذف ثم أُنشئ محل آخر بالرابط نفسه
    if (!entry) {
      const shopStore = new Store({ ...config, dir: shops.folder(shop) });
      entry = {
        store: shopStore,
        id: shop.id,
        handler: createHandler({
          store: shopStore,
          config: { ...config, storeName: shop.name, contactWhatsapp: '' },
          hosted,
          publicUrl: (req) => `${publicUrl(req).replace(/\/+$/, '')}/s/${slug}`,
          shop: {
            slug,
            status: () => shops.status(shops.get(slug)),
            account() {
              store.sync();
              return { ...shops.view(shops.get(slug)), ownerWhatsapp: store.settings.contactWhatsapp || config.contactWhatsapp || null };
            },
          },
          requireAdmin(req) {
            if (!signedIn(req, slug)) throw new HttpError(401, 'انتهت جلسة الدخول. أعد فتح الصفحة وادخل بكلمة المرور');
            requireHeader(req);
          },
        }),
      };
    }
    open.delete(slug);
    open.set(slug, entry);
    if (open.size > MAX_OPEN) close(open.keys().next().value);
    return entry.handler;
  }

  async function shopRequest(req, res, url, slug, rest) {
    const shop = shops.get(slug);
    if (!shop) {
      if (rest.startsWith('/api/')) throw new HttpError(404, 'لا يوجد محل بهذا الرابط');
      return sendFile(req, res, join(PUBLIC, 'no-shop.html'), { status: 404 });
    }
    if (rest === '/api/login' && req.method === 'POST') {
      requireHeader(req);
      const key = `${slug}|${clientIp(req, hosted)}`;
      if (loginsByIp.full(key) || loginsByShop.full(slug)) throw new HttpError(429, 'محاولات كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى');
      const { password } = await readJson(req);
      loginsByShop.hit(slug);
      loginsByIp.hit(key); // يُحسب قبل التحقق حتى لا تتجاوزه الطلبات المتزامنة
      if (!(await shops.checkPassword(slug, password ?? ''))) throw new HttpError(401, 'كلمة المرور غير صحيحة');
      signIn(req, res, slug);
      return sendJson(res, 200, { ok: true });
    }
    if (rest === '/api/logout' && req.method === 'POST') {
      requireHeader(req);
      res.setHeader('Set-Cookie', cookie(req, slug, '', 0));
      return sendJson(res, 200, { ok: true });
    }
    if (rest === '/api/admin/password' && req.method === 'POST') {
      if (!signedIn(req, slug)) throw new HttpError(401, 'كلمة المرور مطلوبة');
      requireHeader(req);
      const { password } = await readJson(req);
      if (typeof password !== 'string' || password.length < 8 || password.length > 100) throw new HttpError(400, 'اختر كلمة مرور من 8 أحرف على الأقل');
      await shops.setPassword(slug, password);
      signIn(req, res, slug);
      return sendJson(res, 200, { ok: true });
    }
    if (['/admin', '/poster'].includes(rest) && ['GET', 'HEAD'].includes(req.method) && !signedIn(req, slug)) {
      return sendFile(req, res, join(PUBLIC, 'login.html'));
    }
    req.url = rest + url.search;
    return openShop(shop)(req, res);
  }

  async function platformApi(req, res, path) {
    await requireOwner(req, res);
    if (path === '/api/platform/shops' && req.method === 'GET') return { shops: shops.list(), url: `${publicUrl(req).replace(/\/+$/, '')}/s/` };
    if (path === '/api/platform/shops' && req.method === 'POST') {
      const body = await readJson(req);
      const name = String(body.name ?? '').trim().slice(0, 60);
      const slug = String(body.slug ?? '').trim().toLowerCase();
      const phone = latinDigits(String(body.phone ?? '')).replace(/[\s+()-]/g, '').replace(/^00/, '');
      if (!name) throw new HttpError(400, 'اكتب اسم المحل');
      if (!/^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])$/.test(slug)) throw new HttpError(400, 'الرابط: من حرفين إلى 30 حرفًا إنجليزيًا أو رقمًا، دون مسافات');
      if (phone && !/^[1-9]\d{7,14}$/.test(phone)) throw new HttpError(400, 'اكتب رقم واتساب مع رمز الدولة، مثل 218910000000');
      if (!PERIODS.includes(body.period)) throw new HttpError(400, 'مدة غير صالحة');
      try {
        return await shops.create({ slug, name, phone, period: body.period });
      } catch (e) {
        throw e.code ? e : new HttpError(409, e.message);
      }
    }
    const m = /^\/api\/platform\/shops\/([a-z0-9-]+)\/(renew|suspend|password|remove|enter)$/.exec(path);
    if (!m || req.method !== 'POST') throw new HttpError(404, 'غير موجود');
    const [, slug, action] = m;
    if (!shops.get(slug)) throw new HttpError(404, 'المحل غير موجود');
    if (action === 'password') return { password: await shops.setPassword(slug) };
    if (action === 'enter') {
      signIn(req, res, slug);
      return { ok: true };
    }
    if (action === 'remove') {
      close(slug);
      shops.remove(slug);
      return { ok: true };
    }
    const body = await readJson(req);
    if (action === 'suspend') return { shop: shops.suspend(slug, body.value === true) };
    if (!PERIODS.includes(body.period)) throw new HttpError(400, 'مدة غير صالحة');
    return { shop: shops.renew(slug, body.period) };
  }

  const handler = wrap(async (req, res, url) => {
    const m = /^\/s\/([a-z0-9-]{2,30})(\/.*)?$/.exec(url.pathname);
    if (m) return shopRequest(req, res, url, m[1], m[2] ?? '/');
    if (url.pathname === '/platform' && ['GET', 'HEAD'].includes(req.method)) {
      await requireOwner(req, res);
      return sendFile(req, res, join(PUBLIC, 'platform.html'));
    }
    if (url.pathname.startsWith('/api/platform/')) return sendJson(res, 200, await platformApi(req, res, url.pathname));
    return root(req, res);
  });
  /** يحفظ آخر الإحصاءات لكل المحلات المفتوحة قبل الإغلاق */
  handler.flush = () => { for (const { store: s } of open.values()) s.close(); };
  return handler;
}
