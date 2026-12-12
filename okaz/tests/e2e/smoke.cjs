/**
 * Browser smoke test against a running server (default http://localhost:3000, seeded demo data).
 *   BASE_URL=https://staging.example npm run test:e2e
 * Checks: public pages render without console errors, login works for each role,
 * staff-only pages are hidden from regular users, REST API auth works.
 */
const { chromium } = require("playwright");
const BASE = process.env.BASE_URL || "http://localhost:3000";
const PASS = process.env.DEMO_PASSWORD || "Okaz@2026";
let failures = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) failures++; };

async function login(browser, phone) {
  const ctx = await browser.newContext({ locale: "ar-LY" });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("#phone", phone);
  await p.fill("#password", PASS);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15000 }), p.click("button[type=submit]")]);
  return { ctx, p };
}

async function visit(p, path, errs) {
  const res = await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  return res ? res.status() : 0;
}

(async () => {
  const browser = await chromium.launch();
  // public pages
  const ctx = await browser.newContext({ locale: "ar-LY" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  for (const path of ["/", "/explore", "/explore?q=ثلاجة", "/stores", "/stores/alnoor-store", "/how-it-works", "/pricing", "/terms", "/privacy", "/prohibited", "/support", "/about", "/login", "/register"]) {
    ok((await visit(p, path)) === 200, `GET ${path}`);
  }
  await p.goto(`${BASE}/explore`);
  const firstProduct = await p.locator('a[href^="/products/"]').first().getAttribute("href");
  ok(!!firstProduct && (await visit(p, firstProduct)) === 200, `product page ${firstProduct}`);
  ok((await visit(p, "/products/00000000-0000-0000-0000-000000000000")) === 404, "unknown product → 404");
  ok((await visit(p, "/dashboard")) === 200 && p.url().includes("/login"), "dashboard redirects guests to login");
  ok(errs.length === 0, `no page errors on public pages ${errs.slice(0, 2).join(" | ")}`);

  // regular user
  const u = await login(browser, "0911111111");
  ok(u.p.url() !== `${BASE}/login`, "individual user can log in");
  for (const path of ["/dashboard", "/dashboard/listings", "/dashboard/offers", "/dashboard/transactions", "/messages", "/circles", "/notifications", "/products/new", "/dashboard/store", "/dashboard/billing", "/dashboard/settings"]) {
    ok((await visit(u.p, path)) === 200, `user GET ${path}`);
  }
  ok((await visit(u.p, "/admin")) === 404, "regular user gets 404 on /admin");
  ok((await visit(u.p, "/admin/users")) === 404, "regular user gets 404 on /admin/users");

  // admin (not super): no access to staff/settings/audit
  const a = await login(browser, "0910000002");
  for (const path of ["/admin", "/admin/users", "/admin/products", "/admin/reports", "/admin/payments", "/admin/transactions", "/admin/analytics"]) ok((await visit(a.p, path)) === 200, `admin GET ${path}`);
  for (const path of ["/admin/staff", "/admin/settings", "/admin/audit"]) ok((await visit(a.p, path)) === 404, `admin denied ${path}`);

  // super admin: everything
  const s = await login(browser, "0910000001");
  for (const path of ["/admin", "/admin/users", "/admin/businesses", "/admin/products", "/admin/categories", "/admin/offers", "/admin/transactions", "/admin/circles", "/admin/reports", "/admin/plans", "/admin/ads", "/admin/payments", "/admin/cities", "/admin/analytics", "/admin/staff", "/admin/audit", "/admin/settings"]) {
    ok((await visit(s.p, path)) === 200, `super GET ${path}`);
  }

  // REST API
  const health = await (await fetch(`${BASE}/api/v1/health`)).json();
  ok(health.status === "ok", "API health");
  const unauth = await fetch(`${BASE}/api/v1/auth/me`);
  ok(unauth.status === 401, "API /me without token → 401");
  const loginRes = await (await fetch(`${BASE}/api/v1/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: "0922222222", password: PASS }) })).json();
  ok(!!loginRes.data?.token, "API login returns a bearer token");
  const me = await (await fetch(`${BASE}/api/v1/auth/me`, { headers: { authorization: `Bearer ${loginRes.data?.token}` } })).json();
  ok(me.data?.phone === "+218922222222", "API /me with bearer token");
  const list = await (await fetch(`${BASE}/api/v1/products?q=${encodeURIComponent("كنب")}`)).json();
  ok(Array.isArray(list.data?.items) && list.data.items.length > 0, "API product search");
  const csrf = await fetch(`${BASE}/api/v1/notifications`, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
  ok(csrf.status === 403, "cross-origin cookie POST blocked (CSRF)");

  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
