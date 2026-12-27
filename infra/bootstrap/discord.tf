# 値やバージョンは管理しない。登録は管理者が Secret Manager で行う。
resource "google_project_service" "discord_secrets" {
  service            = "secretmanager.googleapis.com"
  disable_on_destroy = false
}

resource "google_secret_manager_secret" "discord_client" {
  secret_id = "DISCORD_CLIENT_SECRET"
  replication {
    auto {}
  }
  depends_on = [google_project_service.discord_secrets]
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_service_account" "discord_login" {
  account_id   = "discord-login"
  display_name = "Discord login"
  depends_on   = [google_project_service.api]
}

resource "google_secret_manager_secret_iam_member" "discord_login" {
  secret_id = google_secret_manager_secret.discord_client.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.discord_login.email}"
}

resource "google_project_iam_custom_role" "discord_sign" {
  role_id     = "yamanoteDiscordSigner"
  title       = "Firebase custom token signing"
  permissions = ["iam.serviceAccounts.signBlob"]
  depends_on  = [google_project_service.api]
}

resource "google_service_account_iam_member" "discord_sign" {
  service_account_id = google_service_account.discord_login.name
  role               = google_project_iam_custom_role.discord_sign.name
  member             = "serviceAccount:${google_service_account.discord_login.email}"
}

# 既存の東京ビルド環境を共有。実行主体は認証専用に限定する。
resource "google_service_account_iam_member" "login_deploy" {
  for_each = {
    runtime = google_service_account.discord_login.name
    build   = google_service_account.build.name
  }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.publisher["login"].email}"
}

resource "google_project_iam_member" "web_usage" {
  for_each = toset(["login", "hosting", "roster"])
  project  = local.project_id
  role     = "roles/serviceusage.serviceUsageConsumer"
  member   = "serviceAccount:${google_service_account.publisher[each.key].email}"
}
