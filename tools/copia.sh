#!/usr/bin/env bash
# Prepara in dist/copia/ una copia dell'app (scout + foglio gara + tabellino post gara) con il codice offuscato, da far girare fuori dalla
# squadra. L'app di squadra (GitHub Pages) resta com'è. Prima volta: (cd tools && npm ci)
set -euo pipefail
cd "$(dirname "$0")/.."
python3 foglio/build.py >/dev/null
python3 tabellino/build.py >/dev/null
rm -rf dist/copia && mkdir -p dist/copia/foglio dist/copia/tabellino
cp -r icons fonts manifest.webmanifest sw.js dist/copia/
cp -r foglio/lib dist/copia/foglio/
cp -r tabellino/lib dist/copia/tabellino/
node tools/obf.mjs index.html dist/copia/index.html
node tools/obf.mjs foglio/index.html dist/copia/foglio/index.html
node tools/obf.mjs tabellino/index.html dist/copia/tabellino/index.html
echo "Copia pronta in dist/copia/ (da pubblicare su un sito statico, non nel repo)."
