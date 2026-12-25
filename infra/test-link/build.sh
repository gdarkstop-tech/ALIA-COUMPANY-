#!/usr/bin/env bash
# Builds the temporary test link (docs/operations/TEST_LINK_HOSTING.md) as one archive for Node.js hosting:
# server.mjs (gate + API in one file, nothing to install) and site/ (the app for the browser).
#
#   infra/test-link/build.sh https://<address> <output folder>
#
# The archive holds no secret: settings live in dmw-test-link.conf, outside the deployed folder.
set -euo pipefail
ADDRESS="${1:?the https:// address of the test link}"; OUT="${2:?output folder}"
[[ "$ADDRESS" =~ ^https://[a-z0-9.-]+$ ]] || { echo "The address must look like https://example.com" >&2; exit 1; }
cd "$(dirname "$0")/../.."
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"; rm -rf "$OUT/app" "$OUT/app.zip"; mkdir -p "$OUT/app"

(cd apps/mobile && CI=1 EXPO_NO_TELEMETRY=1 NODE_ENV=production APP_VARIANT=preview EXPO_PUBLIC_API_URL="$ADDRESS" \
  npx expo export --platform web --output-dir "$OUT/app/site" >"$OUT/site.log" 2>&1) || { tail -30 "$OUT/site.log" >&2; exit 1; }
find "$OUT/app/site" -type f \( -name '*.js' -o -name '*.html' -o -name '*.css' -o -name '*.json' -o -name '*.ttf' -o -name '*.svg' \) -exec gzip -9kn {} +

# pg-native is an optional add-on that is not used; Better Auth and others read NODE_ENV while loading.
node_modules/.bin/esbuild apps/api/src/test-link/main.ts --bundle --platform=node --target=node22 --format=esm --minify-syntax --legal-comments=none \
  --define:process.env.NODE_ENV='"production"' --external:pg-native --log-level=warning --outfile="$OUT/app/server.mjs" \
  --banner:js="import{createRequire as __cr}from'node:module';import{fileURLToPath as __fu}from'node:url';import{dirname as __dn}from'node:path';const require=__cr(import.meta.url);const __filename=__fu(import.meta.url);const __dirname=__dn(__filename);"
printf '{ "name": "dress-my-wound-test-link", "version": "1.0.0", "private": true, "type": "module", "main": "server.mjs", "engines": { "node": ">=22" } }\n' > "$OUT/app/package.json"
(cd "$OUT/app" && zip -qr "$OUT/app.zip" .)
echo "✓ $OUT/app.zip ($(du -h "$OUT/app.zip" | cut -f1))"
