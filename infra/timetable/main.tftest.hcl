mock_provider "google" {}

run "publisher_and_schedule" {
  command = plan
  variables {
    enable_schedule = true
  }
  assert {
    condition = (
      google_service_account.publisher.account_id == "github-timetable" &&
      google_project_iam_member.publisher_functions.role == "roles/cloudfunctions.developer" &&
      google_service_account_iam_member.publisher_runtime.role == "roles/iam.serviceAccountUser" &&
      google_service_account_iam_member.publisher_build.service_account_id == "projects/yamanote-escape/serviceAccounts/owntracks-build@yamanote-escape.iam.gserviceaccount.com" &&
      strcontains(google_iam_workload_identity_pool_provider.publisher.attribute_condition, "assertion.repository_id == '1513087399'") &&
      strcontains(google_iam_workload_identity_pool_provider.publisher.attribute_condition, "assertion.actor_id == '169583185'") &&
      strcontains(google_iam_workload_identity_pool_provider.publisher.attribute_condition, "assertion.ref == 'refs/heads/main'") &&
      strcontains(google_iam_workload_identity_pool_provider.publisher.attribute_condition, "assertion.environment == 'production'") &&
      strcontains(google_iam_workload_identity_pool_provider.publisher.attribute_condition, "assertion.run_attempt == '1'") &&
      strcontains(google_iam_workload_identity_pool_provider.publisher.attribute_condition, "deploy-timetable.yml@refs/heads/main") &&
      strcontains(google_iam_workload_identity_pool_provider.publisher.attribute_condition, "release.yml@refs/heads/main") &&
      google_cloud_scheduler_job.timetable[0].schedule == "23 3 * * 1"
    )
    error_message = "配布権限、認証条件、スケジュールを確認してください。"
  }
}
