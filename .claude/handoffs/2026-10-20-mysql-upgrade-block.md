# MySQL blocks Ubuntu 26.04 upgrade — handoff 2026-10-20

## Goal
The Ubuntu 26.04 release upgrade refuses to continue: the system MySQL
account `myuser@localhost` uses `mysql_native_password`, which MySQL 8.4
(shipped with 26.04) disables by default. User asked to fix it.

This is machine admin, not Smetka work: Smetka uses Postgres in Docker
(root `docker-compose.yml`), and nothing in the repo references MySQL.

## Where things are
- Repo / branch: `smetka` / `claude/catalog-followups` (pushed: yes, clean)
- PR: none
- Last commit before this note: `eea16ea docs: plan for barcodes, product data and basket quality`
- No repo changes this session.

## Done
- Checked the machine: MySQL `8.0.46-0ubuntu0.24.04.4`, service active.
  `sudo -n` needs a password, so Claude can't run the fix itself.
- Gave the user the commands to run (with the `!` prefix). Nothing was run yet.

## Next steps
1. User runs:
   `! sudo mysql -e "SELECT user, host, plugin FROM mysql.user; SHOW GRANTS FOR 'myuser'@'localhost';"`
   to see what `myuser` is and whether anything depends on it.
2. Optional backup first: `! sudo mysqldump --all-databases > ~/mysql-backup.sql`
3. Pick one fix:
   - Recommended: `ALTER USER 'myuser'@'localhost' IDENTIFIED WITH caching_sha2_password BY '<password>';`
     (needs the current or a new password; update any client config if it changes)
   - Unused account: `DROP USER 'myuser'@'localhost';`
   - Not recommended: `mysql_native_password=ON` under `[mysqld]` in
     `/etc/mysql/mysql.conf.d/mysqld.cnf` (deprecated, gone in MySQL 9)
   - MySQL not needed at all: `sudo apt purge mysql-server`
4. Re-run the release upgrade.

## Decisions (user's, with reasons)
- None yet: waiting on step 1's output to choose a fix.

## Blockers / needs from the user
- sudo password: the user must run the `sudo mysql` commands themselves.
- Which apps (if any) connect as `myuser`, and its password.

## Verify on resume
- `! sudo mysql -e "SELECT user, host FROM mysql.user WHERE plugin='mysql_native_password';"`
  — expected: no rows once fixed (then the upgrade check passes).
