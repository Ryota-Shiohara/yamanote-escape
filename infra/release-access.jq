# この操作で変えられるのは既存プロバイダーの認証条件のみ。
def condition($t; $cd):
  "Ryota-Shiohara/yamanote-escape/.github/workflows/" as $dir |
  ($dir + "deploy-" + $t + ".yml@refs/heads/main") as $file |
  "assertion.event_name == 'workflow_dispatch' && assertion.workflow_ref == '\($file)'" as $manual |
  "assertion.event_name in ['push', 'workflow_dispatch'] && assertion.workflow_ref == '\($dir)release.yml@refs/heads/main' && assertion.job_workflow_ref == '\($file)'" as $auto |
  ["assertion.repository_owner_id == '169583185'", "assertion.repository_id == '1513087399'",
   "assertion.actor_id == '169583185'", "assertion.ref == 'refs/heads/main'",
   (if $cd then "((\($manual)) || (\($auto)))" else $manual end),
   "assertion.environment == 'production'", "assertion.run_attempt == '1'"] | join(" && ");

def allowed($t):
  .address == "google_iam_workload_identity_pool_provider.publisher[\"\($t)\"]" and
  .change.actions == ["update"] and
  .change.before.attribute_condition == condition($t;false) and
  .change.after.attribute_condition == condition($t;true) and
  ((.change.before | del(.attribute_condition)) == (.change.after | del(.attribute_condition)));

all(.resource_changes[] | select(.change.actions != ["no-op"]);
  . as $row | any(["functions","login","roster","hosting","bot"][]; . as $t | $row | allowed($t)))
