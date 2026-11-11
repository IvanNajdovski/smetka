"""What happens to one chain right after its price list is parsed: silver
for its new listings, then gold `sync` for its rows not yet in gold. Called
by run_daily.py (per chain as its download ends) and poll_daily.py (per
polled chain), so a chain reaches gold within minutes of its parse instead
of waiting for the slowest chain.

The passes that compare chains (multi-chain-merge, the splits, the brand
sync, English names, quality checks, snapshot) stay in run_gold_daily.sh,
which the API scheduler starts once every chain is in for the day
(day_complete.py). Its own `sync` picks up whatever a per-chain sync left.

One gold writer at a time: the per-chain sync and run_gold_daily.sh share
data/logs/gold.lock. The per-chain sync never waits for it (a poll must not
sit behind an hours-long gold job): when the lock is taken it skips, and
the gold job's own sync takes those rows.

    uv run chain_pipeline.py zito [YYYY-MM-DD]
"""

import fcntl
import os
import subprocess
import sys
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
GOLD_LOCK = HERE.parent.parent / "data" / "logs" / "gold.lock"
# gold's model (llm_match's default), not new_listings' silver model, which
# new_listings puts in this process's environment
GOLD_MODEL = "gemini-3.1-flash-lite"


@contextmanager
def gold_lock_or_skip():
    """Yields True holding the gold lock, False if another gold writer has it."""
    GOLD_LOCK.parent.mkdir(parents=True, exist_ok=True)
    with open(GOLD_LOCK, "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
            return
        try:
            yield True
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def gold_sync(chain: str) -> None:
    """build_gold_products.py sync for one chain, in a child process so a
    crash or quota stop there never stops the price import."""
    with gold_lock_or_skip() as held:
        if not held:
            print(f"{chain}: gold is busy (gold.lock); its rows go in with the day's gold job")
            return
        env = {**os.environ, "LLM_MATCH_GEMINI_MODEL": GOLD_MODEL, "PYTHONUNBUFFERED": "1"}
        r = subprocess.run([sys.executable, "build_gold_products.py", "sync", "--provider", "gemini", "--chains", chain],
                           cwd=HERE, env=env, check=False)
        if r.returncode != 0:
            print(f"{chain}: gold sync exited {r.returncode}; the day's gold job retries")


def after_parse(chain: str, day: date, silver: bool = True) -> None:
    """Silver for the chain's new listings, then its gold sync. Never raises:
    the import goes on to the next chain whatever happens here."""
    import new_listings  # sets the silver model in os.environ on import

    if not silver:
        return
    try:
        new_listings.run(day, chains=[chain])
    except Exception as e:  # noqa: BLE001
        print(f"{chain}: silver step failed: {e!r}")
    try:
        gold_sync(chain)
    except Exception as e:  # noqa: BLE001
        print(f"{chain}: gold sync failed: {e!r}")


if __name__ == "__main__":
    after_parse(sys.argv[1], datetime.strptime(sys.argv[2], "%Y-%m-%d").date() if len(sys.argv) > 2 else date.today())
