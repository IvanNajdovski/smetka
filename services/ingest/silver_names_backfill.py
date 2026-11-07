"""Give every silver row a clean Macedonian name and an English name
(2026-10-08) — no model calls. Gold will inherit both from silver.

Per row, in order:
  1. English name: keep the row's own; else take its gold product's
     canonical_name_en (every member of a gold product is the same product).
  2. Macedonian name: if the row's name fails the name checks (raw ALL-CAPS
     words, Latin words, not grounded in the raw string, or not starting with
     its brand) and its gold product's name passes them, take the gold name.
  3. A Latin brand name inside the Macedonian name (its canonical_name_en or a
     Latin alias: "Nivea Протект") becomes the brand's Cyrillic name.
  4. Units become Cyrillic: г, кг, мл, л, см, мм, ком ("195g" -> "195г",
     "10count" -> "10ком"); in the English name "count" becomes "pcs".
  5. Spar's Latin-keyboard words (MAICA, ZA, SPANA]) become Cyrillic when
     the Cyrillic reading occurs in other chains' raw strings — the rule of
     cyrillize_spar_names.py.
What still has Latin words after that is reported, not guessed.

    uv run python silver_names_backfill.py            # dry run: counts + samples, plan in data/logs
    uv run python silver_names_backfill.py --apply
    uv run python silver_names_backfill.py --steps 1,4 --apply   # only these steps
"""

import argparse
import collections
import json
import random
import re
from datetime import datetime, timezone
from pathlib import Path

import db
from audit_silver_products import is_grounded
from categorize import _script_normalize as norm
from cyrillize_spar_names import LATIN_TOKEN, MIN_SEEN, SHORT_WORDS, SIZE_CODES, to_cyrillic

SYSTEM_ACTOR = "9df8c26c-fcb8-4988-b061-c797610e0a92"
LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"

CAPS_WORD = re.compile(r"\b[А-ЯЀЃЅЈЉЊЌЏ]{4,}\b")
LATIN_WORD = re.compile(r"(?<![\w-])[A-Za-zŠŽČĆĐšžčćđ][A-Za-zŠŽČĆĐšžčćđ'&]*(?![\w-])")
UNITS_CY = [(r"ml", "мл"), (r"kg", "кг"), (r"gr|g", "г"), (r"count", "ком"), (r"cm", "см"), (r"mm", "мм"), (r"l", "л")]
UNIT_RE = [(re.compile(rf"(?<=\d)\s?(?:{lat})\b", re.I), cy) for lat, cy in UNITS_CY]
GR_RE = re.compile(r"(?<=\d)\s?гр\b\.?")
EN_COUNT = re.compile(r"(?<=\d)\s?count\b", re.I)


def latin_words(name: str) -> list[str]:
    """Latin words that aren't codes or sizes (tokens with digits are skipped
    by the regex; AAA/XL stay)."""
    return [w for w in LATIN_WORD.findall(name or "") if w.lower() not in SIZE_CODES]


def name_problem(name: str | None, raw: str, brand: str | None) -> str | None:
    if not name:
        return "missing"
    if latin_words(name):
        return "latin"
    if CAPS_WORD.search(name):
        return "caps"
    if brand and not norm(name).startswith(norm(brand)):
        return "nobrand"
    if not is_grounded(name, raw)[0]:
        return "ungrounded"
    return None


def cyrillic_units(name: str) -> str:
    for rx, cy in UNIT_RE:
        name = rx.sub(cy, name)
    return GR_RE.sub("г", name)


def swap_latin_brand(name: str, bcn: str | None, latin_names: list[str]) -> str:
    if not bcn:
        return name
    for lat in sorted(latin_names, key=len, reverse=True):
        name = re.sub(rf"(?<![\w]){re.escape(lat)}(?![\w])", bcn, name, flags=re.I)
    return name


def spar_cyrillize(name: str, vocab: collections.Counter, keep: set[str]) -> str:
    out = []
    for i, tok in enumerate(name.split()):
        core = tok.strip(".,;:()/-*+")
        low = core.lower()
        if (len(core) < 2 or not LATIN_TOKEN.match(low) or not re.search(r"[a-z\]\[šžčćđ]", low)
                or norm(core) in keep or low in SIZE_CODES):
            out.append(tok)
            continue
        cyr = to_cyrillic(low)
        if (len(core) == 2 and cyr not in SHORT_WORDS) or vocab[cyr] < MIN_SEEN:
            out.append(tok)
            continue
        out.append(tok.replace(core, cyr.capitalize() if i == 0 else cyr))
    new = " ".join(out)
    return new[0].upper() + new[1:] if new else new


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--steps", default="1,2,3,4,5",
                    help="which of the numbered steps to run, e.g. 1,4 (2026-11-07: steps 2, 3 and 5 made "
                         "some names worse: doubled brands, half-Latin words)")
    args = ap.parse_args()
    run_steps = {int(x) for x in args.steps.split(",")}

    with db.connect() as conn:
        conn.execute("select set_config('smetka.actor_id', %s, false), set_config('smetka.actor_provider','',false), "
                     "set_config('smetka.actor_model','',false)", (SYSTEM_ACTOR,))
        vocab = collections.Counter()
        for (raw,) in conn.execute("""select s.raw_string from silver_products s join chains ch on ch.id = s.chain_id
                                      where ch.slug <> 'spar'"""):
            for tok in re.findall(r"[А-Яа-яЃѓЌќЉљЊњЏџЅѕЈј]{2,}", raw):
                vocab[tok.lower()] += 1
        all_brand_words = {norm(w) for cn, en in conn.execute("select canonical_name, canonical_name_en from brands")
                           for n in (cn, en) if n for w in n.split() if len(norm(w)) >= 3}
        rows = conn.execute("""
            select s.id::text, ch.slug, s.raw_string, s.canonical_name, s.canonical_name_en,
                   b.canonical_name, b.canonical_name_en,
                   coalesce((select array_agg(raw_text) from brand_aliases a where a.brand_id = b.id), '{}'),
                   g.canonical_name, g.canonical_name_en
            from silver_products s join chains ch on ch.id = s.chain_id
            left join brands b on b.id = s.brand_id
            left join silver_products_gold_product l on l.silver_product_id = s.id
            left join gold_products g on g.id = l.gold_product_id""").fetchall()

        steps = collections.Counter()
        samples = collections.defaultdict(list)
        changes = []
        left = collections.Counter()
        for sid, slug, raw, name, en, bcn, ben, aliases, gname, gen in rows:
            new, new_en = name, en
            if 1 in run_steps and not new_en and gen:
                new_en = gen
                steps["1 english from gold"] += 1
                samples["1 english from gold"].append((name, new_en))
            if new_en:
                fixed = EN_COUNT.sub(" pcs", new_en)
                if fixed != new_en:
                    new_en = fixed
            if 2 in run_steps and name_problem(new, raw, bcn) and gname and not name_problem(gname, raw, bcn):
                samples["2 name from gold"].append((new, gname))
                new = gname
                steps["2 name from gold"] += 1
            latin_names = [n for n in (ben, *aliases) if n and re.search(r"[A-Za-z]", n)]
            swapped = swap_latin_brand(new or "", bcn, latin_names) if 3 in run_steps else (new or "")
            if swapped != (new or ""):
                samples["3 latin brand -> cyrillic"].append((new, swapped))
                steps["3 latin brand -> cyrillic"] += 1
                new = swapped
            united = cyrillic_units(new or "") if 4 in run_steps else (new or "")
            if united != (new or ""):
                samples["4 units -> cyrillic"].append((new, united))
                steps["4 units -> cyrillic"] += 1
                new = united
            if 5 in run_steps and slug == "spar" and latin_words(new):
                keep = {norm(w) for n in (bcn, ben, *aliases) if n for w in n.split()} | all_brand_words
                cyr = spar_cyrillize(new, vocab, keep)
                if cyr != new:
                    samples["5 spar keyboard -> cyrillic"].append((new, cyr))
                    steps["5 spar keyboard -> cyrillic"] += 1
                    new = cyr
            for w in latin_words(new):
                left[w.upper()] += 1
            if latin_words(new):
                steps["still has latin words"] += 1
            if new != name or new_en != en:
                changes.append({"id": sid, "chain": slug, "raw": raw, "old": name, "new": new, "old_en": en, "new_en": new_en})

        print(f"{len(rows)} silver row(s); {len(changes)} would change")
        for k in sorted(steps):
            print(f"  {k}: {steps[k]}")
        print("most common Latin words left:", ", ".join(f"{w}={n}" for w, n in left.most_common(30)))
        random.seed(8)
        for k in sorted(samples):
            print(f"\n== {k}")
            for old, nw in random.sample(samples[k], min(12, len(samples[k]))):
                print(f"  {str(old)[:55]:55} -> {nw}")
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        plan = LOG_DIR / f"silver_names_backfill_{'applied' if args.apply else 'plan'}_{stamp}.json"
        plan.write_text(json.dumps(changes, ensure_ascii=False, indent=1))
        print(f"\nplan: {plan}")
        if not args.apply:
            return
        with conn.cursor() as cur:
            cur.executemany("update silver_products set canonical_name = %s, canonical_name_en = %s where id = %s",
                            [(c["new"], c["new_en"], c["id"]) for c in changes])
        conn.commit()
        print(f"updated {len(changes)} row(s)")


if __name__ == "__main__":
    main()
