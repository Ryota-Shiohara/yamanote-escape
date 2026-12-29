resource "google_firestore_field" "log_up_expiry" {
  for_each   = toset(["logUpPosts", "logUpLocations", "missionPhotos", "missionPosts"])
  project    = local.project_id
  database   = "(default)"
  collection = each.value
  field      = "expiresAt"
  ttl_config {}
  depends_on = [google_project_service.api]
}
