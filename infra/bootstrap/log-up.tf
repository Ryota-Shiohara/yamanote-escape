variable "enable_post_ttl" {
  description = "LOG UP・ミッションの写真、投稿、位置情報に対する自動削除を有効にする"
  type        = bool
  default     = false
}

resource "google_firestore_field" "log_up_expiry" {
  for_each   = var.enable_post_ttl ? toset(["logUpPosts", "logUpLocations", "missionPhotos", "missionPosts"]) : toset([])
  project    = local.project_id
  database   = "(default)"
  collection = each.value
  field      = "expiresAt"
  ttl_config {}
  depends_on = [google_project_service.api]

  # すでに適用済みの環境では、既定値の変更だけでTTLを解除しない。
  lifecycle {
    prevent_destroy = true
  }
}
