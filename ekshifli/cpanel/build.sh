#!/usr/bin/env bash
# يبني حزمتي cPanel في cpanel/dist: الخادم والواجهة
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=$PWD/cpanel/dist
rm -rf "$OUT" && mkdir -p "$OUT/ekshifli-api" "$OUT/ekshifli-web/build"
cp -r api/app api/migrations api/alembic.ini cpanel/api/. "$OUT/ekshifli-api/"
find "$OUT/ekshifli-api" -name __pycache__ -prune -exec rm -rf {} +
(cd web && npm run build)
cp -r web/.next/standalone/. "$OUT/ekshifli-web/build/"
mkdir -p "$OUT/ekshifli-web/build/.next"
cp -r web/.next/static "$OUT/ekshifli-web/build/.next/"
cp -r web/public "$OUT/ekshifli-web/build/"
# الواجهة لا تستخدم معالجة الصور في Next، ومكتبة sharp هي أغلب حجم الحزمة
rm -rf "$OUT/ekshifli-web/build/node_modules/sharp" "$OUT/ekshifli-web/build/node_modules/@img"
cp cpanel/web/* "$OUT/ekshifli-web/"
(cd "$OUT" && zip -qry ekshifli-api.zip ekshifli-api && zip -qry ekshifli-web.zip ekshifli-web)
ls -lh "$OUT"/*.zip
