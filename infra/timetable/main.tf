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
