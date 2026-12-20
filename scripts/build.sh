#!/bin/sh
# Packages the extension into one zip accepted by both the Chrome Web Store and Firefox Add-ons (AMO).
# No build step: the zip contains the source files as they are.
set -eu
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
OUT="dist/typeforsave-$VERSION.zip"
rm -rf dist/ext "$OUT"
mkdir -p dist/ext
cp -R manifest.json core.js core.css youtube.js youtube.css instagram.js instagram.css _locales icons LICENSE dist/ext/
( cd dist/ext && find . -name .DS_Store -delete && zip -qr -X "../typeforsave-$VERSION.zip" . )
echo "$OUT"
unzip -l "$OUT"
