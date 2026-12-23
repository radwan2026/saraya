const $ = (id) => document.getElementById(id);
const { decimals, currency } = await (await fetch('/api/config')).json();
const money = (v) => `${(v / 10 ** decimals).toFixed(decimals)} ${currency}`;
const when = (iso) => new Date(iso).toLocaleString('ar-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });

async function api(path, body) {
  const res = await fetch(`/api/admin/${path}`, body !== undefined ? { method: 'POST', headers: { 'X-Admin': '1' }, body } : undefined);
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status, data });
  return data;
}

function table(target, heads, rows, empty) {
  if (!rows.length) {
    target.replaceChildren(Object.assign(document.createElement('p'), { textContent: empty }));
    return;
  }
  const t = document.createElement('table');
  const head = t.createTHead().insertRow();
  for (const h of heads) head.append(Object.assign(document.createElement('th'), { textContent: h }));
  const body = t.createTBody();
  for (const r of rows) {
    const tr = body.insertRow();
    for (const c of r) tr.insertCell().append(c);
  }
  target.replaceChildren(t);
}

async function refresh() {
  const s = await api('stats');
  $('summary').textContent = s.updatedAt
    ? `${s.products} منتج، ${s.offers} في صفحة العروض، آخر تحديث ${when(s.updatedAt)}` : 'لم تُستورد الأسعار بعد';
  const max = Math.max(1, ...s.week.map((d) => d.count));
  $('week').replaceChildren(...s.week.map((d) => {
    const li = document.createElement('li'), box = document.createElement('div'), bar = document.createElement('i');
    bar.style.height = `${(d.count / max) * 65}px`;
    box.append(String(d.count), bar);
    li.append(box, new Date(`${d.date}T12:00`).toLocaleDateString('ar', { weekday: 'long' }));
    return li;
  }));
  table($('missing'), ['الباركود', 'مرات المسح', 'آخر مرة'], s.missing.map((m) => [m.code, String(m.count), when(m.lastAt)]),
    'كل ما مسحه المتسوقون له سعر.');
  table($('top'), ['المنتج', 'مرات المسح'], s.top.map((p) => [p.name, String(p.count)]), 'لم يمسح أحد منتجًا بعد.');
  table($('reports'), ['المنتج', 'سعر الرف', 'سعر المنظومة', 'الوقت', ''], s.reports.map((r) => {
    const done = Object.assign(document.createElement('button'), { className: 'btn', textContent: 'تم الحل' });
    done.onclick = async () => {
      done.disabled = true;
      await api(`reports/${r.id}/resolve`, '').catch((e) => alert(e.message));
      refresh();
    };
    return [r.name, money(r.shelfPrice), money(r.systemPrice), when(r.at), done];
  }), 'لا توجد بلاغات مفتوحة.');
}

function showImport(message, d = {}) {
  const issues = [...(d.errors ?? []).map((e) => ({ ...e, kind: 'لم يُستورد' })), ...(d.warnings ?? []).map((w) => ({ ...w, kind: 'تنبيه' }))];
  const ul = document.createElement('ul');
  ul.className = 'issues';
  for (const i of issues) ul.append(Object.assign(document.createElement('li'), { textContent: `السطر ${i.line} (${i.kind}): ${i.message}` }));
  $('import-result').replaceChildren(Object.assign(document.createElement('p'), { textContent: message }), issues.length ? ul : '');
}

$('import').onsubmit = async (e) => {
  e.preventDefault();
  const [file] = $('file').files;
  const send = async (force) => {
    const r = await api(`import${force ? '?force=1' : ''}`, file);
    showImport(`استُورد ${r.imported} منتج. صفوف مرفوضة: ${r.errorCount}، تنبيهات: ${r.warningCount}.`, r);
    await refresh();
  };
  const fail = (err) => showImport(err.data ? err.message : 'تعذّر رفع الملف. حاول مرة أخرى.', err.data);
  try {
    await send(false);
  } catch (err) {
    if (err.status === 409 && confirm(`${err.message}. هل تريد استبدال الأسعار بهذا الملف؟`)) await send(true).catch(fail);
    else fail(err);
  }
};

await refresh();
const qr = await api('qr');
$('qr').innerHTML = qr.svg;
$('qr-url').textContent = qr.url;
