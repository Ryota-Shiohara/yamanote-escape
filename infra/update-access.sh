#!/usr/bin/env bash
# 初期構築済みの管理用 state だけを使用する。
set -euo pipefail
umask 077
cd "$(dirname "$0")"
fail() { echo "$1" >&2; exit 1; }
source ./terraform-cli.sh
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
tf show -json "$plan/access.tfplan" | jq -e '
  [.resource_changes[] | select(.change.actions != ["no-op"])] |
  all(.[]; .change.actions == ["create"] and
    (.address | IN("google_project_iam_custom_role.rules",
      "google_service_account.publisher[\"rules\"]",
      "google_project_iam_member.publisher[\"rules\"]",
      "google_iam_workload_identity_pool.publisher[\"rules\"]",
      "google_iam_workload_identity_pool_provider.publisher[\"rules\"]",
      "google_service_account_iam_member.publisher[\"rules\"]")))
' >/dev/null || fail "Rules 以外の変更を検出したため中断しました"
read -r -p '上記の追加を承認する場合だけ deploy-rules と入力 > ' answer
[[ "$answer" == deploy-rules ]] || exit 1
tf apply "$plan/access.tfplan"
