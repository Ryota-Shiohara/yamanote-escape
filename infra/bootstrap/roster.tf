resource "google_secret_manager_secret" "bot" {
  secret_id = "DISCORD_BOT_TOKEN"
  replication {
    auto {}
  }
  depends_on = [google_project_service.discord_secrets]
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_service_account" "roster" {
  account_id   = "event-roster"
  display_name = "Event registration"
  depends_on   = [google_project_service.api]
}

resource "google_secret_manager_secret_iam_member" "roster" {
  secret_id = google_secret_manager_secret.bot.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.roster.email}"
}

resource "google_project_iam_custom_role" "roster" {
  role_id     = "yamanoteRoster"
  title       = "Event registration and team publishing"
  permissions = ["datastore.databases.get", "datastore.entities.create", "datastore.entities.get", "datastore.entities.list", "datastore.entities.update"]
  depends_on  = [google_project_service.api]
}

resource "google_project_iam_member" "roster" {
  project = local.project_id
  role    = google_project_iam_custom_role.roster.name
  member  = "serviceAccount:${google_service_account.roster.email}"
  condition {
    title      = "DefaultDatabase"
    expression = "resource.name == 'projects/${local.project_id}/databases/(default)'"
  }
}

resource "google_service_account_iam_member" "roster_deploy" {
  for_each = {
    runtime = google_service_account.roster.name
    build   = google_service_account.build.name
  }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.publisher["roster"].email}"
}
