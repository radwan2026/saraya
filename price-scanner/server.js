import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { homedir, networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './config.js';
import { readPriceFile } from './src/import.js';
import { createPlatform } from './src/platform.js';
import { Shops } from './src/shops.js';
import { Store } from './src/store.js';

const root = dirname(fileURLToPath(import.meta.url));
const demo = process.argv.includes('--demo');
// على الاستضافة: عنوان عام، وتتولى الاستضافة شهادة https
const hosted = process.env.HOSTED === '1';
if (hosted && process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length < 12) {
  throw new Error('اجعل ADMIN_PASSWORD من 12 حرفًا على الأقل، لأن المنصة متاحة على الإنترنت.');
}
const secure = process.argv.includes('--https');
const port = Number(process.env.PORT || config.port);

// البيانات خارج مجلد التطبيق، حتى لا تضيع عند تنزيل نسخة جديدة
const dataDir = process.env.DATA_DIR || join(homedir(), 'saerli-data');
if (!demo && !existsSync(dataDir)) {
  if (!process.env.DATA_DIR && existsSync(join(root, 'data'))) cpSync(join(root, 'data'), dataDir, { recursive: true });
  else mkdirSync(dataDir, { recursive: true });
}

/** كلمة المرور: من البيئة، أو تُولَّد مرة واحدة وتبقى ثابتة */
function savedPassword() {
  const file = join(dataDir, 'admin-password.txt');
  if (!existsSync(file)) writeFileSync(file, randomBytes(hosted ? 8 : 4).toString('hex'), { mode: 0o600 });
  return readFileSync(file, 'utf8').trim();
}
const adminPassword = process.env.ADMIN_PASSWORD || (demo ? 'demo' : savedPassword());
if (!adminPassword) throw new Error('كلمة مرور الإدارة فارغة. احذف admin-password.txt ثم أعد التشغيل.');

/** عنوان الجهاز على الشبكة. 169.254 يعني أن البطاقة غير متصلة */
const findLanIp = () => Object.values(networkInterfaces()).flat()
  .find((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))?.address;
const lanIp = findLanIp();
const scheme = secure ? 'https' : 'http';
// يُحسب عند كل طلب، لأن الحاسوب قد يتصل بالشبكة أو يغيّرها بعد التشغيل
const publicUrl = (req) => process.env.PUBLIC_URL || config.publicUrl
  || (hosted && req.headers.host ? `https://${req.headers.host}/` : null)
  || `${scheme}://${findLanIp() ?? 'localhost'}:${port}/`;

// وضع التجربة لا يكتب على القرص ولا يمس بيانات السوق
const store = new Store({ ...config, dir: demo ? null : dataDir });
if (demo) {
  const sample = await readPriceFile(readFileSync(join(root, 'sample-products.csv')), { decimals: config.currencyDecimals });
  store.replaceCatalog(sample.products);
}

async function certificate() {
  const dir = join(root, '.cert');
  const file = join(dir, `${lanIp ?? 'localhost'}.json`);
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (new Date(saved.expires) > new Date()) return saved;
  }
  const { generate } = await import('selfsigned');
  const expires = new Date(Date.now() + 90 * 864e5);
  const altNames = [{ type: 2, value: 'localhost' }, { type: 7, ip: '127.0.0.1' }];
  if (lanIp) altNames.push({ type: 7, ip: lanIp });
  const pems = await generate([{ name: 'commonName', value: 'price-scanner' }], {
    algorithm: 'sha256', notAfterDate: expires, extensions: [{ name: 'subjectAltName', altNames }],
  });
  const result = { key: pems.private, cert: pems.cert, expires };
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(result), { mode: 0o600 });
  return result;
}

const shops = new Shops({ dir: demo ? null : dataDir });
const handler = createPlatform({ store, shops, config, adminPassword, demo, publicUrl, hosted });
const server = secure ? https.createServer(await certificate(), handler) : http.createServer(handler);
server.listen(port, () => {
  if (hosted) return console.log(`سعّرلي يعمل. المنتجات: ${store.products.size}، مجلد البيانات: ${dataDir}`);
  console.log(`\n🛒 سعّرلي — ${store.settings.storeName ?? config.storeName}${demo ? ' (وضع التجربة)' : ''}`);
  console.log(`   على هذا الجهاز:  ${scheme}://localhost:${port}`);
  console.log(`   من الهاتف:       ${lanIp ? `${scheme}://${lanIp}:${port}` : 'الحاسوب غير متصل بشبكة. صِله بشبكة الهاتف ثم افتح صفحة الترويج'}`);
  console.log(`   منصة التحكم:     ${scheme}://localhost:${port}/admin`);
  console.log(`   المحلات المشتركة: ${scheme}://localhost:${port}/platform`);
  if (demo) console.log(`   باركودات للتجربة: ${scheme}://localhost:${port}/samples`);
  if (!process.env.ADMIN_PASSWORD) console.log(`   كلمة مرور الإدارة: ${adminPassword}`);
  if (!demo) console.log(`   مجلد البيانات:   ${dataDir}`);
  console.log(`   المنتجات المسجّلة: ${store.products.size}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    store.flush();
    handler.flush();
    process.exit(0);
  });
}
