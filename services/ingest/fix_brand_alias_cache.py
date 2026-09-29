"""One-off remediation, 2026-09-23: the full-corpus grounding audit
(audit_silver_products.py) found that several historical brand-conflation
fixes (Fino/Pedigree, Nena/Маја, Stolichnaya/Diplomático — all documented
in this file's own CLAUDE.md) corrected the affected PRODUCT rows but
never cleaned the underlying brand_aliases CACHE — so known_brand_id()
keeps returning the same wrong brand_id for the same raw_text forever,
regardless of which LLM provider processes a future row. Confirmed live:
reprocessing the 1,204 rows deleted by the grounding-audit reset produced
the IDENTICAL "Nutela -> Moët & Chandon" wrong mapping again, on both
Gemini and Groq, because brand_aliases still had raw_text="Nutela"
cached to Moët & Chandon's id from the original bad extraction run.

This script re-runs the same grounding check against brand_aliases.raw_text
vs. its resolved brand's canonical_name (not silver_products.canonical_name
vs. raw_string — a different table, same underlying check) and deletes
every flagged row EXCEPT a small hand-verified whitelist of legitimate
same-brand-different-script matches and the Disney-franchise-character
pattern (Mickey Mouse/Lilo & Stitch/Frozen/Winnie the Pooh all correctly
resolve to brand "Дизни"/Disney — confirmed by direct inspection, not a
mismatch, just zero shared text between a character name and "Disney").

Deleting a legitimate alias is cheap and self-healing (the next real
occurrence just costs one extra LLM brand-resolve call); leaving a
confirmed-bad one is a permanent, silent, recurring corruption. The
asymmetry is why this defaults to delete-unless-whitelisted rather than
the more usual "flag only" pattern this codebase's other audit scripts
use — flagging alone wouldn't stop the poisoning."""

import db
from audit_silver_products import is_grounded

# Hand-verified during this remediation, 2026-09-23 — every entry here was
# individually checked against real product context before whitelisting,
# not just pattern-matched. Same-script-only differences (a plain
# transliteration or Cyrillic/Latin spelling of the identical real brand)
# and the Disney-franchise-character pattern (a character name correctly
# resolving to the studio/rights-holder brand).
_WHITELIST_RAW_TEXT = {
    # Disney franchise characters -> Дизни (Disney) — real, correct
    "Ститч", "Стич", "СТИЧ", "Лило Стич", "Лило,Стич", "Лило и Стич",
    "ЛИЛО И СТИЧ", "Лило", "Лили/Стич", "Фрозен", "ФРОЗЕН", "Фроузен",
    "Мики Маус", "МИКИ МАУС", "Мики", "МИКИ",
    # Same real brand, script/spelling variant only
    "Хајнц", "ХАЈНЦ", "Неквик", "Ајфон", "Вини Пу", "Гуд", "ГУД",
    "Дејзи", "ДЕЈЗИ", "Вош енд го", "ВОШ ЕНД ГО", "Вош Енд Го",
    "ХЕПИ КАУ", "Хепи Кау", "HEPI KAU", "Мекејн", "Меккејн",
    "Олд Пајлотс", "ОЛД ПАЈЛОТС", "Бејлис", "Olvejs", "Олбејс",
    # Confirmed live in this session (real manufacturer-brand
    # relationships, not mismatches) — see
    # silver_products_quality_audit_followup.md's false-positive notes
    "Монте", "Рафаело",
    # Documented intentional historical fix (services/api/CLAUDE.md) —
    # Eco York was a canonical_name artifact, Dove is the real brand
    "Еко Јорк",
}


def main() -> None:
    with db.connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                select ba.id, ba.raw_text, b.canonical_name, b.id
                from brand_aliases ba
                join brands b on b.id = ba.brand_id
                """
            )
            rows = cur.fetchall()

        print(f"checking {len(rows)} brand_aliases row(s)...")
        to_delete = []
        for alias_id, raw_text, brand_name, brand_id in rows:
            if raw_text in _WHITELIST_RAW_TEXT:
                continue
            grounded, score = is_grounded(brand_name, raw_text)
            if not grounded:
                to_delete.append((alias_id, raw_text, brand_name, score))

        print(f"\n{len(to_delete)} alias row(s) to delete (not whitelisted, fails grounding):\n")
        for alias_id, raw_text, brand_name, score in sorted(to_delete, key=lambda x: x[3]):
            print(f"  [{score:3d}] raw_text={raw_text!r} -> brand={brand_name!r}")

        ids = [row[0] for row in to_delete]
        with conn.cursor() as cur:
            cur.execute("delete from brand_aliases where id = any(%s)", (ids,))
            deleted = cur.rowcount
        conn.commit()
        print(f"\ndeleted {deleted} brand_aliases row(s)")


if __name__ == "__main__":
    main()
