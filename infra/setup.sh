#!/usr/bin/env bash
# Cloud Shell で実行。中断後も同じ場所から再開する。
set -euo pipefail
umask 077
cd "$(dirname "$0")"
project=yamanote-escape
bucket=yamanote-escape-tfstate
work="$HOME/.yamanote-bootstrap"
export TF_IN_AUTOMATION=1
fail() { echo "$1" >&2; exit 1; }
[[ "$(gcloud config get-value project)" == "$project" ]] || fail "対象を yamanote-escape に切り替えてください"
number=$(gcloud projects describe "$project" --format='value(projectNumber)')
[[ "$number" =~ ^[0-9]+$ ]] || fail "プロジェクト番号を確認できません"
echo "対象 $project ($number) / $bucket / us-west1"
gcloud auth list --filter=status:ACTIVE --format='value(account)'
read -r -p 'アカウントと対象を確認し、続行する場合は yamanote-escape と入力 > ' answer
[[ "$answer" == "$project" ]] || exit 1
command -v jq >/dev/null || fail "jq が必要です"
source ./terraform-cli.sh
select_terraform
# 旧版で案内だけが実行され、設定3ファイルだけが残ったケースに限定する。
if [[ -f "$work/backend.tf" && ! -e "$work/.terraform" ]] &&
   [[ $(find "$work" -mindepth 1 -maxdepth 1 | wc -l) -eq 3 ]] &&
   cmp -s bootstrap/main.tf "$work/main.tf" &&
   cmp -s bootstrap/backend.tf "$work/backend.tf" &&
   cmp -s bootstrap/.terraform.lock.hcl "$work/.terraform.lock.hcl"; then
  if message=$(gcloud storage buckets describe "gs://$bucket" 2>&1) ||
     ! grep -Eq 'not found: 404|HTTPError 404' <<< "$message"; then
    fail "バケットの未作成を確認できません。既存の作業場所を保持して停止します"
  fi
  backup=$(mktemp -d "$HOME/.yamanote-incomplete.XXXXXXXX")
  mv "$work" "$backup/original"
  echo "未初期化の設定を $backup に退避しました"
fi
mkdir -p "$work"
tf() { "$terraform_bin" -chdir="$work" "$@"; }
# 先にバケットだけをローカルstateで作る。既存バケットを初回作成扱いしない。
if [[ ! -e "$work/backend.tf" ]]; then
  if [[ ! -s "$work/terraform.tfstate" ]] && gcloud storage buckets describe "gs://$bucket" >/dev/null 2>&1; then
    fail "既存バケットを検出しました。初期化済みの場合は infra/bootstrap で管理してください"
  fi
  cp bootstrap/main.tf bootstrap/.terraform.lock.hcl "$work/"
  tf init -lockfile=readonly
  tf apply
  tf state list | grep -Fx google_storage_bucket.state >/dev/null
fi
owner=$(gcloud storage buckets describe "gs://$bucket" --format='value(projectNumber)' --raw)
[[ "$owner" == "$number" ]] || fail "バケットの所有プロジェクトを確認できません"
if [[ ! -e "$work/backend.tf" ]]; then
  cp bootstrap/backend.tf "$work/"
fi
# Terraform 自身の対話確認を残す。移行先に既存データがある場合は上書きしない。
tf init -migrate-state -lockfile=readonly
tf state show google_storage_bucket.state >/dev/null
tf state show google_project_service.storage >/dev/null
# 初回構築時には DB がないため TTL 等は扱わない。後から作った資源の削除を防ぐ。
managed=$(tf state list)
if grep -Eq 'trial_expiry|receiver|google_service_account.build|google_service_account_iam_member.build|build_source|build_log|invoke_services|artifact_registry' <<< "$managed"; then
  fail "実機検証環境は初期化済みです。infra/update-access.sh functions を使用してください"
fi
cp bootstrap/github.tf bootstrap/deploy.tf "$work/"
tf apply
tf output -raw provider_name
echo
echo "GitHub Actions の project_number に入力する番号は $number です。"
echo "移行後のローカルバックアップは $work にあります。復旧確認後に安全に処分してください。"
