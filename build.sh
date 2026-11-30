#!/bin/sh
# Збирає публічні файли сайту в dist/ для Cloudflare Pages (functions/ підхоплюється окремо)
set -e
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist
cp index.html admin.html login.html dist/
cp -R img data dist/
