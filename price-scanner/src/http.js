import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

export const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    Object.assign(this, { status, extra });
  }
}

export async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'حجم الطلب أكبر من المسموح');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req) {
  try {
    const v = JSON.parse(await readBody(req, 64 * 1024));
    if (v && typeof v === 'object') return v;
  } catch (e) {
    if (e instanceof HttpError) throw e;
  }
  throw new HttpError(400, 'طلب غير صالح');
}

export async function sendFile(req, res, file, { cache = 'no-cache', status = 200 } = {}) {
  const data = await readFile(file);
  res.writeHead(status, {
    'Content-Type': TYPES[extname(file)],
    'Cache-Control': cache,
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}

export function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

/** يغلّف دالة الطلب بالترويسات العامة وتحويل الأخطاء إلى JSON */
export const wrap = (handle) => async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    let url;
    try {
      url = new URL(req.url, 'http://x');
    } catch {
      throw new HttpError(400, 'رابط غير صالح');
    }
    await handle(req, res, url);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    if (res.headersSent) return void res.destroy();
    sendJson(res, status, { error: status === 500 ? 'خطأ في الخادم' : e.message, ...e.extra });
  }
};

/** المتصفح يرسل بيانات الدخول تلقائيًا، وهذه الترويسة تمنع المواقع الأخرى من استغلال ذلك */
export function requireHeader(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD' && !req.headers['x-admin']) throw new HttpError(403, 'ترويسة X-Admin ناقصة');
}

const sha = (s) => createHash('sha256').update(s).digest();

/** دخول مالك المنصة بكلمة مرور واحدة */
export function ownerAuth(password) {
  const expected = sha(password);
  return async function requireOwner(req, res) {
    const [, b64 = ''] = (req.headers.authorization ?? '').split(' ');
    const given = Buffer.from(b64, 'base64').toString().split(':').slice(1).join(':');
    if (!timingSafeEqual(sha(given), expected)) {
      if (given) await new Promise((r) => { setTimeout(r, 1000); }); // يبطئ تخمين كلمة المرور
      res.setHeader('WWW-Authenticate', 'Basic realm="admin", charset="UTF-8"');
      throw new HttpError(401, 'كلمة المرور مطلوبة');
    }
    requireHeader(req);
  };
}

/** خلف استضافة يأتي عنوان الزبون في الترويسة */
export const clientIp = (req, hosted) => (hosted && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress;

/** عدّاد لكل مفتاح خلال مدة. يعيد true عند تجاوز الحد */
export function limiter(max, windowMs) {
  let hits = new Map();
  let started = 0;
  return {
    full: (key) => Date.now() - started < windowMs && (hits.get(key) ?? 0) >= max,
    hit(key) {
      if (Date.now() - started >= windowMs) {
        hits = new Map();
        started = Date.now();
      }
      hits.set(key, (hits.get(key) ?? 0) + 1);
    },
  };
}
