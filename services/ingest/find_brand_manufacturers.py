#!/usr/bin/env python3
"""
Proposes the manufacturer (the company behind a brand — see services/api's
`manufacturers` table) for each brand, for human review. PROPOSES ONLY:
writes data/logs/brand_manufacturer_proposals.jsonl and touches no table.
Applying reviewed proposals is apply_brand_manufacturers.py.

The model sees each brand's own products (plus website/description when
known), not the name alone — a name-only brand check flagged real brands
as junk on 2026-09-27 (see CLAUDE.md "brand_cleanup/"). It must name the
brand OWNER, not an importer/distributor, and answer null for private
labels and brands it doesn't actually know.

Most-used brands first; skips brands that already have a manufacturer and
brands already asked (data/logs/brand_manufacturer_progress.txt), so a
throttled run just resumes. Stops a pass after 5 consecutive failures.

Run:
    LLM_MATCH_GEMINI_MODEL=gemini-3.1-flash-lite uv run find_brand_manufacturers.py --provider gemini
    uv run find_brand_manufacturers.py --provider gemini --limit 50 --min-products 3
"""

import argparse
import json
import re
from pathlib import Path

import db
from llm_match import _PROVIDERS

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
PROPOSALS = LOG_DIR / "brand_manufacturer_proposals.jsonl"
PROGRESS = LOG_DIR / "brand_manufacturer_progress.txt"
CHUNK = 25
EXAMPLES_PER_BRAND = 4

_SYSTEM_PROMPT = """\
You identify the MANUFACTURER (the company that owns/produces a brand) for \
brands sold in North Macedonian supermarkets and pharmacies. Each BRAND \
comes with real product listings (often Macedonian Cyrillic or \
transliterated Latin), and sometimes its website or a short description.

Rules:
- Name the brand OWNER / producer, not an importer, distributor or retailer.
  Examples: Milka -> Mondelez International; Livada -> Pomurske mlekarne; \
Vegeta -> Podravka; Plazma -> Bambi (Coca-Cola HBC); Скопско -> Pivara \
Skopje; Nivea -> Beiersdorf.
- If the brand IS the company (Podravka, Vitaminka, Swisslion), return that \
company name.
- Use the company's commonly used name, in Latin script, without legal \
suffixes (d.o.o., DOOEL, AG, Inc.).
- Private labels (a retail chain's own brand, e.g. Spar, Vero, KAM, Tinex \
house brands) -> manufacturer null, private_label true.
- If you do not actually KNOW the owner, return null. Never guess from the \
name's sound or language. A wrong company is worse than none.
- confidence: "high" only if you are sure (well-known brand/owner pair); \
"medium" if fairly sure; otherwise return null instead of "low".
- country: the manufacturer's home country in English, or null.

Respond ONLY with JSON:
{"results": [{"brand_id": "...", "manufacturer": "..." or null, \
"country": "..." or null, "confidence": "high"|"medium"|null, \
"private_label": true|false}]}
Include every BRAND id exactly once.
"""


def target_brands(conn, min_products: int, limit: int | None, done: set[str]) -> list[dict]:
    rows = conn.execute(
        """select b.id::text, b.canonical_name, b.website_url, left(b.description, 200), count(sp.id) n,
                  (array_agg(distinct sp.raw_string))[1:%s]
           from brands b join silver_products sp on sp.brand_id = b.id
           where b.manufacturer_id is null
           group by b.id having count(sp.id) >= %s
           order by n desc, b.canonical_name""",
        (EXAMPLES_PER_BRAND, min_products),
    ).fetchall()
    out = [
        {"id": r[0], "name": r[1], "website": r[2], "description": r[3], "products": r[4], "examples": r[5]}
        for r in rows
        if r[0] not in done
    ]
    return out[:limit] if limit else out


def build_prompt(batch: list[dict]) -> str:
    parts = []
    for b in batch:
        lines = [f"BRAND {b['id']}: {b['name']}"]
        if b["website"]:
            lines.append(f"  website: {b['website']}")
        if b["description"]:
            lines.append(f"  description: {b['description']}")
        lines += [f"  - {e}" for e in b["examples"]]
        parts.append("\n".join(lines))
    return "\n\n".join(parts)


def parse_response(text: str) -> list[dict]:
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    payload = json.loads(text)
    results = payload["results"] if isinstance(payload, dict) else payload
    return [r for r in results if isinstance(r, dict) and r.get("brand_id")]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--provider", default="gemini", choices=sorted(_PROVIDERS))
    ap.add_argument("--min-products", type=int, default=3)
    ap.add_argument("--limit", type=int, help="at most this many brands this run")
    args = ap.parse_args()
    caller = _PROVIDERS[args.provider]
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    done = set(PROGRESS.read_text().split()) if PROGRESS.exists() else set()

    with db.connect() as conn:
        targets = target_brands(conn, args.min_products, args.limit, done)
    chunks = [targets[i : i + CHUNK] for i in range(0, len(targets), CHUNK)]
    print(f"{len(targets)} brand(s) to ask, {len(chunks)} request(s)")

    found = asked = failures = 0
    for i, chunk in enumerate(chunks):
        by_id = {b["id"]: b for b in chunk}
        print(f"request {i + 1}/{len(chunks)} -> {args.provider}...", flush=True)
        try:
            results = parse_response(caller(build_prompt(chunk), _SYSTEM_PROMPT))
            failures = 0
        except Exception as e:  # noqa: BLE001
            print(f"  FAILED, skipping: {e}")
            failures += 1
            if failures >= 5:
                print("5 consecutive failures — provider throttled, stopping (safe to resume)")
                break
            continue
        answered = [r for r in results if r["brand_id"] in by_id]
        with PROPOSALS.open("a") as f:
            for r in answered:
                b = by_id[r["brand_id"]]
                rec = {
                    "brand_id": b["id"], "brand": b["name"], "products": b["products"],
                    "manufacturer": r.get("manufacturer") or None, "country": r.get("country") or None,
                    "confidence": r.get("confidence") or None, "private_label": bool(r.get("private_label")),
                }
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
                found += rec["manufacturer"] is not None
        with PROGRESS.open("a") as f:
            f.writelines(f"{r['brand_id']}\n" for r in answered)
        asked += len(answered)
    print(f"done: {asked} brand(s) answered, {found} with a proposed manufacturer -> {PROPOSALS}")


if __name__ == "__main__":
    main()
