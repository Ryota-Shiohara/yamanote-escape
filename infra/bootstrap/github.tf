resource "google_project_service" "api" {
  for_each = toset([
    "iam.googleapis.com", "iamcredentials.googleapis.com", "sts.googleapis.com",
    "firestore.googleapis.com", "firebaserules.googleapis.com"
  ])
  service            = each.value
  disable_on_destroy = false
}

resource "google_service_account" "deploy" {
  account_id   = "github-firestore"
  display_name = "GitHub Actions Firestore"
  depends_on   = [google_project_service.api]
}

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "yamanote-github"
  depends_on                = [google_project_service.api]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "actions"
  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
  }
  attribute_condition = join(" && ", [
    "assertion.repository_owner_id == '169583185'",
    "assertion.repository_id == '1513087399'",
    "assertion.actor_id == '169583185'",
    "assertion.ref == 'refs/heads/main'",
    "assertion.event_name == 'workflow_dispatch'",
    "assertion.workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/apply.yml@refs/heads/main'",
    "assertion.environment == 'production'",
    "assertion.run_attempt == '1'"
  ])
}

resource "google_service_account_iam_member" "github" {
  service_account_id = google_service_account.deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/1513087399"
}

resource "google_project_iam_custom_role" "database" {
  depends_on = [google_project_service.api]
  project    = local.project_id
  role_id    = "yamanoteDatabaseCreator"
  title      = "Yamanote database creation"
  permissions = [
    "datastore.databases.create", "datastore.databases.getMetadata",
    "datastore.operations.get", "serviceusage.services.use", "resourcemanager.projects.get"
  ]
}

resource "google_project_iam_member" "database" {
  project = local.project_id
  role    = google_project_iam_custom_role.database.name
  member  = "serviceAccount:${google_service_account.deploy.email}"
}

# GCS backend は workspace 一覧の取得にバケット単位の list を必要とする。
resource "google_project_iam_custom_role" "list" {
  depends_on  = [google_project_service.api]
  project     = local.project_id
  role_id     = "yamanoteStateList"
  title       = "Yamanote state object list"
  permissions = ["storage.objects.list"]
}

resource "google_storage_bucket_iam_member" "list" {
  bucket = google_storage_bucket.state.name
  role   = google_project_iam_custom_role.list.name
  member = "serviceAccount:${google_service_account.deploy.email}"
}

resource "google_storage_bucket_iam_member" "state" {
  bucket = google_storage_bucket.state.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.deploy.email}"
  condition {
    title      = "OnlyDefaultInfraStateAndLock"
    expression = "resource.name in ['projects/_/buckets/${google_storage_bucket.state.name}/objects/terraform/infra/default.tfstate', 'projects/_/buckets/${google_storage_bucket.state.name}/objects/terraform/infra/default.tflock']"
  }
}

output "provider_name" {
  value = google_iam_workload_identity_pool_provider.github.name
}
