terraform {
  required_version = ">= 1.9, < 2.0"
  backend "gcs" {
    bucket = "yamanote-escape-tfstate"
    prefix = "terraform/timetable"
  }
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
}

provider "google" {
  project = "yamanote-escape"
  region  = "asia-northeast1"
}

variable "enable_schedule" {
  description = "関数のデプロイ後にスケジュールと実行権限を作成する"
  type        = bool
  default     = false
}

resource "google_project_service" "scheduler" {
  service            = "cloudscheduler.googleapis.com"
  disable_on_destroy = false
}

resource "google_storage_bucket" "timetable" {
  name                        = "yamanote-escape-timetable"
  location                    = "US-CENTRAL1"
  uniform_bucket_level_access = true
  force_destroy               = false
  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD"]
    response_header = ["Content-Type"]
    max_age_seconds = 3600
  }
  lifecycle {
    prevent_destroy = true
  }
}

# 公開用の専用バケットには、生成済み時刻表とライセンスのみを格納する。
resource "google_storage_bucket_iam_member" "public_read" {
  bucket = google_storage_bucket.timetable.name
  role   = "roles/storage.objectViewer"
  member = "allUsers"
}

resource "google_service_account" "runtime" {
  account_id   = "timetable-runtime"
  display_name = "時刻データ更新関数"
}

resource "google_storage_bucket_iam_member" "writer" {
  bucket = google_storage_bucket.timetable.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_service_account" "scheduler" {
  account_id   = "timetable-scheduler"
  display_name = "時刻データの定期実行"
}

# デプロイ用主体は既存の各アプリと分離し、main の固定ワークフローだけを信頼する。
resource "google_service_account" "publisher" {
  account_id   = "github-timetable"
  display_name = "GitHub Actions 時刻更新関数の配布"
}

resource "google_iam_workload_identity_pool" "publisher" {
  workload_identity_pool_id = "yamanote-timetable"
}

resource "google_iam_workload_identity_pool_provider" "publisher" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.publisher.workload_identity_pool_id
  workload_identity_pool_provider_id = "actions"
  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
  }
  attribute_condition = join(" && ", [
    "assertion.repository_owner_id == '169583185'",
    "assertion.repository_id == '1513087399'",
    "assertion.actor_id == '169583185'",
    "assertion.ref == 'refs/heads/main'",
    "((assertion.event_name == 'workflow_dispatch' && assertion.workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/deploy-timetable.yml@refs/heads/main') || (assertion.event_name in ['push', 'workflow_dispatch'] && assertion.workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/release.yml@refs/heads/main' && assertion.job_workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/deploy-timetable.yml@refs/heads/main'))",
    "assertion.environment == 'production'",
    "assertion.run_attempt == '1'"
  ])
}

resource "google_service_account_iam_member" "publisher_wif" {
  service_account_id = google_service_account.publisher.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.publisher.name}/attribute.repository_id/1513087399"
}

# Cloud Functions のデプロイ権限はプロジェクト単位。対象の関数名もワークフローで固定する。
resource "google_project_iam_member" "publisher_functions" {
  project = "yamanote-escape"
  role    = "roles/cloudfunctions.developer"
  member  = "serviceAccount:${google_service_account.publisher.email}"
}

resource "google_project_iam_member" "publisher_service_usage" {
  project = "yamanote-escape"
  role    = "roles/serviceusage.serviceUsageConsumer"
  member  = "serviceAccount:${google_service_account.publisher.email}"
}

resource "google_service_account_iam_member" "publisher_runtime" {
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.publisher.email}"
}

resource "google_service_account_iam_member" "publisher_build" {
  service_account_id = "projects/yamanote-escape/serviceAccounts/owntracks-build@yamanote-escape.iam.gserviceaccount.com"
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.publisher.email}"
}

resource "google_cloud_run_v2_service_iam_member" "invoker" {
  count    = var.enable_schedule ? 1 : 0
  location = "asia-northeast1"
  name     = "timetableupdate"
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.scheduler.email}"
}

resource "google_cloud_scheduler_job" "timetable" {
  count            = var.enable_schedule ? 1 : 0
  name             = "timetable-weekly"
  region           = "asia-northeast1"
  description      = "毎週月曜日に時刻データを更新"
  schedule         = "23 3 * * 1"
  time_zone        = "Asia/Tokyo"
  attempt_deadline = "300s"
  retry_config {
    retry_count = 2
  }
  http_target {
    http_method = "POST"
    uri         = "https://asia-northeast1-yamanote-escape.cloudfunctions.net/timetableUpdate"
    oidc_token {
      service_account_email = google_service_account.scheduler.email
      audience              = "https://asia-northeast1-yamanote-escape.cloudfunctions.net/timetableUpdate"
    }
  }
  depends_on = [google_project_service.scheduler, google_cloud_run_v2_service_iam_member.invoker]
}
