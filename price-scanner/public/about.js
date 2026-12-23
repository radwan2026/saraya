const { contactWhatsapp } = await (await fetch('/api/config')).json();
if (contactWhatsapp) {
  const text = encodeURIComponent('مرحبًا، أريد تشغيل سعّرلي في سوقي.');
  for (const a of document.querySelectorAll('[data-contact]')) {
    a.href = `https://wa.me/${String(contactWhatsapp).replace(/\D/g, '')}?text=${text}`;
    a.hidden = false;
  }
}
