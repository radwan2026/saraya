// نقطة التشغيل على الاستضافة (cPanel وPassenger)، لأنها تحمّل الملف بـ require
process.env.HOSTED ??= '1';
import('./server.js').catch((e) => {
  console.error(e);
  process.exit(1);
});
