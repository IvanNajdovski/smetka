#!/usr/bin/env python3
"""LLM-based verification pass over EXISTING products.canonicalNameEn
values — checks each English rendering against its Macedonian Cyrillic
canonicalName for accuracy, and (unlike a per-product check in isolation)
checks a whole batch together so the model can catch the same Macedonian
term getting translated inconsistently across different products.

Real motivating example, found live 2026-08-31 by manual inspection of
llm_match.py's new `backfill-en` output: "7Дејс Кроасан со Миди 60г" (a
7Days croissant, "Миди" meaning the MIDI/mini pack-size line 7Days sells,
the same word correctly rendered as "Midi" in sibling products like "7
Дејс Миди Какао" -> "7 Days Midi Cocoa") got translated as "7Days Croissant
with Midge Berries 60g" — the model read "Миди" as a flavor/ingredient
("miди" ~ "midge") instead of the pack-size line, in that one request,
despite translating the identical word correctly elsewhere. A single-
product-at-a-time check can't catch this class of error at all (there's
nothing wrong with that one product examined alone) — it only shows up as
a cross-product inconsistency, which is why this batches many products per
request and asks the model to review them together.

Reuses llm_match.py's provider plumbing (_PROVIDERS, _post_with_retry,
call_gemini/call_openrouter/call_llm) rather than duplicating it.

Unlike audit_brand_consistency.py (flags a product_aliases row's confidence
for a later re-resolve pass, never writes a correction itself), this
DIRECTLY corrects products.canonicalNameEn when the model proposes a fix —
canonicalName (the Cyrillic source of truth) is never touched, so a bad
correction here is just as recoverable as the original value was (rerun
backfill-en or this audit again), unlike a wrong product MERGE which is
much harder to undo blind.

Run:
    uv run audit_en_names.py --provider gemini --dry-run   # preview prompts, no API calls
    uv run audit_en_names.py --provider gemini --fallback-provider openrouter
        # real run — reviewing with a DIFFERENT model than the one that
        # generated the names (backfill-en's default is minimax via
        # openrouter) gives a real shot at catching that model's own
        # systematic mistranslations, rather than having it grade its own
        # work; --fallback-provider covers Gemini's free tier's irregular
        # quota (see llm_match.py's own notes on that) so a request that
        # can't get through Gemini still gets checked, just by minimax
        # instead of being skipped outright.
"""

import argparse
import json

import db
from llm_match import _PROVIDERS

PRODUCTS_PER_REQUEST = 60

_SYSTEM_PROMPT = """\
You review English translations of Macedonian Cyrillic retail product \
names, from a North Macedonia grocery/pharmacy price dataset. Each PRODUCT \
below gives its Cyrillic canonical_name and the canonical_name_en currently \
stored for it.

Check each canonical_name_en for:
- Mistranslation of any word (misreading a pack-size/line word as a \
flavor/ingredient, or vice versa, is a common failure mode — e.g. "Миди" \
meaning a MIDI/mini pack-size line read as an unrelated word).
- Inconsistency with how the SAME Macedonian word/term is translated in \
OTHER products in this same batch — the batch is deliberately given to you \
together so you can compare; if most products translate a term one way and \
one product translates it differently, the outlier is very likely wrong.
- A dropped or invented brand/flavor/size that isn't in the Cyrillic name.

Do NOT flag: stylistic differences, word order, or minor rephrasing that \
still accurately conveys the same product (brand + line + flavor/variant + \
size).

Respond with ONLY a JSON object, no prose, matching this shape:
{"results": [
  {"id": "...", "ok": true},
  {"id": "...", "ok": false, "corrected_name_en": "..."}
]}
Include every PRODUCT id exactly once. For an ok product, omit \
"corrected_name_en" entirely.
"""


def named_products(conn, like: str | None = None) -> list[tuple[str, str, str]]:
    sql = "select id, canonical_name, canonical_name_en from products where canonical_name_en is not null"
    params: tuple = ()
    if like:
        sql += " and canonical_name ilike %s"
        params = (f"%{like}%",)
    sql += " order by canonical_name"
    rows = conn.execute(sql, params).fetchall()
    return [(str(pid), name, name_en) for pid, name, name_en in rows]


def build_audit_prompt(products: list[tuple[str, str, str]]) -> str:
    lines = []
    for product_id, name, name_en in products:
        lines.append(f'PRODUCT id="{product_id}" canonical_name={name!r} canonical_name_en={name_en!r}')
    return "\n".join(lines)


def parse_audit_response(text: str) -> list[dict]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        raise ValueError(f"{e} | context: ...{text[start:end]!r}...") from e
    return payload["results"]


def correct_name_en(conn, product_id: str, name: str, corrected: str) -> None:
    conn.execute(
        "update products set canonical_name_en = %s where id = %s",
        (corrected, product_id),
    )
    print(f"  corrected {name!r} -> {corrected!r}")


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def run(
    provider: str,
    like: str | None = None,
    dry_run: bool = False,
    fallback_provider: str | None = None,
) -> None:
    caller = _PROVIDERS[provider]
    fallback_caller = _PROVIDERS[fallback_provider] if fallback_provider else None
    with db.connect() as conn:
        products = named_products(conn, like)
        print(f"{len(products)} product(s) with an English name to check")

        groups = list(_chunks(products, PRODUCTS_PER_REQUEST))
        print(f"grouped into {len(groups)} requests")

        total_corrected = consecutive_failures = 0
        for i, group in enumerate(groups):
            prompt = build_audit_prompt(group)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(groups)} ({len(group)} products) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(groups)} ({len(group)} products) -> {provider}...")
            try:
                results = parse_audit_response(caller(prompt, _SYSTEM_PROMPT))
            except Exception as e:
                if fallback_caller is not None:
                    print(f"  {provider} failed ({e}), falling back to {fallback_provider}...")
                    try:
                        results = parse_audit_response(fallback_caller(prompt, _SYSTEM_PROMPT))
                    except Exception as e2:
                        print(f"  FAILED, skipping this request: {e2}")
                        consecutive_failures += 1
                        if consecutive_failures >= 5:
                            print(
                                f"5 consecutive failures — aborting rest of the run "
                                f"({len(groups) - i - 1} requests left unprocessed, safe to resume later)"
                            )
                            break
                        continue
                else:
                    print(f"  FAILED, skipping this request: {e}")
                    consecutive_failures += 1
                    if consecutive_failures >= 5:
                        print(
                            f"5 consecutive failures — aborting rest of the run "
                            f"({len(groups) - i - 1} requests left unprocessed, safe to resume later)"
                        )
                        break
                    continue
            consecutive_failures = 0

            # str(pid) already applied in named_products() — psycopg returns
            # uuid columns as real uuid.UUID objects, not strings; comparing
            # those against LLM JSON string ids without coercion silently
            # drops every match rather than raising (see categorize.py's/
            # audit_brand_consistency.py's own notes on this exact bug).
            by_id = {pid: name for pid, name, _ in group}
            for r in results:
                if r.get("ok", True):
                    continue
                product_id = r.get("id")
                if product_id not in by_id:
                    continue
                corrected = r.get("corrected_name_en")
                if not corrected:
                    continue
                correct_name_en(conn, product_id, by_id[product_id], corrected)
                total_corrected += 1

            conn.commit()

        if not dry_run:
            print(f"{total_corrected} product(s) had their English name corrected")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only check products whose canonical_name contains this substring")
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument(
        "--fallback-provider",
        choices=sorted(_PROVIDERS),
        help="if --provider fails a request (e.g. Gemini's irregular free-tier quota), "
        "retry that same request with this provider instead of skipping it",
    )
    parser.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")
    args = parser.parse_args()
    run(args.provider, args.like, args.dry_run, args.fallback_provider)
