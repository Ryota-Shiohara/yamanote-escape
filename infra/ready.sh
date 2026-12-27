#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  functions) source_dir=services/owntracks ;;
  hosting) source_dir=apps/web ;;
  *) exit 1 ;;
esac
if [[ ! -s "$source_dir/package.json" || "$(realpath "$source_dir")" != "$PWD/$source_dir" ]]; then
  echo "本番用の $source_dir が未準備です。認証前に停止します。" >&2
  exit 1
fi
if [[ "$1" == hosting ]]; then
  jq -e '.hosting.public == "apps/web/dist" and .hosting.rewrites[0] == {"source":"/api/discord","function":{"functionId":"discordLogin","region":"asia-northeast1"}}' firebase.json >/dev/null
fi
