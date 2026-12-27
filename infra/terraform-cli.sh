# setup.sh から読み込む。Cloud Shell の案内用コマンドは終了コードが 0 の場合もある。
terraform_ready() {
  "$1" version -json 2>/dev/null | jq -es '
    length == 1 and (.[0].terraform_version | test("^1\\.(9|[1-9][0-9]+)\\.[0-9]+$"))
  ' >/dev/null 2>&1
}

select_terraform() {
  local archive=terraform_1.13.5_linux_amd64.zip
  local digest=0dbe3fcc268eb670801af6a6456799d1ae26e72e73797f6c6167e18aafd1fd9a
  local cache="$HOME/.cache/yamanote-escape/terraform-1.13.5"
  terraform_bin=$(type -P terraform || true)
  if [[ -n "$terraform_bin" ]] && terraform_ready "$terraform_bin"; then
    return
  fi
  [[ $(uname -sm) == 'Linux x86_64' ]] || fail "Terraform 1.9 以上の 1.x をインストールしてください"
  mkdir -p "$cache"
  terraform_bin="$cache/terraform"
  if [[ ! -x "$terraform_bin" ]] || ! echo "34e179e4f26fbb683af8a70567ea2154fcccad7c8d4dd120fce1673223cf7253  $terraform_bin" | sha256sum --check --status; then
    echo "Terraform 1.13.5 を公式配布元から取得し、SHA-256 を照合します"
    (
      cd "$cache"
      temp=$(mktemp -d)
      trap 'rm -rf "$temp"' EXIT
      curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
        "https://releases.hashicorp.com/terraform/1.13.5/$archive" -o "$temp/$archive"
      echo "$digest  $temp/$archive" | sha256sum --check --status || fail "Terraform のチェックサムが一致しません"
      unzip -q "$temp/$archive" terraform -d "$temp"
      chmod 700 "$temp/terraform"
      mv "$temp/terraform" "$terraform_bin"
    )
  fi
  terraform_ready "$terraform_bin" || fail "Terraform の起動に失敗しました"
}
