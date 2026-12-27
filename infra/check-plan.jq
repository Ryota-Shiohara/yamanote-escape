# 変更は東京の保護された既定 DB の新規作成だけ。既存 DB の更新も停止する。
[.resource_changes[] | select(.change.actions != ["no-op"])] as $changes |
if ($changes | length) == 0 then "unchanged"
elif ($changes | length) == 1 and
  ($changes[0] |
    .address == "google_firestore_database.default" and
    .change.actions == ["create"] and
    (.change.after |
      .project == "yamanote-escape" and .name == "(default)" and
      .location_id == "asia-northeast1" and .type == "FIRESTORE_NATIVE" and
      .database_edition == "STANDARD" and
      .delete_protection_state == "DELETE_PROTECTION_ENABLED"))
then "create"
else error("許可範囲外の差分")
end
