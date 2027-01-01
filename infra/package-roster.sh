#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest=${1:?出力先を指定してください}
mkdir "$dest"
# ログイン関数と同じ SDK と lock を使用し、実行コードは分離する。
cp services/login/package-lock.json functions/lib/{bot-settings.js,capture.js,demos.js,field.js,fieldData.js,discord.js,discord-embed.js,game.js,live-gps.js,log-up-photo.js,log-up-state.js,log-up.js,mission-store.js,missions.js,notices.js,profiles.js,result-store.js,results.js,rooms.js,roster.js,roster-entry.js,simulation.js,solo.js,stations.js,teams.js,visibility.js} "$dest/"
jq '.main = "roster-entry.js"' services/login/package.json > "$dest/package.json"
touch "$dest/.gcloudignore"
