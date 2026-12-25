const $ = (id) => document.getElementById(id);
const BASE = /^\/s\/[a-z0-9-]+/.exec(location.pathname)[0];
fetch(`${BASE}/api/config`).then((r) => r.json()).then((c) => { $('name').textContent = `إدارة ${c.storeName}`; document.title = `${c.storeName} | سعّرلي`; }, () => {});
$('login').onsubmit = async (e) => {
  e.preventDefault();
  const button = e.target.querySelector('button');
  button.disabled = true;
  $('error').textContent = '';
  try {
    const res = await fetch(`${BASE}/api/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin': '1' }, body: JSON.stringify({ password: $('password').value.trim() }),
    });
    if (res.ok) return location.reload();
    $('error').textContent = (await res.json()).error;
  } catch {
    $('error').textContent = 'تعذّر الاتصال. تأكد من الإنترنت ثم حاول مرة أخرى.';
  }
  button.disabled = false;
};
