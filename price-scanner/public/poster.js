const $ = (id) => document.getElementById(id);
const BASE = /^\/s\/[a-z0-9-]+/.exec(location.pathname)?.[0] ?? '';
const [qr, config] = await Promise.all(['/api/qr', '/api/config'].map((u) => fetch(BASE + u).then((r) => r.json())));

const image = async (src) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
};

// بيانات سعّرلي أسفل كل ملصق، بعد رابط المحل
const CONTACT = ['info@priceit.ly', '0911110588 - 0918054204'];

/** يقسم الاسم الطويل على سطرين متقاربين، ويصغّر الخط حتى يدخل في الإطار */
function fitName(g, name, width, height) {
  const words = name.split(/\s+/);
  const splits = [[name], ...words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])];
  let best = { size: 0 };
  for (const lines of splits) {
    g.font = '100px Name';
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    const size = Math.min(190, (100 * width) / widest, height / (lines.length * 1.25));
    if (size > best.size) best = { size, lines };
  }
  return best;
}

/** القالب img/poster.webp فيه ثلاث مساحات فارغة: الاسم، والرمز، والرابط */
async function draw() {
  const canvas = $('poster');
  const g = canvas.getContext('2d');
  // خط جنات إن وُجد على الخادم، وإلا خط العناوين المجاني
  const font = new FontFace('Name', 'url(/fonts/jannat-bold.woff2)');
  await font.load().catch(() => new FontFace('Name', 'url(/vendor/display-arabic.woff2)', { weight: '100 900' }).load())
    .then((f) => document.fonts.add(f));
  const latin = new FontFace('Latin', 'url(/vendor/display-latin.woff2)', { weight: '100 900' });
  document.fonts.add(await latin.load());

  g.drawImage(await image('/img/poster.webp?v=2'), 0, 0, canvas.width, canvas.height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = 'rtl';
  g.fillStyle = '#fff';
  const { size, lines } = fitName(g, config.storeName, 1080, 340);
  g.font = `${size}px Name, Latin`;
  lines.forEach((line, i) => g.fillText(line, 1414, 2000 + (i - (lines.length - 1) / 2) * size * 1.25));

  g.imageSmoothingEnabled = false; // حواف الرمز حادة
  const code = await image(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}`);
  g.drawImage(code, 330, 3170, 600, 600);

  g.direction = 'ltr';
  const link = qr.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const items = [link, ...CONTACT];
  const gap = 50;
  const measure = () => items.map((t) => g.measureText(t).width);
  const total = () => measure().reduce((sum, w) => sum + w, 2 * gap * (items.length - 1));
  let px = 60;
  do g.font = `600 ${px}px Latin`; while (total() > 2620 && --px > 30);
  g.textAlign = 'left';
  let x = 1414 - total() / 2;
  measure().forEach((w, i) => {
    g.fillStyle = '#fff';
    g.fillText(items[i], x, 3922);
    x += w + gap;
    if (i < items.length - 1) {
      g.fillStyle = '#4fd10a';
      g.fillRect(x - 3, 3890, 6, 60);
    }
    x += gap;
  });
  canvas.ariaLabel = `ملصق ${config.storeName}، ورمزه يفتح ${link}`;
  canvas.hidden = false;
}

document.title = `ملصق ${config.storeName} | سعّرلي`;
$('import').href = `${BASE}/admin#import`;
$('rename').href = `${BASE}/admin#settings`;
if (!config.updatedAt) $('empty').hidden = false;
else {
  $('warning').hidden = !/^(localhost|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(new URL(qr.url).hostname);
  await draw();
  $('actions').hidden = false;
}
$('print').onclick = () => print();
$('download').onclick = () => $('poster').toBlob((blob) => {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `ملصق ${config.storeName}.jpg` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}, 'image/jpeg', 0.94);
