"""ينشئ صورة QR تفتح فورم التسجيل.

الاستخدام:
    pip install "qrcode[pil]"
    python make_qr.py "https://script.google.com/macros/s/XXXX/exec"

ينتج ملف registration_qr.png جاهز للطباعة.
"""
import sys

import qrcode

if len(sys.argv) < 2:
    sys.exit('اكتب رابط التطبيق بعد اسم السكربت، مثال:\n  python make_qr.py "https://script.google.com/macros/s/XXXX/exec"')

url = sys.argv[1].strip()
out = sys.argv[2] if len(sys.argv) > 2 else 'registration_qr.png'

qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=20, border=4)
qr.add_data(url)
qr.make(fit=True)
qr.make_image(fill_color='black', back_color='white').save(out)
print('تم إنشاء', out)
