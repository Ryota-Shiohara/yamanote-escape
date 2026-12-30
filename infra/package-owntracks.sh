#!/usr/bin/env bash
# 空のディレクトリに受信関数の実行に必要なファイルだけを揃える。
set -euo pipefail
cd "$(dirname "$0")/.."
dest=${1:?出力先を指定してください}
mkdir "$dest"
cp services/owntracks/{index.js,alerts.mjs,session.js,package.json,package-lock.json} \
  functions/src/receive.ts "$dest/"
# gcloud による除外ルールの自動生成を止める。
touch "$dest/.gcloudignore"
for file in alerts.mjs index.js session.js package.json package-lock.json receive.ts; do
  test -s "$dest/$file"
done
