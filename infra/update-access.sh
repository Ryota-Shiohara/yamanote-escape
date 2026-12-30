#!/usr/bin/env bash
# 初期構築済みの管理用 state だけを使用する。
set -euo pipefail
umask 077
cd "$(dirname "$0")"
fail() { echo "$1" >&2; exit 1; }
source ./terraform-cli.sh
target=${1:-rules}
[[ "$target" == cd || "$target" == rules || "$target" == functions || "$target" == discord || "$target" == web || "$target" == roster || "$target" == bot ]] || fail "反映対象を確認してください"
[[ $(gcloud config get-value project) == yamanote-escape ]] || fail "対象プロジェクトが違います"
owner=$(gcloud storage buckets describe gs://yamanote-escape-tfstate --raw --format='value(projectNumber)')
[[ "$owner" == 329501088756 ]] || fail "バケットの所有者が違います"
gcloud auth list --filter=status:ACTIVE --format='value(account)'
select_terraform
tf() { "$terraform_bin" -chdir=bootstrap "$@"; }
tf init -input=false -lockfile=readonly
tf state show google_iam_workload_identity_pool_provider.github >/dev/null
plan=$(mktemp -d)
trap 'rm -rf "$plan"' EXIT
tf plan -input=false -out="$plan/access.tfplan"
# 既存IAMやバケットの変更を含む計画は管理者が別途調査する。
filter=access.jq
if [[ "$target" == cd ]]; then filter=release-access.jq; fi
tf show -json "$plan/access.tfplan" | jq -e --arg target "$target" -f "$filter" >/dev/null ||
  fail "許可範囲外の差分があるため中断しました"
read -r -p "上記の変更を承認する場合だけ deploy-$target と入力 > " answer
[[ "$answer" == "deploy-$target" ]] || exit 1
tf apply "$plan/access.tfplan"
