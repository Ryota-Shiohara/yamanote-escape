terraform {
  required_version = ">= 1.9, < 2.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
}

locals {
  project_id = "yamanote-escape"
}

provider "google" {
  project = local.project_id
}

resource "google_firestore_database" "default" {
  project                 = local.project_id
  name                    = "(default)"
  location_id             = "asia-northeast1"
  type                    = "FIRESTORE_NATIVE"
  database_edition        = "STANDARD"
  delete_protection_state = "DELETE_PROTECTION_ENABLED"
  deletion_policy         = "ABANDON"

  lifecycle {
    prevent_destroy = true
  }
}

# 旧構成で有効化済みのAPIも無効化せず、管理をbootstrapへ移す。
removed {
  from = google_project_service.api
  lifecycle {
    destroy = false
  }
}
