const $ = (id) => document.getElementById(id);
const [qr, config] = await Promise.all(['/api/admin/qr', '/api/config'].map((u) => fetch(u).then((r) => r.json())));
$('qr').innerHTML = qr.svg;
$('store').textContent = config.storeName;
$('warning').hidden = !/^(localhost|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(new URL(qr.url).hostname);
$('print').onclick = () => print();
