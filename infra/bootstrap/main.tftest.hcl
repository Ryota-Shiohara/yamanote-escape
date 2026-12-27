mock_provider "google" {}

run "state_storage" {
  command = plan

  assert {
    condition = (
      google_storage_bucket.state.location == "US-WEST1" &&
      google_storage_bucket.state.storage_class == "STANDARD" &&
      google_storage_bucket.state.uniform_bucket_level_access &&
      google_storage_bucket.state.public_access_prevention == "enforced" &&
      google_storage_bucket.state.versioning[0].enabled &&
      !google_storage_bucket.state.force_destroy
    )
    error_message = "stateの保存先、公開防止、世代管理を確認してください。"
  }

  assert {
    condition = alltrue([
      for rule in google_storage_bucket.state.lifecycle_rule :
      one(rule.action).type == "Delete" &&
      one(rule.condition).with_state == "ARCHIVED" &&
      one(rule.condition).days_since_noncurrent_time == 30
    ]) && length(google_storage_bucket.state.lifecycle_rule) == 1
    error_message = "削除対象は非現行になって30日以上経過した世代だけです。"
  }
}
