def publisher($target):
  . as $address |
  any(["google_service_account.publisher", "google_project_iam_member.publisher",
    "google_iam_workload_identity_pool.publisher",
    "google_iam_workload_identity_pool_provider.publisher",
    "google_service_account_iam_member.publisher"][];
    $address == (. + "[\"" + $target + "\"]"));
def trial:
  IN("google_service_account.runtime[0]", "google_service_account_iam_member.runtime[0]",
    "google_firestore_field.trial_expiry", "google_project_iam_custom_role.receiver",
    "google_project_iam_member.receiver", "google_service_account.build",
    "google_service_account_iam_member.build", "google_project_iam_member.build_log",
    "google_project_iam_member.build_source", "google_artifact_registry_repository.trial",
    "google_artifact_registry_repository_iam_member.build", "google_project_iam_member.invoke_services",
    "google_project_service.publish[\"cloudfunctions.googleapis.com\"]",
    "google_project_service.publish[\"cloudbuild.googleapis.com\"]",
    "google_project_service.publish[\"artifactregistry.googleapis.com\"]",
    "google_project_service.publish[\"run.googleapis.com\"]");
all(.resource_changes[] | select(.change.actions != ["no-op"]);
  .change.actions == ["create"] and
  (.address | ($target == "discord" and IN("google_project_service.discord_secrets",
    "google_secret_manager_secret.discord_client", "google_service_account.discord_login",
    "google_secret_manager_secret_iam_member.discord_login", "google_project_iam_custom_role.discord_sign",
    "google_service_account_iam_member.discord_sign")) or
    ($target == "bot" and (publisher("bot") or
      IN("google_artifact_registry_repository.bot", "google_artifact_registry_repository_iam_member.bot",
         "google_service_account.bot", "google_secret_manager_secret_iam_member.bot",
         "google_project_iam_member.bot", "google_service_account_iam_member.bot",
         "google_project_iam_custom_role.bot"))) or
    ($target == "roster" and (publisher("roster") or
      IN("google_secret_manager_secret.bot", "google_service_account.roster",
         "google_secret_manager_secret_iam_member.roster", "google_project_iam_custom_role.roster",
         "google_project_iam_member.roster", "google_project_iam_member.web_usage[\"roster\"]",
         "google_service_account_iam_member.roster_deploy[\"runtime\"]",
         "google_service_account_iam_member.roster_deploy[\"build\"]"))) or
    ($target == "web" and (publisher("login") or publisher("hosting") or
      IN("google_project_service.publish[\"firebasehosting.googleapis.com\"]",
         "google_service_account_iam_member.login_deploy[\"runtime\"]",
         "google_service_account_iam_member.login_deploy[\"build\"]",
         "google_project_iam_member.web_usage[\"login\"]",
         "google_project_iam_member.web_usage[\"hosting\"]"))) or
    (($target == "rules" or $target == "functions") and publisher($target)) or
    ($target == "rules" and . == "google_project_iam_custom_role.rules") or
    ($target == "functions" and trial)))
