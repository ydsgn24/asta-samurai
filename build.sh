#!/bin/sh
# Збирає публічні файли сайту в dist/ для Cloudflare Pages (functions/ підхоплюється окремо)
set -e
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist
cp index.html admin.html login.html robots.txt sitemap.xml _headers favicon.svg favicon-32.png apple-touch-icon.png dist/
cp -R img data fonts dist/
