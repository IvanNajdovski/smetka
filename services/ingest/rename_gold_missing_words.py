"""Gold names missing their product word ("ГЛЕЈД Рефил Зен" -> "ГЛЕЈД
Освежувач Рефил Зен"): Gemini rewrites from the members' listings, mechanical
checks (brand lead, sizes/codes kept, no word dropped, no new Latin), then a
second model family (OpenRouter) judges; only "better" is applied. Only gold
names change: the app shows them, and matching reads raw listings.

  PYTHONPATH=. uv run python rename_gold_missing_words.py sample N   plan for a sample (60% multi-chain)
  PYTHONPATH=. uv run python rename_gold_missing_words.py all        plan for every candidate
  PYTHONPATH=. uv run python rename_gold_missing_words.py apply PLAN write the plan's approved rows
  ... --silver                                                      same for silver (silver_candidates.json,
                                                                    held chains' in-scope names, 2026-10-14)

Inputs and state live in data/logs/gold_rename/: candidates.json (gold names
missing every member's head word, from the 2026-10-13 scan), and per-model
answer caches, so a run stopped by quota (2 failed batches in a row) resumes
where it stopped. A name changed since the scan is skipped. 2026-10-13
sample of 100: 67 applied, ~1 in 15 of those clumsy, none judged wrong."""
import json, random, re, sys, time
from pathlib import Path
from rapidfuzz import fuzz
import db
from llm_match import _PROVIDERS
from categorize import _script_normalize as norm

LOGS = Path(__file__).resolve().parents[2] / 'data' / 'logs'
SP = LOGS / 'gold_rename'  # candidates.json, per-model answer caches, plans

REWRITE = (
    "You fix Macedonian product display names in a grocery catalog. Each item has the current name, the brand, and the "
    "chains' original listings (Macedonian; Spar types Cyrillic on a Latin keyboard: W=њ, Q=љ, X=џ, ]=ќ, [=ѓ, Ш/Ч/Ж as is). "
    "Many names lack the product type the listings state (\"ГЛЕЈД Рефил Зен\" should be \"ГЛЕЈД Освежувач Рефил Зен\"). "
    "Rules: keep the brand first exactly as it is written in the current name, in capitals; then words capitalized; keep "
    "every piece of information the current name has (variant, flavour, colour, size, count) and its size text unchanged; "
    "add the product type from the listings right after the brand; fix a word misspelled against the listings; turn "
    "leftover Latin-keyboard words into Cyrillic; never add a word that is not in the listings; never translate. "
    "If the name already says what the product is, answer \"fine\". "
    "JSON only: {\"results\":[{\"id\":\"g0\",\"verdict\":\"fine|fix\",\"name\":\"...\"}]}")
JUDGE = (
    "You check renamed Macedonian grocery product names against the chains' listings. For each item compare OLD and NEW. "
    "\"better\": NEW says what the product is more clearly and is correct; \"same\": no real difference; \"worse\": NEW "
    "is wrong, loses information, or adds something the listings don't say. JSON only: "
    "{\"results\":[{\"id\":\"g0\",\"verdict\":\"better|same|worse\"}]}")


def ask(provider, system, items, cache_name):
    """items carry "key" (stable, cached by it) and "id" (short, in the prompt)."""
    cache_path = SP / f"{cache_name}.json"
    cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    todo = [x for x in items if x["key"] not in cache]
    fails = 0
    for i in range(0, len(todo), 40):
        chunk = todo[i:i + 40]
        keys = {x["id"]: x["key"] for x in chunk}
        chunk = [{k: v for k, v in x.items() if k != "key"} for x in chunk]
        prompt = "\n".join(json.dumps(x, ensure_ascii=False) for x in chunk)
        for _ in range(3):
            try:
                text = re.sub(r"^```(?:json)?|```$", "", _PROVIDERS[provider](prompt, system).strip()).strip()
                for r in json.loads(text)["results"]:
                    if r.get("id") in keys:
                        cache[keys[r["id"]]] = r
                cache_path.write_text(json.dumps(cache, ensure_ascii=False))
                fails = 0
                break
            except Exception as e:
                print(provider, i, "failed:", str(e)[:100], flush=True); time.sleep(5)
        else:
            fails += 1
            if fails >= 2:  # quota gone: stop, rerun later resumes
                print(provider, "stopping: 2 batches failed in a row", flush=True); break
        print(provider, "batch", i, len(cache), flush=True)
    return {x["id"]: cache[x["key"]] for x in items if x["key"] in cache}


def lead(name):
    toks = name.split()
    k = 0
    while k < len(toks) and toks[k].isupper() and re.search(r"[^\W\d_]{2}", toks[k]):
        k += 1
    return " ".join(toks[:k])


def check(old, new):
    flags = []
    if lead(new) != lead(old):  # capitals read as the brand: never add, drop or grow them
        flags.append("brand lead changed")
    rest_old = [norm(w) for w in old.split()[len(lead(old).split()):]]
    rest_new = [norm(w) for w in new.split()[len(lead(new).split()):]]
    if any(fuzz.ratio(norm(b), w) >= 80 and not any(fuzz.ratio(norm(b), x) >= 80 for x in rest_old)
           for b in lead(old).split() if len(b) >= 3 for w in rest_new):
        flags.append("brand repeated")
    sizes = [t for t in old.split() if re.search(r"\d", t)]
    if any(t not in new.split() for t in sizes):
        flags.append("size or code changed")
    if re.search(r"[A-Za-z]", re.sub(r"\S*\d\S*", "", new)) and not re.search(r"[A-Za-z]", re.sub(r"\S*\d\S*", "", old)):
        flags.append("latin added")
    nw = [norm(w) for w in new.split()]
    lost = [w for w in old.split() if not re.search(r"\d", w) and len(norm(w)) >= 3
            and not any(fuzz.ratio(norm(w), x) >= 75 for x in nw)]
    if lost:
        flags.append("dropped: " + ", ".join(lost))
    return flags


SILVER = "--silver" in sys.argv  # silver names of chains held out of gold (they seed gold names on sync)
TABLE = "silver_products" if SILVER else "gold_products"
PREFIX = "silver_" if SILVER else ""


def plan(cands):
    with db.connect() as c:
        info = {r[0]: r[1:] for r in c.execute(f"""select g.id::text, b.canonical_name, g.canonical_name from {TABLE} g
            left join brands b on b.id=g.brand_id where g.id::text = any(%s)""", ([x["id"] for x in cands],))}
    cands = [x for x in cands if x["id"] in info and info[x["id"]][1] == x["name"]]  # unchanged since the scan
    items = [{"id": f"g{k}", "key": x["id"] + "|" + x["name"], "name": x["name"], "brand": info[x["id"]][0], "listings": [r[:120] for r in x["raws"][:4]]}
             for k, x in enumerate(cands)]
    rew = ask("gemini", REWRITE, items, "rewrite_gemini")
    out, judge_items = [], []
    for k, x in enumerate(cands):
        r = rew.get(f"g{k}") or {}
        new = (r.get("name") or "").strip()
        p = {"id": x["id"], "old": x["name"], "new": None, "verdict": r.get("verdict"), "flags": [], "raws": x["raws"][:4], "chains": x["chains"]}
        if r.get("verdict") == "fix" and new and new != x["name"]:
            p["new"], p["flags"] = new, check(x["name"], new)
            if not p["flags"]:
                judge_items.append({"id": f"g{k}", "key": x["id"] + "|" + new, "old": x["name"], "new": new, "listings": p["raws"]})
        out.append(p)
    jud = ask("openrouter", JUDGE, judge_items, "judge_openrouter")
    for k, p in enumerate(out):
        p["judge"] = (jud.get(f"g{k}") or {}).get("verdict")
        p["apply"] = bool(p["new"] and not p["flags"] and p["judge"] == "better")
    return out


if __name__ == "__main__":
    cmd = sys.argv[1]
    cands = json.load(open(SP / f"{PREFIX}candidates.json"))
    if cmd == "apply":
        pl = json.load(open(sys.argv[2]))
        with db.connect() as c:
            n = sum(c.execute(f"update {TABLE} set canonical_name=%s where id=%s and canonical_name=%s",
                              (p["new"], p["id"], p["old"])).rowcount for p in pl if p["apply"])
            c.commit()
        out = LOGS / f"{PREFIX}gold_rename_{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}.json"
        out.write_text(json.dumps([p for p in pl if p["apply"]], ensure_ascii=False, indent=0))
        print(n, TABLE, "names written; log", out); sys.exit()
    if cmd == "sample":
        random.seed(13)
        n = int(sys.argv[2])
        multi = [x for x in cands if x["chains"] > 1] or cands[:0]
        single = [x for x in cands if x["chains"] == 1]
        cands = random.sample(multi, int(n * .6)) + random.sample(single, n - int(n * .6))
    pl = plan(cands)
    path = SP / f"{PREFIX}plan_{cmd}.json"
    path.write_text(json.dumps(pl, ensure_ascii=False, indent=0))
    import collections
    print({"fine": sum(p["verdict"] == "fine" for p in pl), "rewritten": sum(bool(p["new"]) for p in pl),
           "failed checks": sum(bool(p["flags"]) for p in pl), "judge": dict(collections.Counter(p["judge"] for p in pl if p["new"] and not p["flags"])),
           "would apply": sum(p["apply"] for p in pl)}, path)
