#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest=${1:?出力先を指定してください}
mkdir "$dest"
cp services/login/{package.json,package-lock.json} functions/lib/{login.js,discord.js} "$dest/"
touch "$dest/.gcloudignore"
node - <<'JS'
const dependencies = require("./services/login/package.json").dependencies;
for (const name of ["firebase-admin", "firebase-functions"]) {
  if (dependencies[name] !== require("./functions/node_modules/" + name + "/package.json").version)
    throw Error("services/login の SDK バージョンを確認してください");
}
JS
