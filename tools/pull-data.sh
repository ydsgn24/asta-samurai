#!/bin/sh
# Скачує ЖИВІ дані сайту з Cloudflare KV у data/courses.js (робити ПЕРЕД будь-якими змінами текстів/посилань)
set -e
cd "$(dirname "$0")/.."
TMP=$(mktemp)
if ${WRANGLER:-npx wrangler} kv key get site_data --binding SITE_KV --remote > "$TMP" 2>/dev/null && [ -s "$TMP" ] && head -c 1 "$TMP" | grep -q '{'; then
  python3 - "$TMP" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
open("data/courses.js", "w").write("/* Дані сайту «Шляхи Самурая». Редагуйте через admin.html */\nwindow.SITE_DATA = " + json.dumps(d, ensure_ascii=False, indent=1) + ";\n")
print("✓ data/courses.js оновлено з живого сайту")
PY
else
  echo "У KV ще немає збережених даних — сайт використовує data/courses.js як є."
fi
rm -f "$TMP"
