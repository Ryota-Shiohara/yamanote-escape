mock_provider "google" {}

run "post_ttl_disabled_by_default" {
  command = plan
  assert {
    condition     = length(google_firestore_field.log_up_expiry) == 0 && length(google_firestore_field.trial_expiry.ttl_config) == 1
    error_message = "投稿の自動削除は初期状態で無効にし、測位端末の期限管理は維持します。"
  }
}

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

run "github_scope" {
  command = plan
  assert {
    condition = alltrue([for clause in [
      "assertion.repository_owner_id == '169583185'",
      "assertion.repository_id == '1513087399'",
      "assertion.actor_id == '169583185'",
      "assertion.ref == 'refs/heads/main'",
      "assertion.event_name == 'workflow_dispatch'",
      "assertion.environment == 'production'",
      "assertion.workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/apply.yml@refs/heads/main'"
    ] : contains(split(" && ", google_iam_workload_identity_pool_provider.github.attribute_condition), clause)])
    error_message = "OIDC の信頼条件に不足があります。"
  }
  assert {
    condition = (
      alltrue([for p in google_project_iam_custom_role.database.permissions : !startswith(p, "datastore.entities.")]) &&
      one(google_storage_bucket_iam_member.state.condition).expression == "resource.name in ['projects/_/buckets/yamanote-escape-tfstate/objects/terraform/infra/default.tfstate', 'projects/_/buckets/yamanote-escape-tfstate/objects/terraform/infra/default.tflock']"
    )
    error_message = "データまたは管理用stateへの権限を確認してください。"
  }
}

run "publisher_scope" {
  command = plan
  assert {
    condition = (
      toset(keys(google_service_account.publisher)) == toset(["rules", "functions", "login", "hosting", "roster", "bot"]) &&
      strcontains(google_iam_workload_identity_pool_provider.publisher["bot"].attribute_condition, "release.yml@refs/heads/main") &&
      strcontains(google_iam_workload_identity_pool_provider.publisher["bot"].attribute_condition, "deploy-bot.yml@refs/heads/main") &&
      toset(google_project_iam_custom_role.bot.permissions) == toset(["run.workerpools.get", "run.workerpools.update"]) &&
      google_iam_workload_identity_pool.publisher["rules"].workload_identity_pool_id == "yamanote-rules" &&
      strcontains(google_iam_workload_identity_pool_provider.publisher["rules"].attribute_condition, "deploy-rules.yml@refs/heads/main") &&
      length(google_service_account.runtime) == 1 &&
      length(google_project_service.publish) == 5 &&
      alltrue([for p in google_project_iam_custom_role.rules.permissions :
        contains(["firebaserules.releases.get", "firebaserules.releases.create", "firebaserules.releases.update", "firebaserules.rulesets.get", "firebaserules.rulesets.create", "serviceusage.services.use"], p)
      ])
    )
    error_message = "RulesとFunctionsの権限を確認してください。"
  }
}

run "trial_scope" {
  command = plan
  assert {
    condition = (
      google_iam_workload_identity_pool.publisher["functions"].workload_identity_pool_id == "yamanote-functions" &&
      strcontains(google_iam_workload_identity_pool_provider.publisher["functions"].attribute_condition, "deploy-functions.yml@refs/heads/main") &&
      google_firestore_field.trial_expiry.collection == "owntracksTrials" &&
      google_firestore_field.trial_expiry.field == "expiresAt" &&
      length(google_firestore_field.trial_expiry.ttl_config) == 1 &&
      toset(google_project_iam_custom_role.receiver.permissions) == toset(["datastore.databases.get", "datastore.entities.get", "datastore.entities.update"])
    )
    error_message = "検証の期限、受信権限、デプロイ先を確認してください。"
  }
}

run "discord_scope" {
  command = plan
  assert {
    condition = (
      google_service_account.discord_login.account_id == "discord-login" &&
      google_secret_manager_secret.discord_client.secret_id == "DISCORD_CLIENT_SECRET" &&
      google_secret_manager_secret_iam_member.discord_login.role == "roles/secretmanager.secretAccessor" &&
      toset(google_project_iam_custom_role.discord_sign.permissions) == toset(["iam.serviceAccounts.signBlob"])
    )
    error_message = "Discordログイン専用のアカウントとシークレット、署名権限を確認してください。"
  }
}

run "roster_scope" {
  command = plan
  assert {
    condition = (
      google_secret_manager_secret.bot.secret_id == "DISCORD_BOT_TOKEN" &&
      google_service_account.roster.account_id == "event-roster" &&
      toset(google_project_iam_custom_role.roster.permissions) == toset(["datastore.databases.get", "datastore.entities.create", "datastore.entities.get", "datastore.entities.list", "datastore.entities.update"]) &&
      strcontains(google_iam_workload_identity_pool_provider.publisher["roster"].attribute_condition, "deploy-roster.yml@refs/heads/main")
    )
    error_message = "名簿用の権限とデプロイ経路を確認してください。"
  }
}

run "release_trust" {
  command = plan
  assert {
    condition = (
      !strcontains(google_iam_workload_identity_pool_provider.publisher["rules"].attribute_condition, "release.yml") &&
      alltrue([for t in ["functions", "login", "roster", "hosting", "bot"] :
        alltrue([for part in [
          "assertion.actor_id == '169583185'",
          "assertion.ref == 'refs/heads/main'",
          "assertion.environment == 'production'",
          "assertion.workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/release.yml@refs/heads/main'",
          "assertion.job_workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/deploy-${t}.yml@refs/heads/main'",
        ] : strcontains(google_iam_workload_identity_pool_provider.publisher[t].attribute_condition, part)])
      ])
    )
    error_message = "アプリ4種の呼び出し元・呼び出し先の制約を確認してください。"
  }
}
