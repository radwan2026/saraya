/**
 * One-off asset extraction from the brand artwork supplied by the client:
 *   3 = transparent logo, 1 = home mockup, 2 = explore mockup.
 * Usage: node scripts/extract-brand.cjs <dir-with-1,2,3.webp>
 * Outputs: public/brand/* (logo, hero art), public/icons/* (PWA), scripts/demo-assets/* (demo photos, seed only).
 */
const sharp = require("sharp");
const path = require("path");
const dir = process.argv[2];
const src = (n) => path.join(dir, `${n}.webp`);
const pub = (f) => path.join(__dirname, "..", "public", f);
const demo = (f) => path.join(__dirname, "demo-assets", f);
const box = (left, top, right, bottom) => ({ left, top, width: right - left, height: bottom - top });

(async () => {
  // logo (already transparent)
  // The artwork's transparent area carries faint noise (alpha 1–20) that shows as a box on light
  // backgrounds, so drop near-transparent pixels before trimming.
  const logo = async (r, out, width) => {
    const { data, info } = await sharp(src(3)).extract(r).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 3; i < data.length; i += 4) if (data[i] < 28) data[i - 3] = data[i - 2] = data[i - 1] = data[i] = 0;
    const clean = await sharp(data, { raw: info }).png().toBuffer();
    await sharp(clean).trim({ threshold: 1 }).resize({ width }).webp({ quality: 92, alphaQuality: 100 }).toFile(pub(out));
  };
  await logo(box(90, 190, 530, 638), "brand/okaz-mark.webp", 320);
  await logo(box(90, 190, 1470, 630), "brand/okaz-logo.webp", 760);
  await logo(box(90, 190, 1470, 760), "brand/okaz-logo-tagline.webp", 1000);

  // hero / banner art from the mockups (text areas excluded — text is rendered live)
  const art = (n, r, out, width, q = 84) => sharp(src(n)).extract(r).resize({ width, kernel: "lanczos3" }).sharpen({ sigma: 0.5 }).webp({ quality: q }).toFile(pub(out));
  await art(1, box(0, 84, 975, 398), "brand/hero-tripoli.webp", 1460);
  await art(2, box(335, 92, 990, 312), "brand/banner-explore.webp", 1100);
  await art(1, box(68, 715, 348, 937), "brand/circle-handshake.webp", 560);

  // demo product photos (used by the demo seed only)
  const photo = (n, r, out) => sharp(src(n)).extract(r).resize({ width: 900, kernel: "lanczos3" }).sharpen({ sigma: 0.6 }).webp({ quality: 86 }).toFile(demo(out));
  await photo(1, box(977, 805, 1185, 935), "iphone.webp");
  await photo(1, box(1395, 805, 1603, 937), "sofa.webp");
  await photo(1, box(693, 805, 950, 937), "car.webp");
  await photo(2, box(301, 472, 580, 582), "ps5.webp");
  await photo(2, box(605, 472, 884, 582), "sofa-grey.webp");
  await photo(2, box(1214, 472, 1495, 582), "washer.webp");
  await photo(2, box(605, 803, 884, 893), "ac.webp");
  await photo(2, box(909, 803, 1188, 893), "tools.webp");
  await photo(2, box(1214, 803, 1495, 893), "dining-table.webp");

  // PWA / favicon icons: logo mark on an ivory rounded tile
  const mark = (size) => sharp(pub("brand/okaz-mark.webp")).resize({ width: size, height: size, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
  const tile = async (size, pad, bg, rounded, out) => {
    const r = rounded ? Math.round(size * 0.22) : 0;
    const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="${bg}"/></svg>`);
    const inner = size - pad * 2;
    await sharp(base).composite([{ input: await mark(inner), top: pad, left: pad }]).png().toFile(pub(out));
  };
  await tile(192, 18, "#F7F4EA", true, "icons/icon-192.png");
  await tile(512, 48, "#F7F4EA", true, "icons/icon-512.png");
  await tile(512, 96, "#F7F4EA", false, "icons/maskable-512.png");
  await tile(180, 16, "#F7F4EA", false, "icons/apple-touch-icon.png");
  await tile(64, 4, "#F7F4EA", true, "icons/favicon-64.png");
  console.log("assets extracted");
})().catch((e) => { console.error(e); process.exit(1); });
