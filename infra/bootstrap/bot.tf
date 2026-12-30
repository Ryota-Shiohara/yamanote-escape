# Publisher はイメージ専用リポジトリにだけ書き込める。Worker Pool への付与は infra/bot で行う。
resource "google_artifact_registry_repository" "bot" {
  location      = "asia-northeast1"
  repository_id = "discord-bot"
  format        = "DOCKER"
  depends_on    = [google_project_service.publish]
}

resource "google_artifact_registry_repository_iam_member" "bot" {
  location   = google_artifact_registry_repository.bot.location
  repository = google_artifact_registry_repository.bot.name
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.publisher["bot"].email}"
}

resource "google_service_account" "bot" {
  account_id   = "discord-bot"
  display_name = "Discord Gateway worker"
  depends_on   = [google_project_service.api]
}

resource "google_secret_manager_secret_iam_member" "bot" {
  secret_id = google_secret_manager_secret.bot.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.bot.email}"
}

resource "google_project_iam_member" "bot" {
  project = local.project_id
  role    = google_project_iam_custom_role.roster.name
  member  = "serviceAccount:${google_service_account.bot.email}"
  condition {
    title      = "DefaultDatabase"
    expression = "resource.name == 'projects/${local.project_id}/databases/(default)'"
  }
}

resource "google_service_account_iam_member" "bot" {
  service_account_id = google_service_account.bot.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.publisher["bot"].email}"
}

resource "google_project_iam_custom_role" "bot" {
  role_id     = "yamanoteBotOperator"
  title       = "Update existing Discord worker"
  permissions = ["run.workerpools.get", "run.workerpools.update"]
  depends_on  = [google_project_service.publish]
}
