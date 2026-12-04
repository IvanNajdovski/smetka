"""Check a decisions file against the exported files before pushing it.
Standard library only, no database.

    python3 review/makers/check_decisions.py review/makers/decisions/batch-01.jsonl
    python3 review/brand-makers/check_decisions.py review/brand-makers/decisions/batch-01.jsonl

Exits 1 and lists every problem; fix them all before you push.
"""

import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).parent
MODE = HERE.name  # "makers" or "brand-makers"
URL = re.compile(r"^https?://\S+$")
KINDS = {"manufacturer", "distributor", "brand_owner"}
REGION = {"MK", "RS", "HR", "SI", "BA", "ME", "XK", "AL", "BG", "GR"}


def load(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def main(path: pathlib.Path) -> int:
    batch = re.search(r"batch-\d+", path.name)
    if not batch:
        print("name the file after its batch: decisions/batch-NN.jsonl")
        return 1
    cases = load(HERE / "cases" / f"{batch.group(0)}.jsonl")
    companies = {c["id"] for c in load(HERE / "companies.jsonl")}
    brands = {b["id"] for b in load(HERE / "brands.jsonl")}
    if MODE == "makers":
        batch_makers = {c["maker"]["id"] for c in cases}
        batch_brands = {b["id"] for c in cases for b in c["brands"]}
        listings = {}
        golds = {s["gold_id"] for c in cases for b in c["brands"] for s in b["samples"]}
    else:
        batch_makers = set()
        batch_brands = {c["id"] for c in cases}
        listings = {li["silver_id"]: c["id"] for c in cases for p in c["products"] for li in p["listings"]}
        golds = {p["gold_id"] for c in cases for p in c["products"]}

    problems, rows = [], []
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if line.strip():
            try:
                rows.append((n, json.loads(line)))
            except json.JSONDecodeError as e:
                problems.append(f"line {n}: bad JSON ({e})")

    new_companies, new_brands = set(), set()
    for n, d in rows:
        t = d.get("type")
        if t == "new_company":
            for f in ("key", "name", "name_en", "country", "kind", "evidence_url"):
                if not d.get(f):
                    problems.append(f"line {n}: new_company needs {f}")
            if d.get("kind") and d["kind"] not in KINDS:
                problems.append(f"line {n}: kind must be one of {sorted(KINDS)}")
            if d.get("key") in new_companies:
                problems.append(f"line {n}: new_company key {d['key']} defined twice")
            new_companies.add(d.get("key"))
        elif t == "new_brand":
            for f in ("key", "name", "name_en", "evidence_url"):
                if not d.get(f):
                    problems.append(f"line {n}: new_brand needs {f}")
            if d.get("key") in new_brands:
                problems.append(f"line {n}: new_brand key {d['key']} defined twice")
            new_brands.add(d.get("key"))
        for f in ("evidence_url", "website", "maker_evidence_url", "distributor_evidence_url"):
            if d.get(f) and not URL.match(d[f]):
                problems.append(f"line {n}: {f} is not a URL")

    def company_ref(n, v, field):
        if v.startswith("new:"):
            if v[4:] not in new_companies:
                problems.append(f"line {n}: {field} {v} has no new_company line")
        elif v not in companies:
            problems.append(f"line {n}: {field} {v} is not in companies.jsonl")

    seen_makers, seen_brands, seen_listings = set(), set(), set()
    for n, d in rows:
        t = d.get("type")
        if t in ("new_company", "new_brand"):
            continue
        if t == "maker":
            if MODE != "makers":
                problems.append(f"line {n}: maker lines belong to review/makers")
                continue
            mid = d.get("maker_id")
            if mid not in batch_makers:
                problems.append(f"line {n}: maker {mid} is not in this batch")
            if mid in seen_makers:
                problems.append(f"line {n}: maker {mid} has two lines")
            seen_makers.add(mid)
            if d.get("verdict") not in ("ok", "fix", "merge", "delete"):
                problems.append(f"line {n}: maker verdict must be ok, fix, merge or delete")
            if d.get("kind") and d["kind"] not in KINDS:
                problems.append(f"line {n}: kind must be one of {sorted(KINDS)}")
            if d.get("verdict") == "merge":
                company_ref(n, d.get("merge_into") or "", "merge_into")
            if d.get("verdict") in ("fix", "merge", "delete") and not d.get("why"):
                problems.append(f"line {n}: say why")
            if d.get("verdict") == "fix" and not d.get("evidence_url"):
                problems.append(f"line {n}: a fix needs evidence_url")
            continue
        if t == "brand":
            bid = d.get("brand_id")
            if bid not in batch_brands:
                problems.append(f"line {n}: brand {bid} is not in this batch")
            if bid in seen_brands:
                problems.append(f"line {n}: brand {bid} has two lines")
            seen_brands.add(bid)
            maker = d.get("maker", "keep")
            if maker not in ("keep", "unknown"):
                company_ref(n, maker, "maker")
                if not d.get("maker_evidence_url"):
                    problems.append(f"line {n}: a maker needs maker_evidence_url")
            dist = d.get("distributor", "unknown")
            if dist not in ("unknown", "none"):
                company_ref(n, dist, "distributor")
                if d.get("distributor_country") not in REGION:
                    problems.append(f"line {n}: distributor_country must be one of {sorted(REGION)}")
                if not d.get("distributor_evidence_url"):
                    problems.append(f"line {n}: a distributor needs distributor_evidence_url")
            if MODE == "brand-makers" and maker in ("keep", "unknown") and dist == "unknown" and not d.get("note"):
                problems.append(f"line {n}: nothing found? say what you searched in note")
            continue
        if t == "listing":
            if MODE != "brand-makers":
                problems.append(f"line {n}: listing lines belong to review/brand-makers (put brand doubts in the brand note)")
                continue
            sid = d.get("silver_id")
            if sid not in listings:
                problems.append(f"line {n}: silver_id {sid} is not in this batch")
            if sid in seen_listings:
                problems.append(f"line {n}: silver_id {sid} has two lines")
            seen_listings.add(sid)
            b = d.get("brand")
            if not d.get("unsure"):
                if b is None:
                    problems.append(f"line {n}: listing needs brand (an id, new:<key> or none) or unsure: true")
                elif b.startswith("new:"):
                    if b[4:] not in new_brands:
                        problems.append(f"line {n}: brand {b} has no new_brand line")
                elif b != "none" and b not in brands:
                    problems.append(f"line {n}: brand {b} is not in brands.jsonl")
                elif b == listings.get(sid):
                    problems.append(f"line {n}: the listing already has that brand; leave it out")
            if not d.get("why"):
                problems.append(f"line {n}: say why")
            continue
        if t == "gold":
            if d.get("gold_id") not in golds:
                problems.append(f"line {n}: gold {d.get('gold_id')} is not in this batch")
            if d.get("issue") not in ("mixed", "name", "size", "other"):
                problems.append(f"line {n}: gold issue must be mixed, name, size or other")
            if not d.get("why"):
                problems.append(f"line {n}: say why")
            continue
        problems.append(f"line {n}: unknown type {t!r}")

    if MODE == "makers":
        for m in sorted(batch_makers - seen_makers):
            problems.append(f"maker {m} has no maker line (one per maker, verdict ok when all is right)")
    for b in sorted(batch_brands - seen_brands):
        problems.append(f"brand {b} has no brand line (one per brand)")
    for p in problems[:200]:
        print(p)
    if len(problems) > 200:
        print(f"... and {len(problems) - 200} more")
    if problems:
        return 1
    print(f"OK: {len(rows)} lines")
    return 0


if __name__ == "__main__":
    sys.exit(main(pathlib.Path(sys.argv[1])))
