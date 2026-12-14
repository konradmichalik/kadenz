#!/bin/sh
# Set the release number everywhere it is used: the ?v= query on app files,
# the service worker cache name and version.json.
# Usage: scripts/release.sh 11
set -eu
v="${1:?usage: scripts/release.sh <number>}"
cd "$(dirname "$0")/.."
sed -i.bak -E "s/\?v=[0-9]+/?v=$v/g" index.html js/app.js sw.js
sed -i.bak -E "s/kadenz-v[0-9]+/kadenz-v$v/" sw.js
rm -f index.html.bak js/app.js.bak sw.js.bak
printf '{ "version": "%s" }\n' "$v" > version.json
echo "Release $v set in index.html, js/app.js, sw.js and version.json"
