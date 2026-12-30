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
  storage)
    if [[ ! -f "$HOME/created" ]]; then echo "not found: 404" >&2; exit 1; fi
    echo "${OWNER:-123}" ;;
esac
MOCK
cat > "$tmp/terraform" <<'MOCK'
#!/usr/bin/env bash
set -eu
if [[ "$1" == version ]]; then
  if [[ -n "${STUB:-}" ]]; then echo "Follow the instructions to install terraform"; exit 0; fi
  echo '{"terraform_version":"1.13.5"}'
  exit 0
fi
cd "${1#-chdir=}"
case "$2" in
  apply)
    if [[ -f github.tf ]]; then
      test -f "$HOME/migrated"
      touch "$HOME/iam"
    else
      touch "$HOME/created"
      echo mock > terraform.tfstate
    fi ;;
  state) echo google_storage_bucket.state ;;
  init) if [[ -f backend.tf ]]; then touch "$HOME/migrated"; fi ;;
esac
MOCK
chmod +x "$tmp/gcloud" "$tmp/terraform"
if PROJECT=other bash setup.sh <<< yamanote-escape; then exit 1; fi
if bash setup.sh <<< no; then exit 1; fi
[[ ! -e "$tmp/created" ]]
# 旧版で設定だけが残った場合。案内コマンドと不正なダウンロードを拒否する。
work="$tmp/.yamanote-bootstrap"
mkdir "$work"
cp bootstrap/{main.tf,backend.tf,.terraform.lock.hcl} "$work/"
cat > "$tmp/curl" <<'MOCK'
#!/usr/bin/env bash
echo invalid > "${!#}"
touch "$HOME/downloaded"
MOCK
chmod +x "$tmp/curl"
if STUB=yes bash setup.sh <<< yamanote-escape; then exit 1; fi
[[ -f "$tmp/downloaded" && -f "$work/backend.tf" && ! -e "$tmp/created" ]]
# 既存の state が少しでも残っていれば自動退避しない。
echo keep > "$work/terraform.tfstate.backup"
if bash setup.sh <<< yamanote-escape; then exit 1; fi
[[ $(cat "$work/terraform.tfstate.backup") == keep && ! -e "$tmp/created" ]]
mv "$work/terraform.tfstate.backup" "$tmp/saved"
if OWNER=456 bash setup.sh <<< yamanote-escape; then exit 1; fi
[[ -e "$tmp/created" && ! -e "$tmp/migrated" && ! -e "$work/backend.tf" ]]
compgen -G "$tmp/.yamanote-incomplete.*/original/backend.tf" >/dev/null
bash setup.sh <<< yamanote-escape
[[ -e "$tmp/iam" ]]

# 既存環境の更新では Rules の追加だけを許可する。
cat > "$tmp/gcloud" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
  config) echo yamanote-escape ;;
  storage) echo 329501088756 ;;
  auth) echo fixture ;;
esac
MOCK
cat > "$tmp/terraform" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
  version) echo '{"terraform_version":"1.13.5"}'; exit 0 ;;
esac
case "$2" in
  workspace) echo default ;;
  show) echo "$CHANGES" ;;
  apply) touch "$HOME/access-applied" ;;
esac
MOCK
export CHANGES='{"resource_changes":[{"address":"google_service_account.publisher[\"rules\"]","change":{"actions":["create"]}}]}'
if bash update-access.sh <<< cancel; then exit 1; fi
if CHANGES=$(jq '.resource_changes[0].change.actions=["delete","create"]' <<< "$CHANGES") bash update-access.sh <<< deploy-rules; then exit 1; fi
if CHANGES=$(jq '.resource_changes[0].address="google_project_iam_member.database"' <<< "$CHANGES") bash update-access.sh <<< deploy-rules; then exit 1; fi
[[ ! -e "$tmp/access-applied" ]]
bash update-access.sh <<< deploy-rules
[[ -e "$tmp/access-applied" ]]
bash ready.sh functions
bash ready.sh hosting
if bash update-access.sh functions <<< deploy-functions; then exit 1; fi
export CHANGES='{"resource_changes":[{"address":"google_firestore_field.trial_expiry","change":{"actions":["create"]}}]}'
if bash update-access.sh <<< deploy-rules; then exit 1; fi
bash update-access.sh functions <<< deploy-functions
if bash update-access.sh discord <<< deploy-discord; then exit 1; fi
export CHANGES='{"resource_changes":[{"address":"google_secret_manager_secret.discord_client","change":{"actions":["create"]}}]}'
if bash update-access.sh functions <<< deploy-functions; then exit 1; fi
bash update-access.sh discord <<< deploy-discord
if bash update-access.sh web <<< deploy-web; then exit 1; fi
export CHANGES='{"resource_changes":[{"address":"google_service_account.publisher[\"login\"]","change":{"actions":["create"]}}]}'
if bash update-access.sh functions <<< deploy-functions; then exit 1; fi
bash update-access.sh web <<< deploy-web
if bash update-access.sh roster <<< deploy-roster; then exit 1; fi
export CHANGES='{"resource_changes":[{"address":"google_secret_manager_secret.bot","change":{"actions":["create"]}}]}'
if bash update-access.sh web <<< deploy-web; then exit 1; fi
bash update-access.sh roster <<< deploy-roster

if bash update-access.sh bot <<< deploy-bot; then exit 1; fi
export CHANGES='{"resource_changes":[{"address":"google_service_account.bot","change":{"actions":["create"]}}]}'
bash update-access.sh bot <<< deploy-bot
if CHANGES=$(jq '.resource_changes[0].change.actions=["update"]' <<< "$CHANGES") bash update-access.sh bot <<< deploy-bot; then exit 1; fi
digest=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
CHANGES=$(jq -n --arg digest "$digest" '{resource_changes:[
  {address:"google_cloud_run_v2_worker_pool.bot",change:{actions:["create"],after:{
    name:"discord-bot",location:"asia-northeast1",scaling:[{manual_instance_count:0}],
    template:[{service_account:"discord-bot@yamanote-escape.iam.gserviceaccount.com",
      containers:[{image:("asia-northeast1-docker.pkg.dev/yamanote-escape/discord-bot/bot@"+$digest)}]}]}}},
  {address:"google_cloud_run_v2_worker_pool_iam_member.publisher",change:{actions:["create"],after:{
    role:"projects/yamanote-escape/roles/yamanoteBotOperator",member:"serviceAccount:github-bot@yamanote-escape.iam.gserviceaccount.com"}}}
]}')
bash create-bot.sh "$digest" <<< create-bot
for edit in '.resource_changes[0].change.after.scaling[0].manual_instance_count=1' \
  '.resource_changes[1].change.after.role="roles/owner"' '.resource_changes[0].change.actions=["update"]'; do
  if CHANGES=$(jq "$edit" <<< "$CHANGES") bash create-bot.sh "$digest" <<< create-bot; then exit 1; fi
done

# 自動化の初回設定で許可する差分と拒否する差分。
export CHANGES
CHANGES=$(jq -n "$(sed '/^all(/,$d' release-access.jq)"'
  {resource_changes:[["functions","login","roster","hosting","bot"][] as $t |
    {address:"google_iam_workload_identity_pool_provider.publisher[\"\($t)\"]",
     change:{actions:["update"],before:{attribute_condition:condition($t;false)},
       after:{attribute_condition:condition($t;true)}}}]}')
bash update-access.sh cd <<< deploy-cd
for edit in '.resource_changes[0].change.after.attribute_condition="true"' \
  '.resource_changes[0].change.actions=["create"]' \
  '.resource_changes[0].change.after.disabled=true' \
  '.resource_changes[0].address="google_iam_workload_identity_pool_provider.publisher[\"rules\"]"'; do
  if CHANGES=$(jq "$edit" <<< "$CHANGES") bash update-access.sh cd <<< deploy-cd; then exit 1; fi
done
