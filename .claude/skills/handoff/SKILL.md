---
name: handoff
description: Save a handoff note on the work so far, so the context can be cleared and a later session can pick up where this one stopped. Use when the user says "handoff", "write a scratchpad", "save progress", "wrap up so we can continue later", or before running /clear. With the argument "resume" (or when the user asks to continue earlier work), read the latest note and carry on from it.
---

# Handoff

Two modes. With no argument (or `save`), write a note. With `resume`, read the
newest one and continue.

Notes live in `.claude/handoffs/`, one file per handoff:
`YYYY-MM-DD-<short-kebab-topic>.md`. They're committed and pushed, because
cloud sessions run in throwaway containers: an uncommitted note is gone when
the container is reclaimed, and a later session starts from a fresh clone.

## Save

1. **Check the real state, don't write from memory.** Run these and use the
   output:
   - `git status --short`, `git branch --show-current`,
     `git log --oneline -10` in every repo touched this session
   - open PRs for the branch(es) (GitHub MCP `list_pull_requests` /
     `pull_request_read`), with CI status if there is a PR
   - the test command the work used (e.g. `cd services/ingest && uv run pytest -q`)
     if it's cheap, so the note records a real result
2. **Commit or flag uncommitted work.** If the work branch has uncommitted
   changes that belong to the task, commit and push them first. If they're
   half-done and shouldn't be committed, say so in the note under "In
   progress" with the exact files.
3. **Write the note** with the template below. Rules:
   - Facts only: every "done" item points to a commit, file or PR. Say what
     was verified (a test run, a live check) and what wasn't.
   - Write for a reader with no context: name files, branches, URLs and
     commands in full. No "the thing we discussed".
   - Record the user's decisions and the reasons, so the next session
     doesn't ask again or undo them.
   - Record blockers and what's needed from the user to clear them.
   - Keep it short: aim for under ~80 lines. Durable knowledge about the
     code (gotchas, conventions) belongs in the relevant `CLAUDE.md` in the
     same change, not only here. The note points to it.
4. **Commit and push the note** on the current work branch, so it travels
   with the work (`handoff: <topic>`). If the work spans several branches or
   repos, put it on the branch where work continues next and list the others
   in the note.
5. **Tell the user** in a few lines: the note's path and branch, the next
   step it lists, and that they can now run `/clear` (or start a new session)
   and then `/handoff resume`. A skill can't clear the context itself.

### Template

```markdown
# <Topic> — handoff YYYY-MM-DD

## Goal
<What the user asked for, in one or two sentences.>

## Where things are
- Repo / branch: `<repo>` / `<branch>` (pushed: yes/no)
- PR: <url> — <state, CI status>
- Last commit: `<sha> <subject>`

## Done
- <item> — <commit / file / PR>, <how it was verified>

## In progress
- <item, exact files, what's left>

## Next steps
1. <first concrete action>
2. ...

## Decisions (user's, with reasons)
- <decision> — <why>

## Blockers / needs from the user
- <blocker> — <what would clear it>

## Gotchas found
- <short line> — documented in `<CLAUDE.md section>` (or "not yet")

## Verify on resume
- `<command>` — expected: <result>
```

## Resume

1. `git fetch` and list `.claude/handoffs/` on the branch the user names. If
   none, check the current branch, then `master`, then recent remote branches
   (`git branch -r --sort=-committerdate | head`) for the newest
   `.claude/handoffs/*.md`. If the user named a topic, take the matching note.
2. Read the note in full, then check it against reality before trusting it:
   check out its branch, run its "Verify on resume" commands, and look up the
   PR's current state (merged? new review comments? CI?).
3. Give the user a short summary: where things stand, anything that changed
   since the note, and the next step you'll take. Then continue the work. If
   the next step needs the user (a blocker in the note), ask first.
4. When that work is finished, update or replace the note with `/handoff`
   again rather than leaving a stale one. Once the PR has merged, delete the
   note in a follow-up so `.claude/handoffs/` only holds live work.
