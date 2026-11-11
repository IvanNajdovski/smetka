"""Ingest each chain as soon as its prices for today are out
(docs/chain-freshness.md). Meant to run every 30 minutes:

    uv run poll_daily.py                # every chain with a freshness probe
    uv run poll_daily.py montenegro dim # just these
    uv run poll_daily.py --no-silver    # skip the new-listings silver step (LLM quota)

For each chain: probe it (freshness.py); if its stamp is from today and
newer than the one already ingested today, archive that chain, reseed
stores, parse it for today and remember the stamp, then silver for its new
listings and its gold sync (chain_pipeline.py). A chain that publishes
again later the same day is ingested again, except ONCE_A_DAY chains. Chains without a probe still go through
run_daily.py (which skips the probed ones).

From DEADLINE_HOUR on, a chain not ingested yet today is ingested whatever
its stamp says (stale, or no stamp found): a day with the previous list
beats a day with none, which is what the fixed 11:00 run used to store. A
fresh stamp later that day is newer, so it is ingested over it.

State per day: data/logs/poll_state_<date>.json ({chain: stamp ingested}).
"""
import json, sys
from datetime import datetime
from pathlib import Path

import archiver
import chain_pipeline
import freshness
import parse
import run_log
import seed_stores

STATE_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
# chains that republish during the day: take the first fresh list only
# (Spar's updated_at moved 11:18 -> 13:16 on 2026-11-03; a second ~40 min
# download for a few changed prices isn't worth it)
ONCE_A_DAY = {"spar"}
# Skopje hour after which a chain still not out today is taken as it is
DEADLINE_HOUR = 16


def main(chains: list[str] | None = None, silver: bool = True) -> None:
    now = datetime.now(freshness.SKOPJE)
    today = now.date()
    state_path = STATE_DIR / f"poll_state_{today:%Y%m%d}.json"
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    if archiver.TODAY != today:
        raise SystemExit(f"archiver date {archiver.TODAY} is not today {today} (run started before midnight?)")

    past_deadline = now.hour >= DEADLINE_HOUR
    due = []
    for r in freshness.probe(chains):
        if r["chain"] in state and (state[r["chain"]] == r["as_of"] or r["chain"] in ONCE_A_DAY):
            print(f"{r['chain']:11} already ingested today ({state[r['chain']]})")
            run_log.chain_probe(r["chain"], "already", as_of=state[r["chain"]])
        elif r["fresh"]:
            due.append(r)
            run_log.chain_probe(r["chain"], "due", as_of=r["as_of"])
        elif past_deadline and r["chain"] not in state:
            why = r["error"] or f"latest {r['as_of']}"
            print(f"{r['chain']:11} past {DEADLINE_HOUR}:00 and not out today ({why}): ingesting what is published")
            due.append({**r, "as_of": r["as_of"] or "deadline"})
            run_log.chain_probe(r["chain"], "deadline", as_of=r["as_of"], error=r["error"])
        elif r["error"]:
            print(f"{r['chain']:11} probe failed: {r['error']}")
            run_log.chain_probe(r["chain"], "probe_failed", error=r["error"])
        else:
            print(f"{r['chain']:11} not out yet (latest {r['as_of']})")
            run_log.chain_probe(r["chain"], "not_out", as_of=r["as_of"])
    if not due:
        return

    seed_stores.run([r["chain"] for r in due])  # a chain can open a store the same day it lists it
    for r in due:
        slug = r["chain"]
        print(f"{slug:11} as of {r['as_of']}: archiving", flush=True)
        try:
            archiver.run([slug])
        except SystemExit as e:  # archiver exits non-zero when the chain returned no files
            print(f"{slug:11} archive failed ({e}); will retry next poll")
            continue
        try:
            parse.run(today, today, {slug})
        except SystemExit as e:  # the chain's parse failed: not marked done, so the next poll retries it
            print(f"{slug:11} {e}; will retry next poll")
            continue
        state[slug] = r["as_of"]
        state_path.write_text(json.dumps(state, indent=1))  # after each chain: a crash keeps what's done
        # silver for its new listings and its gold sync, before the next chain
        chain_pipeline.after_parse(slug, today, silver)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--no-silver"]
    main(args or None, silver="--no-silver" not in sys.argv)
