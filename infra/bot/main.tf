terraform {
  required_version = ">= 1.9, < 2.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  backend "gcs" {
    bucket = "yamanote-escape-tfstate"
    prefix = "terraform/discord-bot"
  }
}

provider "google" {
  project = "yamanote-escape"
}

variable "digest" {
  type = string
  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.digest))
    error_message = "初回に承認したイメージのダイジェストを指定してください。"
  }
}

resource "google_cloud_run_v2_worker_pool" "bot" {
  name                = "discord-bot"
  location            = "asia-northeast1"
  deletion_protection = true
  scaling {
    scaling_mode          = "MANUAL"
    manual_instance_count = 0
  }
  template {
    service_account = "discord-bot@yamanote-escape.iam.gserviceaccount.com"
    containers {
      name  = "bot"
      image = "asia-northeast1-docker.pkg.dev/yamanote-escape/discord-bot/bot@${var.digest}"
      resources {
        limits = { cpu = "1", memory = "512Mi" }
      }
      env {
        name  = "YE_CONFIRM_GUILD"
        value = "1586686527625236583"
      }
      env {
        name  = "YE_REGISTER_COMMANDS"
        value = "1"
      }
      env {
        name = "DISCORD_BOT_TOKEN"
        value_source {
          secret_key_ref {
            secret  = "DISCORD_BOT_TOKEN"
            version = "latest"
          }
        }
      }
    }
  }
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [template[0].containers[0].image, scaling[0].manual_instance_count]
  }
}

resource "google_cloud_run_v2_worker_pool_iam_member" "publisher" {
  location = google_cloud_run_v2_worker_pool.bot.location
  name     = google_cloud_run_v2_worker_pool.bot.name
  role     = "projects/yamanote-escape/roles/yamanoteBotOperator"
  member   = "serviceAccount:github-bot@yamanote-escape.iam.gserviceaccount.com"
}
