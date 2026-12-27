#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest=${1:?出力先を指定してください}
mkdir "$dest"
# ログイン関数と同じ SDK と lock を使用し、実行コードは分離する。
cp services/login/package-lock.json functions/lib/{discord.js,roster.js} "$dest/"
jq '.main = "roster.js"' services/login/package.json > "$dest/package.json"
touch "$dest/.gcloudignore"
