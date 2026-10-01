"""Turn Spar's Latin-typed Macedonian back into Cyrillic inside
silver_products.canonical_name — no model calls.

Spar's feed types Macedonian on a Latin keyboard layout (MAICA MAШKA,
SIREWE, SPANA], ZA SUPA), so ~13,800 of its 17,400 silver names read
"Maica maШka 034" next to every other chain's Cyrillic. A blind
transliteration would also mangle real Latin words (brands like Oreo or
Wilkinson, codes like H88-42, English words). So a token is converted only
when its Cyrillic reading is a word that actually occurs in the OTHER
chains' Cyrillic raw strings (at least MIN_SEEN times) — the corpus itself
decides what is Macedonian. The row's own brand words are never touched.

    uv run python cyrillize_spar_names.py            # dry run: counts + samples
    uv run python cyrillize_spar_names.py --apply
"""

import argparse
import collections
import json
import re
from datetime import datetime, timezone
from pathlib import Path

import db
from categorize import _script_normalize as norm

SYSTEM_ACTOR = "9df8c26c-fcb8-4988-b061-c797610e0a92"
LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
MIN_SEEN = 2

# Spar's layout: Ш/Ч/Ж already Cyrillic; W=њ, Q=љ, X=џ, ]=ќ, [=ѓ, Y=ѕ; plus
# the occasional real Latin diacritic
LAT2CYR = dict(zip("abvgdezijklmnoprstufhcwqx][yšžčćđ", "абвгдезијклмнопрстуфхцњљџќѓѕшжчќѓ"))
SIZE_CODES = {"aaa", "aa", "xxl", "xl", "xxxl", "lr", "pvc"}
SHORT_WORDS = {"за", "со", "во", "на", "од", "до", "по", "вц", "ќе", "ги"}
LATIN_TOKEN = re.compile(r"^[a-zšžčćđшчж\]\[]+$")


def to_cyrillic(token: str) -> str:
    return "".join(LAT2CYR.get(ch, ch) for ch in token.lower())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    with db.connect() as conn:
        conn.execute("select set_config('smetka.actor_id', %s, false), set_config('smetka.actor_provider','',false), "
                     "set_config('smetka.actor_model','',false)", (SYSTEM_ACTOR,))
        vocab = collections.Counter()
        for (raw,) in conn.execute(
                """select s.raw_string from silver_products s join chains ch on ch.id = s.chain_id
                   where ch.name <> 'Spar'"""):
            for tok in re.findall(r"[А-Яа-яЃѓЌќЉљЊњЏџЅѕЈј]{2,}", raw):
                vocab[tok.lower()] += 1

        # every brand's own name, in any script — a sub-brand inside a name
        # ("Milka Oreo") stays as written
        all_brand_words = {norm(w) for cn, en in conn.execute("select canonical_name, canonical_name_en from brands")
                           for n in (cn, en) if n for w in n.split() if len(norm(w)) >= 3}
        rows = conn.execute(
            """select s.id, s.canonical_name, b.canonical_name, b.canonical_name_en,
                      coalesce((select array_agg(raw_text) from brand_aliases a where a.brand_id = b.id), '{}')
               from silver_products s join chains ch on ch.id = s.chain_id left join brands b on b.id = s.brand_id
               where ch.name = 'Spar' and s.canonical_name ~ '[A-Za-z]{2,}'"""
        ).fetchall()

        changes, kept = [], collections.Counter()
        for sid, name, bcn, ben, aliases in rows:
            brand_words = {norm(w) for n in (bcn, ben, *aliases) if n for w in n.split()}
            out, changed = [], False
            for i, tok in enumerate(name.split()):
                core = tok.strip(".,;:()/-*+")
                low = core.lower()
                if (len(core) < 2 or not LATIN_TOKEN.match(low) or not re.search(r"[a-z\]\[šžčćđ]", low)
                        or norm(core) in brand_words or norm(core) in all_brand_words
                        or low in SIZE_CODES):
                    out.append(tok)
                    continue
                cyr = to_cyrillic(low)
                # a Title-case first word is a brand left in an old name
                # ("Sprint", "Sola"); Spar's own product words are ALL CAPS
                if i == 0 and core != core.upper():
                    out.append(tok)
                    continue
                # two letters: only prepositions — AA/DK/AD are sizes and codes
                if len(core) == 2 and cyr not in SHORT_WORDS:
                    out.append(tok)
                    continue
                if vocab[cyr] >= MIN_SEEN:
                    new = cyr.capitalize() if i == 0 else cyr
                    out.append(tok.replace(core, new))
                    changed = True
                else:
                    out.append(tok)
                    kept[low] += 1
            if changed:
                new_name = " ".join(out)
                # keep "Brand rest": capitalise the first word after nothing else
                new_name = new_name[0].upper() + new_name[1:]
                if new_name != name:
                    changes.append({"id": str(sid), "old": name, "new": new_name})

        print(f"{len(rows)} Spar name(s) with Latin words; {len(changes)} would change")
        print("most common Latin words left as they are:", ", ".join(f"{w}={n}" for w, n in kept.most_common(25)))
        import random
        random.seed(5)
        for c in random.sample(changes, min(40, len(changes))):
            print(f"  {c['old'][:48]:48} -> {c['new']}")
        if not args.apply or not changes:
            return
        with conn.cursor() as cur:
            cur.executemany("update silver_products set canonical_name = %s where id = %s",
                            [(c["new"], c["id"]) for c in changes])
        conn.commit()

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    log = LOG_DIR / f"spar_names_cyrillized_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}.json"
    log.write_text(json.dumps(changes, ensure_ascii=False, indent=1))
    print(f"renamed {len(changes)} row(s); log {log}")


if __name__ == "__main__":
    main()
