# 実装がそろった対象だけを有効にする。対象を増やす変更も PR で確認する。
locals {
  deploy_targets = toset(["rules", "functions", "login", "hosting", "roster", "bot"])
  # 手動の専用ワークフローに加え、アプリだけ Release からの同一リポジトリ内呼び出しを許可。
  manual = { for target in local.deploy_targets : target => [
    "assertion.event_name == 'workflow_dispatch'",
    "assertion.workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/deploy-${target}.yml@refs/heads/main'",
  ] }
  release = { for target in local.deploy_targets : target => [
    "assertion.event_name in ['push', 'workflow_dispatch']",
    "assertion.workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/release.yml@refs/heads/main'",
    "assertion.job_workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/deploy-${target}.yml@refs/heads/main'",
  ] }
  deploy_roles = {
    bot       = "roles/serviceusage.serviceUsageConsumer"
    rules     = google_project_iam_custom_role.rules.name
    hosting   = "roles/firebasehosting.admin"
    functions = "roles/cloudfunctions.developer"
    login     = "roles/cloudfunctions.developer"
    roster    = "roles/cloudfunctions.developer"
  }
}

resource "google_project_iam_custom_role" "rules" {
  project = local.project_id
  role_id = "yamanoteRulesPublisher"
  title   = "Yamanote Firebase Rules publisher"
  permissions = [
    "firebaserules.releases.get", "firebaserules.releases.create",
    "firebaserules.releases.update", "firebaserules.rulesets.get",
    "firebaserules.rulesets.create", "serviceusage.services.use"
  ]
  depends_on = [google_project_service.api]
}

resource "google_service_account" "publisher" {
  for_each     = local.deploy_targets
  account_id   = "github-${each.key}"
  display_name = "GitHub Actions Deploy ${each.key}"
  depends_on   = [google_project_service.api]
}

# 既存の DB 用プールは repository_id を信頼しているので共有しない。
resource "google_iam_workload_identity_pool" "publisher" {
  for_each                  = local.deploy_targets
  workload_identity_pool_id = "yamanote-${each.key}"
  depends_on                = [google_project_service.api]
}

resource "google_iam_workload_identity_pool_provider" "publisher" {
  for_each                           = local.deploy_targets
  workload_identity_pool_id          = google_iam_workload_identity_pool.publisher[each.key].workload_identity_pool_id
  workload_identity_pool_provider_id = "actions"
  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
  }
  attribute_condition = join(" && ", concat([
    "assertion.repository_owner_id == '169583185'",
    "assertion.repository_id == '1513087399'",
    "assertion.actor_id == '169583185'",
    "assertion.ref == 'refs/heads/main'",
    ], contains(["rules", "bot"], each.key) ? local.manual[each.key] : [
    format("((%s) || (%s))", join(" && ", local.manual[each.key]), join(" && ", local.release[each.key]))
    ], [
    "assertion.environment == 'production'",
    "assertion.run_attempt == '1'"
  ]))
}

resource "google_service_account_iam_member" "publisher" {
  for_each           = local.deploy_targets
  service_account_id = google_service_account.publisher[each.key].name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.publisher[each.key].name}/attribute.repository_id/1513087399"
}

resource "google_project_iam_member" "publisher" {
  for_each = local.deploy_targets
  project  = local.project_id
  role     = local.deploy_roles[each.key]
  member   = "serviceAccount:${google_service_account.publisher[each.key].email}"
}

resource "google_project_service" "publish" {
  for_each = toset(concat(
    contains(local.deploy_targets, "hosting") ? ["firebasehosting.googleapis.com"] : [],
    contains(local.deploy_targets, "functions") ? [
      "cloudfunctions.googleapis.com", "cloudbuild.googleapis.com",
      "artifactregistry.googleapis.com", "run.googleapis.com"
    ] : []
  ))
  service            = each.key
  disable_on_destroy = false
}

resource "google_service_account" "runtime" {
  count        = contains(local.deploy_targets, "functions") ? 1 : 0
  account_id   = "owntracks-runtime"
  display_name = "OwnTracks runtime"
  depends_on   = [google_project_service.api]
}

resource "google_service_account_iam_member" "runtime" {
  count              = length(google_service_account.runtime)
  service_account_id = google_service_account.runtime[0].name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.publisher["functions"].email}"
}
