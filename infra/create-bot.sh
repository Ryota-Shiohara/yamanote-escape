#!/usr/bin/env bash
# 初回の停止状態のWorker Poolと、そのプールだけを操作するIAMを作る。
set -euo pipefail
umask 077
cd "$(dirname "$0")"
fail() { echo "$1" >&2; exit 1; }
source ./terraform-cli.sh
[[ ${1:-} =~ ^sha256:[a-f0-9]{64}$ ]] || fail "publish のダイジェストを指定してください"
[[ $(gcloud config get-value project) == yamanote-escape ]] || fail "対象プロジェクトが違います"
[[ $(gcloud storage buckets describe gs://yamanote-escape-tfstate --raw --format='value(projectNumber)') == 329501088756 ]] || fail "バケット所有者が違います"
select_terraform
tf() { "$terraform_bin" -chdir=bot "$@"; }
tf init -input=false -lockfile=readonly
[[ $(tf workspace show) == default ]] || fail "default 以外は対象外です"
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
tf plan -input=false -var="digest=$1" -out="$dir/create.tfplan" > /dev/null
tf show -json "$dir/create.tfplan" | jq -e --arg digest "$1" '
  [.resource_changes[] | select(.change.actions != ["no-op"])] as $changes |
  ($changes | length) == 2 and
  all($changes[]; .change.actions == ["create"]) and
  any($changes[]; .address == "google_cloud_run_v2_worker_pool.bot" and
    (.change.after | .name == "discord-bot" and .location == "asia-northeast1" and
     .scaling[0].manual_instance_count == 0 and
     .template[0].service_account == "discord-bot@yamanote-escape.iam.gserviceaccount.com" and
     .template[0].containers[0].image == ("asia-northeast1-docker.pkg.dev/yamanote-escape/discord-bot/bot@" + $digest))) and
  any($changes[]; .address == "google_cloud_run_v2_worker_pool_iam_member.publisher" and
    (.change.after | .role == "projects/yamanote-escape/roles/yamanoteBotOperator" and
     .member == "serviceAccount:github-bot@yamanote-escape.iam.gserviceaccount.com"))
' >/dev/null || fail "初回作成の範囲外です。差分を確認してください"
echo "yamanote-escape / asia-northeast1 / discord-bot を0台で新設。実行SA discord-bot。イメージ $1"
echo "github-bot に同プールの yamanoteBotOperator を付与。追加2件、変更・削除なし。"
read -r -p "承認する場合だけ create-bot と入力 > " answer
[[ "$answer" == create-bot ]] || exit 1
tf apply -input=false "$dir/create.tfplan"
