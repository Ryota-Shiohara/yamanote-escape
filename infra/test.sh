#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
plan='{"resource_changes":[{"address":"google_firestore_database.default","change":{"actions":["create"],"after":{"project":"yamanote-escape","location_id":"asia-northeast1","name":"(default)","type":"FIRESTORE_NATIVE","database_edition":"STANDARD","delete_protection_state":"DELETE_PROTECTION_ENABLED"}}}]}'
check() { jq -er -f check-plan.jq; }
[[ $(check <<< "$plan") == create ]]
[[ $(check <<< '{"resource_changes":[]}') == unchanged ]]
for edit in '.resource_changes[0].change.actions=["delete","create"]' \
  '.resource_changes[0].change.actions=["update"]' \
  '.resource_changes[0].change.after.location_id="us-west1"' \
  '.resource_changes[0].change.after.project="other"' \
  '.resource_changes += .resource_changes'; do
  if jq "$edit" <<< "$plan" | check 2>/dev/null; then exit 1; fi
done

# Cloud Shell の代わりに隔離した HOME と偽の CLI で順序と中断を確認する。
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp" PATH="$tmp:$PATH"
cat > "$tmp/gcloud" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
  config) echo "${PROJECT:-yamanote-escape}" ;;
  projects) echo 123 ;;
  storage) [[ -f "$HOME/created" ]] || exit 1; echo "${OWNER:-123}" ;;
esac
MOCK
cat > "$tmp/terraform" <<'MOCK'
#!/usr/bin/env bash
set -eu
cd "${1#-chdir=}"
case "$2" in
  apply)
    if [[ -f github.tf ]]; then
      test -f "$HOME/migrated"
      touch "$HOME/iam"
    else
      touch "$HOME/created"
    fi ;;
  init) if [[ -f backend.tf ]]; then touch "$HOME/migrated"; fi ;;
esac
MOCK
chmod +x "$tmp/gcloud" "$tmp/terraform"
if PROJECT=other bash setup.sh <<< yamanote-escape; then exit 1; fi
if bash setup.sh <<< no; then exit 1; fi
[[ ! -e "$tmp/created" ]]
if OWNER=456 bash setup.sh <<< yamanote-escape; then exit 1; fi
[[ ! -e "$tmp/migrated" ]]
bash setup.sh <<< yamanote-escape
[[ -e "$tmp/iam" ]]
