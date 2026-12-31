#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest=${1:?出力先を指定してください}
mkdir -p "$dest/scripts" "$dest/services/timetable" "$dest/apps/web/src" "$dest/apps/web/public/data" "$dest/functions/src"
cp services/timetable/index.cjs "$dest/"
cp services/timetable/update.mjs "$dest/services/timetable/"
cp services/login/package-lock.json "$dest/"
jq '.name = "@yamanote/timetable" | .main = "index.cjs"' services/login/package.json > "$dest/package.json"
cp scripts/build-timetable.mjs "$dest/scripts/"
cp apps/web/src/{timetableConvert.ts,railJourney.ts,railStyle.ts} "$dest/apps/web/src/"
cp apps/web/public/data/{rail-timetable.json,LICENSE-timetable.txt} "$dest/apps/web/public/data/"
cp functions/src/stations.ts "$dest/functions/src/"
touch "$dest/.gcloudignore"
