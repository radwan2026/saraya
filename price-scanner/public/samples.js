const res = await fetch('/api/samples');
const data = await res.json();
const root = document.getElementById('samples');
if (!res.ok) root.textContent = data.error;
else for (const s of data) {
  const card = Object.assign(document.createElement('section'), { className: 'panel' });
  const title = Object.assign(document.createElement('h2'), { textContent: s.name });
  const code = document.createElement('div');
  code.innerHTML = s.svg;
  card.append(title, code);
  root.append(card);
}
