# Mobile app: push done, cards and search filters open, step 7 next — handoff 2026-12-03

## Goal
Build the Smetka mobile app step by step per `docs/tasks/mobile-app.md`
(the user says "go" for each step). Steps 1-6 are merged. Two small UI PRs
are open, and step 7 (EAS Play Store internal build) is next. The user
parked the work on 2026-12-03.

## Where things are
- Repo / branch: `smetka` / `claude/mobile-search-categories` (pushed: yes)
- PR #146 `claude/mobile-product-cards` → `claude/mobile-push`: open, CI green.
  https://github.com/IvanNajdovski/smetka/pull/146
- PR #147 `claude/mobile-search-categories` → `claude/mobile-product-cards`:
  open, CI green. https://github.com/IvanNajdovski/smetka/pull/147
- Last commit: `5318383 Mobile: category and subcategory chips on Search`
- **Base problem:** #143 merged `claude/mobile-push` into master as a merge
  commit (d37775b). After that, `15032ca Mobile docs: build one CPU type by
  hand to save disk` was pushed to `claude/mobile-push`, so it isn't on
  master; it rides along in #146. #146 still targets the merged
  `claude/mobile-push` and should target `master`.
  - A rebased copy exists **locally only**: `claude/mobile-product-cards-rebased`
    (05409d3, on master 99817fe, clean rebase).
  - Force-pushing it was blocked by the permission classifier. The user
    decides whether to force-push. The other option: change #146's base
    to master in GitHub, which shows the docs commit plus the cards commit.

## Done
- Step 6, push: #141 + #143 merged. Checked with a local dry run: a
  `push_notifications` row plus `data/logs/push.log`, and the second run
  the same day skipped.
  - On the emulator, Me > Settings > Notifications shows "this version
    can't receive notifications", which is expected without an EAS project.
- Product cards (#146): `cards/deal-tile-card`, `cards/product-row-card`
  restyled like the site's card. Checked on the emulator in dark mode only.
- Search filters (#147): department chips, then a smaller row of
  subcategory chips (`FilterChips isSmall`); the typed text narrows within
  them.
  - On the emulator: Dairy 229 products, plain yogurt 32; "jogurt" finds
    32 within plain yogurt and 52 across all categories.
- Typecheck, lint and tests (40) pass for both PRs.

## Next steps
1. Fix #146's base (see above), then the owner merges #146 and #147.
2. Step 7 (EAS internal build). Needs the owner's Expo account:
   - `eas init` (projectId into `app.json` `expo.extra.eas.projectId`);
   - an `eas.json`;
   - Firebase `google-services.json` plus the FCM key in EAS;
   - a release build needs the deployed HTTPS API.
3. With the keys in: test a real push. On the NAS, apply migration
   `0091_push_notifications.sql` and set `PUSH_ENABLED=true` on the worker.
4. Optional follow-ups the user hasn't asked for:
   - restyle the list and receipt lines like the new cards;
   - keep the picked chip in view;
   - make Latin `c` also match `ч` in the name search ("grcki" misses "Грчки").

## Decisions (user's, with reasons)
- Push: build now, add the keys later. "Near" means chains from the user's
  receipts. Store every notification and log every run (2026-12-03).
- The no-code receipt fallback needs the owner's approval first (proposed
  on PR #139, not built).
- Commit only to `claude/...` branches; open PRs, never merge.

## Blockers / needs from the user
- The EAS project id, Firebase and the FCM key: for step 7 and real push.
- Whether to force-push the rebased #146, or retarget it as it is.
- Disk: about 3 GB free after clearing `~/.gradle/caches`. A native build
  needs about 4-5 GB; build only arm64.

## Gotchas found
- A plain `./gradlew assembleDebug` builds four CPU types (3.6 GB+).
  Documented in `apps/mobile/CLAUDE.md`, local setup. `pnpm android` is fine.
- Containers run on Colima (`colima restart`), not Docker Desktop. Not
  documented: machine-specific.
- The push sender lives in `PushSenderModule`, apart from `PushModule`
  (the worker has no auth module). Documented in `services/api/CLAUDE.md`, Push.
- The emulator froze when the disk filled up; a cold boot
  (`emulator -avd Pixel_7 -no-snapshot-load`) fixed it.

## Verify on resume
- `gh pr view 146 --json state,baseRefName` — expected: OPEN, claude/mobile-push (unless fixed)
- `cd apps/mobile && pnpm typecheck && pnpm test` — expected: clean, 40 passed
- `docker exec smetka-postgres-1 psql -U smetka -d smetka -tAc "select count(*) from receipts"` — expected: 3
- Latest local DB snapshot: `data/db-snapshots/smetka-20261203T162232Z.dump`
