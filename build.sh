#!/bin/sh
# Bundle src/main.js + lib/ into a single plugin main.js and pack .iinaplgz
set -e
cd "$(dirname "$0")"
rm -rf dist/iina-libretv && mkdir -p dist/iina-libretv
npx -y esbuild src/main.js --bundle --format=iife --target=es2020 \
  --outfile=dist/iina-libretv/main.js
cp plugin/Info.json plugin/sidebar.html plugin/pref.html README.md LICENSE NOTICE dist/iina-libretv/
cd dist/iina-libretv && zip -q -r ../../iina-libretv-1.0.0.iinaplgz . && cd ../..
ls -l iina-libretv-1.0.0.iinaplgz
