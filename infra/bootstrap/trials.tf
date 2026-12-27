# 検証用の最新位置と資格を一緒に削除。期限の判定は受信時にも行う。
resource "google_firestore_field" "trial_expiry" {
  project    = local.project_id
  database   = "(default)"
  collection = "owntracksTrials"
  field      = "expiresAt"
  ttl_config {}
  depends_on = [google_project_service.api]
}

resource "google_project_iam_custom_role" "receiver" {
  project = local.project_id
  role_id = "yamanoteTrialReceiver"
  title   = "OwnTracks trial transaction"
  permissions = [
    "datastore.databases.get", "datastore.entities.get", "datastore.entities.update"
  ]
  depends_on = [google_project_service.api]
}

resource "google_project_iam_member" "receiver" {
  project = local.project_id
  role    = google_project_iam_custom_role.receiver.name
  member  = "serviceAccount:${google_service_account.runtime[0].email}"
  condition {
    title      = "DefaultDatabase"
    expression = "resource.name == 'projects/${local.project_id}/databases/(default)'"
  }
}

resource "google_service_account" "build" {
  account_id   = "owntracks-build"
  display_name = "OwnTracks function build"
  depends_on   = [google_project_service.api]
}

resource "google_service_account_iam_member" "build" {
  service_account_id = google_service_account.build.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.publisher["functions"].email}"
}

resource "google_project_iam_member" "build_log" {
  project = local.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${google_service_account.build.email}"
}

resource "google_project_iam_member" "build_source" {
  project = local.project_id
  role    = "roles/storage.objectViewer"
  member  = "serviceAccount:${google_service_account.build.email}"
  condition {
    title      = "FunctionsSourcesTokyo"
    expression = "resource.name.startsWith('projects/_/buckets/gcf-v2-sources-329501088756-asia-northeast1/') || resource.name.startsWith('projects/_/buckets/gcf-v2-uploads-329501088756-asia-northeast1')"
  }
}

resource "google_artifact_registry_repository" "trial" {
  project                = local.project_id
  location               = "asia-northeast1"
  repository_id          = "owntracks-trial"
  format                 = "DOCKER"
  cleanup_policy_dry_run = false
  cleanup_policies {
    id     = "expire-old-images"
    action = "DELETE"
    condition {
      older_than = "604800s"
    }
  }
  cleanup_policies {
    id     = "keep-latest"
    action = "KEEP"
    most_recent_versions {
      keep_count = 2
    }
  }
  depends_on = [google_project_service.publish]
}

resource "google_artifact_registry_repository_iam_member" "build" {
  project    = local.project_id
  location   = google_artifact_registry_repository.trial.location
  repository = google_artifact_registry_repository.trial.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.build.email}"
}

resource "google_project_iam_member" "invoke_services" {
  project = local.project_id
  role    = "roles/serviceusage.serviceUsageConsumer"
  member  = "serviceAccount:${google_service_account.publisher["functions"].email}"
}
