// نقطة تشغيل الواجهة في cPanel (Setup Node.js App).
// المكتبات داخل build لأن الاستضافة تحجز اسم node_modules في هذا المجلد لنفسها، ولا حاجة إلى npm install.
if (Number(process.versions.node.split(".")[0]) < 20) throw new Error("Node.js 20.9 or newer is required");
if (!process.env.API_URL) throw new Error("Set API_URL to the site address, e.g. https://example.com");
process.env.NODE_ENV = "production";
require("./build/server.js");
