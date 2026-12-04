"""Check a decisions file against its batch before pushing it.
Standard library only, no database.

    python3 review/merges/check_decisions.py review/merges/decisions/batch-01.jsonl

Exits 1 and lists every problem; fix them all before you push.
"""

import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).parent
VERDICTS = {"ok", "split", "unsure"}


def main(path: pathlib.Path) -> int:
    batch = re.search(r"batch-\d+", path.name)
    if not batch:
        print("name the file after its batch: decisions/batch-NN.jsonl")
        return 1
    cases = {}
    for line in (HERE / "cases" / f"{batch.group(0)}.jsonl").read_text(encoding="utf-8").splitlines():
        if line.strip():
            c = json.loads(line)
            cases[c["gold_id"]] = {m["silver_id"] for m in c["listings"]}
    problems, seen = [], set()
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            d = json.loads(line)
        except json.JSONDecodeError as e:
            problems.append(f"line {n}: bad JSON ({e})"); continue
        if d.get("type") != "gold":
            problems.append(f"line {n}: type must be \"gold\""); continue
        gid = d.get("gold_id")
        if gid not in cases:
            problems.append(f"line {n}: gold_id {gid} is not in {batch.group(0)}"); continue
        if gid in seen:
            problems.append(f"line {n}: gold_id {gid} decided twice")
        seen.add(gid)
        if d.get("verdict") not in VERDICTS:
            problems.append(f"line {n}: verdict must be one of {sorted(VERDICTS)}")
        if not str(d.get("why", "")).strip():
            problems.append(f"line {n}: why is required")
        if d.get("verdict") == "split":
            groups = d.get("groups")
            if not isinstance(groups, list) or len(groups) < 2 or not all(isinstance(g, list) and g for g in groups):
                problems.append(f"line {n}: split needs groups: two or more non-empty lists of silver ids"); continue
            flat = [s for g in groups for s in g]
            if len(flat) != len(set(flat)):
                problems.append(f"line {n}: a silver id is in two groups")
            missing, extra = cases[gid] - set(flat), set(flat) - cases[gid]
            if missing:
                problems.append(f"line {n}: groups leave out {sorted(missing)}")
            if extra:
                problems.append(f"line {n}: not listings of this gold product: {sorted(extra)}")
        elif "groups" in d:
            problems.append(f"line {n}: groups only go with verdict split")
    for gid in sorted(set(cases) - seen):
        problems.append(f"missing a line for gold_id {gid}")
    if problems:
        print("\n".join(problems))
        return 1
    print(f"OK: {len(seen)} gold products")
    return 0


if __name__ == "__main__":
    sys.exit(main(pathlib.Path(sys.argv[1])))
