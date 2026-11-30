#!/bin/sh
# Відправляє data/courses.js у Cloudflare KV — зміни одразу видно на сайті
set -e
cd "$(dirname "$0")/.."
TMP=$(mktemp)
python3 - "$TMP" <<'PY'
import json, sys
s = open("data/courses.js").read()
d = json.loads(s[s.index("=") + 1:].strip().rstrip(";"))
assert isinstance(d.get("courses"), list) and "bundle" in d, "некоректні дані"
json.dump(d, open(sys.argv[1], "w"), ensure_ascii=False)
print(f"перевірено: {len(d['courses'])} Шляхів, бандл {d['bundle']['price']} €")
PY
${WRANGLER:-npx wrangler} kv key put site_data --path "$TMP" --binding SITE_KV --remote
rm -f "$TMP"
echo "✓ дані на сайті оновлено"
