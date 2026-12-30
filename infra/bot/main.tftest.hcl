mock_provider "google" {}
variables {
  digest = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
}
run "stopped_by_default" {
  command = plan
  assert {
    condition = (
      google_cloud_run_v2_worker_pool.bot.scaling[0].manual_instance_count == 0 &&
      google_cloud_run_v2_worker_pool.bot.location == "asia-northeast1" &&
      google_cloud_run_v2_worker_pool.bot.template[0].service_account == "discord-bot@yamanote-escape.iam.gserviceaccount.com" &&
      google_cloud_run_v2_worker_pool.bot.template[0].containers[0].resources[0].limits["memory"] == "512Mi" &&
      google_cloud_run_v2_worker_pool_iam_member.publisher.member == "serviceAccount:github-bot@yamanote-escape.iam.gserviceaccount.com"
    )
    error_message = "初期台数、リージョン、実行者と配備者を確認してください。"
  }
}
run "reject_tag" {
  command = plan
  variables {
    digest = "latest"
  }
  expect_failures = [var.digest]
}
