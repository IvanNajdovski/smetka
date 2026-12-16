# Web accounts and shopping lists

Merging into master triggers a production deployment. Prepare the release settings before merging. Changing a GitHub variable alone does not rebuild the running web app.

## Preflight

- Confirm successful NAS migrations for 0087_shopping_lists.sql, 0095_shopping_list_share.sql, 0096_account_security.sql, 0099_auth_sessions.sql and 0102_list_product_merges.sql. Deployment does not migrate. If the run history is incomplete, inspect the NAS schema before applying any missing file through the migrate workflow.
- Check the account and receipt settings at both repository and nas environment scope. Keep the existing JWT_SECRET. Verify SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM. Check the sending domain and confirm that links to smetka.mk reach the intended localized pages.
- Check the latest database backup and confirm that the deploy image includes the web and public API changes together. The list version check uses the existing updated_at column.

Apply 0102 before deploying either the API or the Python ingest worker. Both full merge paths call record_list_product_merge in the merge transaction. Keep this migration during rollback. Historical listing redirects include splits and cannot safely seed this mapping. Verify a two-step merge and stale list write in an empty test database with `psql -v ON_ERROR_STOP=1 -f services/api/test/list-merges.sql`. Combined quantities above 99 retain separate snapshots until reduced.

## Release stages

| Variable | Guest lists and existing users | Public registration |
| --- | --- | --- |
| NEXT_PUBLIC_ACCOUNTS_ENABLED | true | true |
| NEXT_PUBLIC_SIGNUP_ENABLED | false | true |
| AUTH_SIGNUP_ENABLED | false | true |
| NEXT_PUBLIC_RECEIPTS_ENABLED | false | false |
| NEXT_PUBLIC_RECEIPT_PHOTO_READ_ENABLED | false | false |

The receipt settings above assume a lists-only release. Turning them off also hides receipts for existing users. Confirm that impact before deploying. Schedule receipt scanning and photo processing separately.

1. With registration closed, verify one guest list survives reload. Check that signup is hidden and existing accounts can still use /login. Test guest import, duplicate, undo, sharing and link revocation. Edit on two devices and retry a failed save. Check totals against a populated catalog and test location and store routing on Android Chrome and iPhone Safari.
2. Before opening registration, test confirmation, reset and address change with designated test inboxes. Check the actual message, spam placement, localized links and final browser destination. A local SMTP catcher only verifies the application's side of delivery.
3. Enable both signup switches and redeploy. Verify a new user can sign up, confirm, import a guest list, export their data and delete the test account. Verify the old shared link stops working. Monitor registration and email errors, failed list saves and unresolved conflicts.

## Rollback

To close registration, set both signup switches to false and redeploy. Leave accounts enabled for existing users. Verify /signup returns 404 and new registrations are refused. Keep the database and saved lists intact. If the app itself must be rolled back, use the last known working web and API images together.
