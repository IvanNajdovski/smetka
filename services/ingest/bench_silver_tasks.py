"""Benchmark one silver task with one model on the hand-labelled reference
set (tests/fixtures/reference_silver.json), from the raw listing text only.
Read-only: the connection is rolled back; nothing is written but a log.

    uv run bench_silver_tasks.py category --provider groq --model openai/gpt-oss-120b
    uv run bench_silver_tasks.py en --provider openrouter --model google/gemma-4-31b-it:free

Tasks (each a pipeline step on its own, called as the pipeline calls it):
  category  categorize.classify_products_two_stage (department, then subcategory)
  en        translate_silver_names.translate (English display name)

Scoring against the labels: a row whose field was judged right counts as
truth for that field; a row labelled wrong counts the step as "fixed" when
it lands on the expected value, "repeated" when it gives the same wrong
value again. English names are compared by content words (folded), and
every row that differs is listed for reading by hand.

Writes data/logs/bench/<task>__<provider>__<model>.json (answers + score).
"""

import argparse
import json
import re
import time
from pathlib import Path

import db
import llm_match
from categorize import classify_products_two_stage, load_main_categories, out_of_scope_main_ids
from llm_match import _PROVIDERS

ROOT = Path(__file__).resolve().parent
REF = ROOT / "tests" / "fixtures" / "reference_silver.json"
OUT = ROOT.parents[1] / "data" / "logs" / "bench"
MODEL_SETTING = {"groq": "GROQ_MODEL", "workers_ai": "WORKERS_AI_MODEL", "openrouter": "OPENROUTER_MODEL",
                 "gemini": "GEMINI_MODEL", "mistral": "MISTRAL_MODEL", "nvidia": "NVIDIA_MODEL"}
STOP = {"with", "and", "for", "of", "the", "in", "a", "an", "pcs", "ml", "l", "g", "kg", "x"}


def labels(r: dict, field: str) -> tuple[str | None, str | None]:
    for lab in r["labels"]:
        if lab["field"] == field:
            return lab["verdict"], lab["expected"]
    return None, None


def words(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", (s or "").lower()) if w not in STOP and not w.isdigit()}


def ask_with_retry(fn, row: int):
    """fn() with retries on errors; None once a daily quota is reached, so
    the rows answered so far are still scored."""
    for attempt in range(4):
        try:
            return fn()
        except llm_match.DailyQuotaExhausted as e:
            print(f"  daily quota reached at row {row}; scoring the rows answered so far ({str(e)[:80]})", flush=True)
            return None
        except Exception as e:  # noqa: BLE001
            print(f"  row {row}: {type(e).__name__} {str(e)[:120]}; retry", flush=True)
            time.sleep(15 * (attempt + 1))
    return {}


def bench_category(conn, caller, ref: list[dict], chunk: int) -> dict:
    cat = {r[0]: r[1:] for r in conn.execute(
        "select c.id::text, c.name, coalesce(p.name, c.name) from categories c left join categories p on p.id = c.parent_id")}
    by_name = {}
    for cid, (name, _) in cat.items():
        by_name.setdefault(name, cid)
    current = dict(conn.execute("select id::text, category_id::text from silver_products where id::text = any(%s)",
                                ([r["id"] for r in ref],)))
    main_cats, oos = load_main_categories(conn), out_of_scope_main_ids(conn)
    got: dict[str, str | None] = {}
    batch = [(r["id"], r["raw"], None) for r in ref]
    tried: set[str] = set()
    for i in range(0, len(batch), chunk):
        part = batch[i:i + chunk]
        res = ask_with_retry(lambda: classify_products_two_stage(conn, caller, part, main_cats, oos), i)
        if res is None:
            break
        got.update(res)
        tried.update(p[0] for p in part)
        print(f"  {min(i + chunk, len(batch))}/{len(batch)}", flush=True)
    ref = [r for r in ref if r["id"] in tried]
    score = {"ok_rows": 0, "ok_same": 0, "ok_same_department": 0, "none": 0,
             "wrong_rows": 0, "fixed": 0, "repeated": 0, "changed": 0}
    rows = []
    for r in ref:
        verdict, expected = labels(r, "category")
        new, cur = got.get(r["id"]), current.get(r["id"])
        if new is None:
            score["none"] += 1
        if verdict is None:
            score["ok_rows"] += 1
            score["ok_same"] += new == cur
            score["ok_same_department"] += bool(new and cur and cat[new][1] == cat[cur][1])
        elif verdict == "wrong":
            score["wrong_rows"] += 1
            exp = by_name.get((expected or "").split(" / ")[0])
            if new == cur:
                score["repeated"] += 1
            elif exp and new == exp:
                score["fixed"] += 1
            else:
                score["changed"] += 1
        if new != cur:
            rows.append({"raw": r["raw"], "label": verdict or "ok", "current": " > ".join(reversed(cat[cur])) if cur else None,
                         "new": " > ".join(reversed(cat[new])) if new else None, "expected": expected})
    return {"score": {"rows_answered": len(ref), **score}, "differences": rows}


def bench_en(conn, provider: str, model: str | None, ref: list[dict], chunk: int) -> dict:
    from translate_silver_names import translate
    meta = {sid: (ben, cname) for sid, ben, cname in conn.execute(
        """select s.id::text, b.canonical_name_en, c.name from silver_products s left join brands b on b.id = s.brand_id
           left join categories c on c.id = s.category_id where s.id::text = any(%s)""", ([r["id"] for r in ref],))}
    got: dict[str, dict] = {}
    tried: set[str] = set()
    for i in range(0, len(ref), chunk):
        part = [{"id": r["id"], "name": r["name"], "ben": meta[r["id"]][0], "cat": meta[r["id"]][1], "raw": r["raw"]}
                for r in ref[i:i + chunk]]
        res = ask_with_retry(lambda: translate(provider, part, {}, model), i)
        if res is None:
            break
        got.update(res)
        tried.update(p["id"] for p in part)
        print(f"  {min(i + chunk, len(ref))}/{len(ref)}", flush=True)
    ref = [r for r in ref if r["id"] in tried]
    score = {"ok_rows": 0, "ok_close": 0, "none": 0, "wrong_rows": 0, "fixed": 0, "repeated": 0, "changed": 0}
    rows = []
    for r in ref:
        verdict, expected = labels(r, "name_en")
        new = (got.get(r["id"]) or {}).get("en")
        if not new:
            score["none"] += 1
            continue
        cur = r["name_en"] or ""
        if verdict in (None, "style"):
            score["ok_rows"] += 1
            a, b = words(new), words(cur)
            close = bool(a | b) and len(a & b) / len(a | b) >= 0.6
            score["ok_close"] += close
            if not close:
                rows.append({"raw": r["raw"], "label": "ok", "current": cur, "new": new})
        elif verdict == "wrong":
            score["wrong_rows"] += 1
            a, b, e = words(new), words(cur), words(expected or "")
            if a == b:
                score["repeated"] += 1
            elif e and len(a & e) / len(a | e) >= 0.6:
                score["fixed"] += 1
            else:
                score["changed"] += 1
            rows.append({"raw": r["raw"], "label": "wrong", "current": cur, "new": new, "expected": expected})
    return {"score": {"rows_answered": len(ref), **score}, "differences": rows}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("task", choices=["category", "en"])
    ap.add_argument("--provider", required=True, choices=sorted(_PROVIDERS))
    ap.add_argument("--model")
    ap.add_argument("--chunk", type=int, default=10)
    args = ap.parse_args()
    if args.model and args.provider in MODEL_SETTING:
        setattr(llm_match, MODEL_SETTING[args.provider], args.model)
    model = args.model or getattr(llm_match, MODEL_SETTING.get(args.provider, ""), args.provider)
    ref = json.load(open(REF))["rows"]
    started = time.time()
    with db.connect(args.provider) as conn:
        try:
            if args.task == "category":
                result = bench_category(conn, _PROVIDERS[args.provider], ref, args.chunk)
            else:
                result = bench_en(conn, args.provider, args.model, ref, args.chunk)
        finally:
            conn.rollback()
    result.update({"task": args.task, "provider": args.provider, "model": model, "seconds": round(time.time() - started)})
    OUT.mkdir(parents=True, exist_ok=True)
    dest = OUT / f"{args.task}__{args.provider}__{re.sub(r'[^A-Za-z0-9.-]+', '-', model)}.json"
    dest.write_text(json.dumps(result, ensure_ascii=False, indent=1))
    print(json.dumps({"model": model, **result["score"], "seconds": result["seconds"]}, ensure_ascii=False))
    print(dest)


if __name__ == "__main__":
    main()
