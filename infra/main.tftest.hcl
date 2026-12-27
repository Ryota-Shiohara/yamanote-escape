mock_provider "google" {}

run "firestore_defaults" {
  command = plan

  assert {
    condition = (
      local.project_id == "yamanote-escape" &&
      google_firestore_database.default.name == "(default)" &&
      google_firestore_database.default.location_id == "asia-northeast1" &&
      google_firestore_database.default.type == "FIRESTORE_NATIVE" &&
      google_firestore_database.default.database_edition == "STANDARD" &&
      google_firestore_database.default.delete_protection_state == "DELETE_PROTECTION_ENABLED" &&
      google_firestore_database.default.deletion_policy == "ABANDON"
    )
    error_message = "対象プロジェクト、Firestoreの構成、削除保護を確認してください。"
  }
}
