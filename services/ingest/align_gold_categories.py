"""Give every listing of a gold product the same subcategory (built
2026-10-10).

Chains file the same product under sibling subcategories (juice vs.
nectars, shampoo vs. hair care; Ramstore files many plain products under
"Сет - ..." gift-set categories). Gold takes the members' most common
category, so a two-chain tie can leave the gold product in the wrong one
(a sardine under Tuna).

For each gold product whose silver members disagree, a model picks one of
the subcategories the members already use (never a new one), given the
listings' raw names. Two models from different families answer; then:
  - both agree, and it's a tie or the pick agrees with the majority: every
    member and the gold product get the pick;
  - the models disagree, the pick goes against a clear majority, or it is a
    "Сет - ..." (gift set) category while no listing says set/pack: nothing
    is written; it goes in the report for a person and, with --apply, into
    gold_category_hints, which /admin/to-review shows first.

Single models made real mistakes in a 50-product trial (gpt-oss put a bath
foam under gift sets; Gemini is best but its free quota ran out after one
batch), hence two.

    uv run align_gold_categories.py               # dry run: plan + report (Nemotron + Poolside Laguna on OpenRouter)
    uv run align_gold_categories.py --apply       # same, then write
    uv run align_gold_categories.py --apply --plan data/logs/align_gold_categories_<ts>.json
                                                  # write a saved plan, no model calls
"""

import argparse
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import db
import llm_match
from llm_match import _PROVIDERS, _chunks
from categorize import _parse_json

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
CHUNK = 25
_SET_WORDS = re.compile(r"сет|set|комплет|komplet|пакет|paket|подар|podar|\+", re.I)

SYSTEM_PROMPT = """You file grocery and drugstore products in North Macedonia into subcategories.
Each product below is ONE product sold by several chains; its listings are the chains' raw names
(Macedonian, sometimes Latin-typed). The chains filed it under different subcategories. Pick the
single subcategory that fits the product best, from that product's own options only.
"Сет - ..." (set) categories are only for gift sets or bundles of several different items.
Answer JSON only: {"p0": "c1", "p1": "c0", ...}"""


def disagreeing(conn) -> dict[str, dict]:
    rows = conn.execute(
        """with m as (
             select l.gold_product_id gid, sp.id sid, sp.category_id cid, sp.raw_string, c.slug
             from silver_products_gold_product l
             join silver_products sp on sp.id = l.silver_product_id
             join chains c on c.id = sp.chain_id
             where sp.category_id is not null)
           select m.gid::text, g.canonical_name, g.category_id::text, m.sid::text, m.cid::text, m.raw_string, m.slug
           from m join gold_products g on g.id = m.gid
           where m.gid in (select gid from m group by gid having count(distinct cid) > 1)
           order by 1, 7"""
    ).fetchall()
    golds: dict[str, dict] = {}
    for gid, name, gcat, sid, cid, raw, slug in rows:
        g = golds.setdefault(gid, {"name": name, "gold_category": gcat, "members": []})
        g["members"].append({"sid": sid, "cid": cid, "raw": raw, "chain": slug})
    return golds


def category_names(conn) -> dict[str, tuple[str, str]]:
    return {i: (n, e or "") for i, n, e in conn.execute("select id::text, name, name_en from categories").fetchall()}


def build_prompt(batch: list[tuple[str, dict]], names: dict) -> tuple[str, dict]:
    keys = {}
    lines = []
    for i, (gid, g) in enumerate(batch):
        opts = sorted({m["cid"] for m in g["members"]})
        keys[f"p{i}"] = (gid, {f"c{j}": cid for j, cid in enumerate(opts)})
        lines.append(f"p{i}: {g['name']}")
        lines += [f"  listing ({m['chain']}): {m['raw']}" for m in g["members"]]
        lines += [f"  c{j}: {names[cid][0]} / {names[cid][1]}" for j, cid in enumerate(opts)]
    return "\n".join(lines), keys


def decide(golds: dict, names: dict, provider: str, model: str | None) -> dict[str, str]:
    """{gold id: category id}. Each model's answers are saved after every
    batch, so a run stopped by a quota picks up where it left off."""
    if model:
        setattr(llm_match, f"{provider.upper()}_MODEL", model)
    used = model or getattr(llm_match, f"{provider.upper()}_MODEL", provider)
    cache = LOG_DIR / f"align_gold_categories_picks_{provider}_{re.sub(r'[^a-z0-9.-]+', '_', used.lower())}.json"
    saved: dict[str, str] = json.loads(cache.read_text()) if cache.exists() else {}
    call = _PROVIDERS[provider]
    picks = {gid: cid for gid, cid in saved.items() if gid in golds}
    items = [(gid, g) for gid, g in golds.items() if gid not in picks]
    print(f"{provider} {used}: {len(picks)} already answered, {len(items)} to ask")
    for n, batch in enumerate(_chunks(items, CHUNK)):
        prompt, keys = build_prompt(batch, names)
        try:
            answer = _parse_json(call(prompt, SYSTEM_PROMPT))
        except Exception as e:  # noqa: BLE001 — a failed batch is left for the next run
            print(f"  batch {n} failed: {e}")
            continue
        for p, (gid, opts) in keys.items():
            if answer.get(p) in opts:
                picks[gid] = saved[gid] = opts[answer[p]]
        cache.write_text(json.dumps(saved))
        print(f"  batch {n + 1}/{-(-len(items) // CHUNK)}: {len(picks)} decided")
    return picks


def plan(golds: dict, picks: dict, second: dict, names: dict) -> list[dict]:
    out = []
    for gid, g in golds.items():
        votes = Counter(m["cid"] for m in g["members"])
        (top, n_top), *rest = votes.most_common()
        majority = top if n_top * 2 > sum(votes.values()) else None
        pick = picks.get(gid)
        is_set = pick and names[pick][0].startswith("Сет -")
        kind = ("undecided" if not pick or not second.get(gid)
                else "models-disagree" if pick != second[gid]
                else "against-majority" if majority and pick != majority
                else "set-without-set" if is_set and not any(_SET_WORDS.search(m["raw"]) for m in g["members"])
                else "apply")
        out.append({"gold": gid, "name": g["name"], "pick": pick, "second": second.get(gid), "majority": majority, "kind": kind,
                    "gold_category": g["gold_category"],
                    "move": [m["sid"] for m in g["members"] if pick and m["cid"] != pick],
                    "members": g["members"]})
    return out


def report(entries: list[dict], names: dict, stamp: str) -> Path:
    kinds = Counter(e["kind"] for e in entries)
    lines = [f"# Gold category alignment {stamp}", "",
             ", ".join(f"{k} {n}" for k, n in kinds.most_common()), ""]
    moves = Counter((m["cid"], e["pick"]) for e in entries if e["kind"] == "apply"
                    for m in e["members"] if m["cid"] != e["pick"])
    lines += ["## Listings moved, by from → to", "", "| from | to | listings |", "|---|---|---|"]
    lines += [f"| {names[a][0]} | {names[b][0]} | {n} |" for (a, b), n in moves.most_common()]
    for kind, title in (("models-disagree", "Models disagree (not written)"),
                        ("against-majority", "Models went against the majority (not written)"),
                        ("set-without-set", "Gift-set category but no listing says set (not written)"),
                        ("undecided", "No answer (not written)")):
        sel = [e for e in entries if e["kind"] == kind]
        if sel:
            lines += ["", f"## {title}: {len(sel)}", ""]
            for e in sel:
                pick = names[e["pick"]][0] if e["pick"] else "-"
                if e.get("second") and e["second"] != e["pick"]:
                    pick += f" / {names[e['second']][0]}"
                lines.append(f"- {e['name']}: pick {pick}; " +
                             "; ".join(f"{m['chain']} `{m['raw']}` {names[m['cid']][0]}" for m in e["members"]))
    out = LOG_DIR / f"align_gold_categories_{stamp}.md"
    out.write_text("\n".join(lines) + "\n")
    return out


def apply(conn, entries: list[dict]) -> tuple[int, int]:
    """Writes the settled products; leaves a hint (gold_category_hints) on
    the rest for /admin/to-review."""
    silver = gold = 0
    for e in entries:
        if e["kind"] != "apply":
            conn.execute(
                """insert into gold_category_hints (gold_product_id, suggested_category_id, second_category_id, reason)
                   select %s, %s, %s, %s where exists (select 1 from gold_products where id = %s)
                   on conflict (gold_product_id) do update set suggested_category_id = excluded.suggested_category_id,
                     second_category_id = excluded.second_category_id, reason = excluded.reason, created_at = now()""",
                (e["gold"], e["pick"], e.get("second"), e["kind"], e["gold"]))
            continue
        conn.execute("delete from gold_category_hints where gold_product_id = %s", (e["gold"],))
        if e["move"]:
            silver += conn.execute("update silver_products set category_id = %s where id::text = any(%s)",
                                   (e["pick"], e["move"])).rowcount
        gold += conn.execute("update gold_products set category_id = %s where id = %s and category_id is distinct from %s",
                             (e["pick"], e["gold"], e["pick"])).rowcount
    conn.commit()
    return silver, gold


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--provider", default="openrouter")
    ap.add_argument("--model", default="nvidia/nemotron-3-super-120b-a12b:free")
    ap.add_argument("--second-provider", default="openrouter")
    ap.add_argument("--second-model", default="poolside/laguna-s-2.1:free")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--plan", help="a saved plan JSON to apply (skips the model)")
    ap.add_argument("--limit", type=int)
    args = ap.parse_args()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    LOG_DIR.mkdir(parents=True, exist_ok=True)

    with db.connect(args.provider) as conn:
        names = category_names(conn)
        if args.plan:
            entries = json.loads(Path(args.plan).read_text())
        else:
            golds = disagreeing(conn)
            if args.limit:
                golds = dict(list(golds.items())[: args.limit])
            print(f"{len(golds)} gold product(s) with listings in different subcategories")
            first = decide(golds, names, args.provider, args.model)
            second = decide(golds, names, args.second_provider, args.second_model)
            entries = plan(golds, first, second, names)
            (LOG_DIR / f"align_gold_categories_{stamp}.json").write_text(json.dumps(entries, ensure_ascii=False))
        print(f"report: {report(entries, names, stamp)}")
        print(dict(Counter(e["kind"] for e in entries)))
        if args.apply:
            s, g = apply(conn, entries)
            print(f"wrote {s} silver row(s), {g} gold product(s)")


if __name__ == "__main__":
    main()
