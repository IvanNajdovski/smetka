#!/usr/bin/env python3
"""The two-level category taxonomy (main department -> subcategory) and the
classifiers built on it.

- classify_products_two_stage(): what build_silver_products.py and the
  backfill/audit scripts use to file a product.
- OUT_OF_SCOPE_MAIN_CATEGORIES / out_of_scope_main_ids(): the comparison
  scope.
- The `sync`/`assign-parents`/`consolidate-*`/`force-seed` subcommands
  maintain the taxonomy itself from raw per-chain category strings (only
  ramstore, kipper, stokomak, vero and zito have real category text; KAM's
  "description" is a product name, dim/zurmarket have none).

CategoryCluster/parse_category_response are deliberately separate from any
product-matching shapes.

Run:
    uv run categorize.py sync --provider openrouter --dry-run
    uv run categorize.py assign-parents --provider openrouter
"""

import argparse
import json
import re
from dataclasses import dataclass

from rapidfuzz import fuzz, process

import db
from brand_logos import cyrillic_to_latin
from llm_match import _PROVIDERS, DailyQuotaExhausted

CATEGORY_CHAINS = {"ramstore", "kipper", "stokomak", "vero", "zito"}

# category strings have no size to block on, so chunk flatly; bounded so one
# answer can't overflow the token ceiling
MAX_STRINGS_PER_REQUEST = 150
MAX_EXISTING_SHOWN = 60
FUZZY_MERGE_THRESHOLD = 90

_SYSTEM_PROMPT = """\
You cluster raw Macedonian retail CATEGORY labels (from different \
supermarket chains' own price-list category columns) into a canonical, \
TWO-LEVEL grocery category taxonomy: a broad main category (e.g. \
"Алкохолни пијалоци" / Alcoholic Drinks), and a more specific subcategory \
under it (e.g. "Вотка" / Vodka).

Rules:
- Group raw strings that describe the SAME real-world grocery subcategory, \
regardless of wording, abbreviation, punctuation, or which chain wrote it \
(e.g. "ЗЕЛЕНЧУК СВЕЖ" and "СВЕЖ ЗЕЛЕНЧУК" and "ЗЕЛЕНЧУК - ЗЕЛЕНЧУК СВЕЖ" \
are all the same subcategory: fresh vegetables).
- Keep subcategories at a sensible grocery-aisle granularity — not so \
broad that unrelated products end up together (e.g. don't merge "fresh \
fruit" with "canned fruit", don't merge "shampoo" with "soap"), not so \
narrow that near-identical shelf categories fail to merge.
- name / name_en: a clean subcategory name — name in Macedonian Cyrillic, \
the same language as the input labels (this is for the North Macedonia \
market, do NOT translate name into English), name_en a separate English \
rendering of the same subcategory.
- main_category_name / main_category_name_en: the broader parent group \
this subcategory belongs under, same language split. Keep this genuinely \
broad (10-30 main categories total across the whole taxonomy is the right \
ballpark, not one per subcategory) — e.g. "Пиво", "Вино", "Вотка", "Ракија" \
should probably all share ONE main category like "Алкохолни пијалоци", not \
each get their own.
- If EXISTING SUBCATEGORIES are given, reuse an existing one's id for a \
cluster that is the same real subcategory instead of naming it again — set \
existing_category_id to that id (name/name_en are then ignored). Otherwise \
set existing_category_id to null and provide name/name_en.
- If EXISTING MAIN CATEGORIES are given, reuse an existing one's id in \
main_category_id when the subcategory genuinely belongs under it instead \
of inventing a new synonym for the same broad group — set main_category_id \
to that id (main_category_name/_en are then ignored). Otherwise set \
main_category_id to null and provide main_category_name/main_category_name_en.
- If a subcategory genuinely doesn't fit any sensible broad group (a \
one-off/miscellaneous item), use a catch-all main category — reuse one \
named "Останато" / "Other" from EXISTING MAIN CATEGORIES if one is listed, \
otherwise create it with that exact name/name_en. Don't stretch an \
unrelated main category to fit, and don't invent a new narrow main \
category for a single miscellaneous subcategory.

Respond with ONLY a JSON object, no prose, matching this shape:
{"clusters": [
  {"name": "...", "name_en": "...", "existing_category_id": "...or null", \
"main_category_id": "...or null", "main_category_name": "...or null", \
"main_category_name_en": "...or null", \
"members": ["<raw string exactly as given>", ...]}
]}
Every input string must appear in exactly one cluster's "members".
"""

_ASSIGN_PARENTS_SYSTEM_PROMPT = """\
You group existing Macedonian grocery SUBCATEGORIES under broad main \
categories (e.g. "Вотка", "Ракија", "Пиво" -> main category "Алкохолни \
пијалоци" / Alcoholic Drinks). Keep main categories genuinely broad — \
10-30 total across the whole taxonomy is the right ballpark, not one per \
subcategory.

If EXISTING MAIN CATEGORIES are given, reuse an existing one's id \
(main_category_id) instead of inventing a new synonym for the same broad \
group. Otherwise set main_category_id to null and provide \
main_category_name/main_category_name_en (Macedonian Cyrillic / English).
If a subcategory genuinely doesn't fit any sensible broad group (a \
one-off/miscellaneous item), use a catch-all main category — reuse one \
named "Останато" / "Other" from EXISTING MAIN CATEGORIES if one is listed, \
otherwise create it with that exact name/name_en. Don't stretch an \
unrelated main category to fit, and don't invent a new narrow main \
category for a single miscellaneous subcategory.

Respond with ONLY a JSON object, no prose, matching this shape:
{"assignments": [
  {"subcategory_id": "...", "main_category_id": "...or null", \
"main_category_name": "...or null", "main_category_name_en": "...or null"}
]}
Include every SUBCATEGORY id exactly once.
"""


_CLASSIFY_SYSTEM_PROMPT = """\
You classify existing Macedonian retail PRODUCTS (by name) into an \
ALREADY-ESTABLISHED category taxonomy. Every product below currently has \
NO category at all — usually because it comes from a chain whose price \
list has no category column of its own (KAM, dim, zurmarket), not because \
it's a strange or nonsensical item.

You are given a fixed list of EXISTING subcategories (id + name). Your \
job: for each product, pick the id of the EXISTING subcategory that best \
fits it, judging by the product name alone. Do NOT invent a new category \
and do NOT propose a new name — only use an id from the list given. \
Products span every department a supermarket/general-goods store carries \
(food, drinks, household, cosmetics, toys, clothing, electronics, etc.), \
so pick whichever given subcategory is the closest real match even for \
non-food items.

If NONE of the given subcategories are a reasonable fit for a product, \
set category_id to null rather than guessing at the closest-sounding one.

Respond with ONLY a JSON object, no prose, matching this shape:
{"assignments": [{"id": "<product id>", "category_id": "<one of the given subcategory ids>" or null}]}
Every input product id must appear exactly once in "assignments".
"""

_MAIN_CLASSIFY_SYSTEM_PROMPT = """\
You classify Macedonian retail PRODUCTS (by name) into a small, fixed set \
of top-level store DEPARTMENTS (e.g. "Пијалоци"/Beverages, "Слатки и \
десерти"/Sweets & Desserts, "Облека и обувки"/Clothing & Footwear). This \
is a coarse, department-level decision only — you are NOT picking a \
specific shelf category, just which department a product would be found \
in inside a supermarket/general-goods store.

You are given a fixed list of EXISTING departments (id + "Macedonian name / \
English name"). Pick the id of the department the product most plausibly \
belongs to, judging by the product name alone — every real product belongs \
to SOME department here, so only use null if the product name is too \
garbled/ambiguous to judge at all, not merely because no department feels \
like a perfect match (a specific-enough department will be chosen in a \
later step).

How to judge:
- Decide by WHAT THE PRODUCT IS — its type noun (t-shirt, shampoo, whisky, \
biscuits, detergent) — not by descriptive words. Flavor, scent, color, \
pattern and variant words (peppermint, vanilla, lemon, jasmine, pink, \
"forest fruit") describe a variant and must NOT pull a product into another \
department: a peppermint-colored t-shirt is still clothing, a vanilla \
pudding is still a dessert.
- Product names are often Macedonian written in Latin letters or in mixed \
script — read them as Macedonian: MAICA = маица (t-shirt), ШALVARI = \
шалвари (trousers), KILOTI = килоти (panties), ЧORAPI = чорапи (socks), \
KAPA = капа (cap), GRADNIK = градник (bra), BISKVITI = бисквити (biscuits), \
ZAЧIN = зачин (spice), OMEKNUVAЧ = омекнувач (fabric softener).
- Read the WHOLE name before deciding — a single word can mislead when \
taken alone: "МОЛИВ ЗА УСНИ/ОЧИ" (MOLIV ZA USNI) is a lip/eye pencil = \
cosmetics, not stationery; "ТАКО ШКОЛКИ" are taco shells = food, not \
seafood; "МОДАР ДОМАТ" is aubergine, not tomato; a "ЗАПАЛКА" (lighter) \
belongs with tobacco products.
- "Останато / Other" is ONLY for products that fit none of the other \
departments (books, party balloons, keychains, sports gear...). It is never \
a fallback for a product you're unsure about: any food ingredient or dish \
(pasta, noodles, flour, rice, pastry, ready meals), drink, household or \
cleaning item, personal-care item, baby item or pet item must go to its own \
department, even if the exact kind of product is unfamiliar.
- Anything alcoholic (whisky, vodka, gin, rum, brandy, rakija, wine, beer, \
liqueur, sparkling wine — including a bottle sold with glasses, and \
brand-only names like Ballantine's, Johnnie Walker, Jack Daniel's, \
Jägermeister) belongs to "Алкохолни пијалоци / Alcoholic Beverages", \
never to "Пијалоци / Beverages", which is for NON-alcoholic drinks only.

Respond with ONLY a JSON object, no prose, matching this shape:
{"assignments": [{"id": "<product id>", "category_id": "<one of the given department ids>" or null}]}
Every input product id must appear exactly once in "assignments".
"""

_SECTIONED_CLASSIFY_SYSTEM_PROMPT = """\
You classify Macedonian retail PRODUCTS (by name) into an ALREADY-ESTABLISHED \
subcategory taxonomy. Each product's store DEPARTMENT has already been decided.

The input is split into DEPARTMENT sections. Each section lists that \
department's EXISTING SUBCATEGORIES (id + name) followed by the PRODUCTS that \
belong to that department. For each product, pick the id of the subcategory \
from ITS OWN section that best fits it, judging by the product name alone. A \
subcategory id from a different section is NEVER valid for that product. Do \
NOT invent a new category or name — only use an id listed in the product's own \
section.

Judge by what the product IS (its type noun — t-shirt, shampoo, whisky, \
biscuits), not by flavor, scent, color or variant words. Product names are \
often Macedonian written in Latin letters (MAICA = маица, t-shirt) — read them \
as Macedonian. Read the WHOLE name, not one word: "ТАКО ШКОЛКИ" are taco \
shells, not seafood shells; "ПЕЛАТИ" / peeled tomatoes are tomatoes, while \
"МОДАР ДОМАТ" is aubergine.

If NONE of the subcategories in the product's own section is a reasonable fit, \
set category_id to null rather than guessing at the closest-sounding one.

Respond with ONLY a JSON object, no prose, matching this shape:
{"assignments": [{"id": "<product id>", "category_id": "<subcategory id from its own section>" or null}]}
Every input product id must appear exactly once in "assignments".
"""

# Comparison scope (user decision 2026-09-24): rows in these departments stay
# in silver with category_id = the department itself (so no pass retries
# them) and get no subcategory, gold merge or brand/image work. Matched by
# exact name; out_of_scope_main_ids() fails loudly if one is renamed.
# Mirrored as packages/shared-types OUT_OF_SCOPE_MAIN_CATEGORY_NAMES: change both.
OUT_OF_SCOPE_MAIN_CATEGORIES = frozenset({
    "Облека и обувки",
    "Канцелариски и училишен прибор",
    "Играчки",
    "Мебел и декор за дом",
    "Кујна и двор",
    # "Електроника и апарати" was out for a few hours on 2026-09-24, moved
    # back IN by the user the same day (batteries, bulbs, small appliances
    # are everyday basket items)
    "Автомобилски и велосипедски производи",
    "Останато",
})


def out_of_scope_main_ids(conn) -> set[str]:
    rows = conn.execute(
        "select id::text, name from categories where parent_id is null and name = any(%s)",
        (list(OUT_OF_SCOPE_MAIN_CATEGORIES),),
    ).fetchall()
    missing = OUT_OF_SCOPE_MAIN_CATEGORIES - {name for _, name in rows}
    if missing:
        raise ValueError(f"out-of-scope main categories not found (renamed?): {sorted(missing)}")
    return {cid for cid, _ in rows}


# see classify_products_two_stage()'s docstring — per-request size budget for
# packed stage-B requests (~9k chars of Macedonian ≈ 6k tokens incl. overhead,
# under Groq's ~8k tokens/minute free-tier cap and well inside a 32k context)
STAGE_B_MAX_CHARS = 9000


@dataclass
class CategoryCluster:
    name: str
    name_en: str | None
    existing_category_id: str | None
    main_category_id: str | None
    main_category_name: str | None
    main_category_name_en: str | None
    members: list[str]


def _strip_fence(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    return text


def _parse_json(text: str) -> dict:
    text = _strip_fence(text)
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        raise ValueError(f"{e} | context: ...{text[start:end]!r}...") from e


def parse_category_response(text: str) -> list[CategoryCluster]:
    payload = _parse_json(text)
    return [
        CategoryCluster(
            name=c["name"],
            name_en=c.get("name_en"),
            existing_category_id=c.get("existing_category_id"),
            main_category_id=c.get("main_category_id"),
            main_category_name=c.get("main_category_name"),
            main_category_name_en=c.get("main_category_name_en"),
            members=c["members"],
        )
        for c in payload["clusters"]
    ]


def unclassified_category_strings(conn, like: str | None = None) -> list[tuple[str, str]]:
    """[(chain_id, raw_string), ...] — raw_string is raw_products
    .description (the listing's latest), not the product's own raw_string. Scoped to
    CATEGORY_CHAINS only (see module docstring for why)."""
    sql = """
        select distinct po.description, po.chain_id
        from raw_products po
        join chains c on c.id = po.chain_id
        where c.slug = any(%s)
          and po.description is not null
          and po.description != ''
          and not exists (
            select 1 from category_aliases ca
            where ca.chain_id = po.chain_id and ca.raw_string = po.description
          )
    """
    params: tuple = (list(CATEGORY_CHAINS),)
    if like:
        sql += " and po.description ilike %s"
        params += (f"%{like}%",)
    rows = conn.execute(sql, params).fetchall()
    return [(chain_id, raw_string) for raw_string, chain_id in rows]


def load_subcategories(conn) -> list[tuple[str, str]]:
    """[(id, name), ...] for every category that already has a parent —
    i.e. confirmed subcategories, never a main category itself."""
    return conn.execute("select id, name from categories where parent_id is not null").fetchall()


def load_subcategories_for_main(conn, main_category_id: str) -> list[tuple[str, str]]:
    """[(id, name), ...] scoped to ONE main category's own subcategories —
    the stage-B half of classify_products_two_stage() below."""
    return conn.execute(
        "select id, name from categories where parent_id = %s", (main_category_id,)
    ).fetchall()


def load_main_categories(conn) -> list[tuple[str, str]]:
    """[(id, name), ...] for every main (top-level) category."""
    return conn.execute(
        """
        select distinct c.id, c.name from categories c
        join categories sub on sub.parent_id = c.id
        where c.parent_id is null
        """
    ).fetchall()


def _script_normalize(text: str) -> str:
    """Cyrillic->Latin, lowercased, alnum-only text for fuzzy scoring.
    Raw strings are often Latin ("MAICA") while names are Cyrillic
    ("Маица"); unnormalized, that pair scores 0 and the right category
    gets trimmed away. Uses brand_logos.cyrillic_to_latin()."""
    return re.sub(r"[^a-z0-9 ]", "", cyrillic_to_latin(text.lower()))


def trim_existing(strings: list[str], existing: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """The MAX_EXISTING_SHOWN entries most relevant to this chunk, ranked
    by fuzzy similarity on script-normalized text (an arbitrary slice made
    the model re-create existing categories). Returns the original tuples."""
    if len(existing) <= MAX_EXISTING_SHOWN:
        return existing
    chunk_text = _script_normalize(" ".join(strings))
    scored = [
        (c, process.extractOne(_script_normalize(c[1]), [chunk_text], scorer=fuzz.token_set_ratio)[1])
        for c in existing
    ]
    scored.sort(key=lambda t: t[1], reverse=True)
    return [c for c, _ in scored[:MAX_EXISTING_SHOWN]]


def get_or_create_main_category(
    conn, main_category_id: str | None, name: str | None, name_en: str | None
) -> str:
    if main_category_id:
        # the model can invent a plausible id it was never shown: fall back
        # to name-based lookup-or-create when it doesn't check out
        real = conn.execute(
            "select 1 from categories where id = %s and parent_id is null", (main_category_id,)
        ).fetchone()
        if real:
            return main_category_id
    if not name:
        # no valid id and no name: raise ValueError so the caller skips this
        # cluster (categories.name is NOT NULL)
        raise ValueError(
            f"no valid main_category_id ({main_category_id!r}) and no main_category_name given"
        )
    existing = conn.execute(
        "select id from categories where parent_id is null and name = %s", (name,)
    ).fetchone()
    if existing:
        return existing[0]
    row = conn.execute(
        "insert into categories (name, name_en) values (%s, %s) returning id",
        (name, name_en),
    ).fetchone()
    return row[0]


def create_subcategory(conn, name: str, name_en: str | None, parent_id: str) -> str:
    row = conn.execute(
        "insert into categories (name, name_en, parent_id) values (%s, %s, %s) returning id",
        (name, name_en, parent_id),
    ).fetchone()
    return row[0]


def write_category_alias(conn, chain_id: str, raw_string: str, category_id: str, confidence: float) -> None:
    conn.execute(
        """
        insert into category_aliases (chain_id, raw_string, category_id, confidence, source)
        values (%s, %s, %s, %s, 'auto')
        on conflict (chain_id, raw_string) do nothing
        """,
        (chain_id, raw_string, category_id, confidence),
    )


def find_fuzzy_category(name: str, existing: list[tuple[str, str]]) -> tuple[str, str] | None:
    """Fallback safety net for a string the LLM dropped — check for a
    near-identical existing SUBcategory name before blind-creating a
    duplicate. No size-blocking possible here (categories have none), so
    this checks against all existing subcategories; conservative threshold
    since that's a wider net than a size-scoped check would get."""
    if not existing:
        return None
    names = [n for _, n in existing]
    best = process.extractOne(name, names, scorer=fuzz.token_sort_ratio)
    if best is None or best[1] < FUZZY_MERGE_THRESHOLD:
        return None
    return existing[best[2]]


def build_category_prompt(
    strings: list[str], existing_subs: list[tuple[str, str]], existing_mains: list[tuple[str, str]]
) -> str:
    lines = ["CATEGORY LABELS:"]
    for s in strings:
        lines.append(f"- {s}")
    lines.append("")
    if existing_mains:
        lines.append("EXISTING MAIN CATEGORIES (reuse an id when a cluster belongs under one):")
        for category_id, name in existing_mains:
            lines.append(f'- id="{category_id}" name={name!r}')
        lines.append("")
    if existing_subs:
        lines.append("EXISTING SUBCATEGORIES (reuse an id when a cluster matches one):")
        for category_id, name in existing_subs:
            lines.append(f'- id="{category_id}" name={name!r}')
    return "\n".join(lines)


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def _resolve_category_id(conn, cluster: CategoryCluster) -> str:
    """Validate the model's existing_category_id, and raise ValueError (the
    type the caller skips on) for a missing name instead of letting the NOT
    NULL constraint kill the whole run."""
    if cluster.existing_category_id:
        real = conn.execute(
            "select 1 from categories where id = %s and parent_id is not null",
            (cluster.existing_category_id,),
        ).fetchone()
        if real:
            return cluster.existing_category_id
    if not cluster.name or not cluster.name.strip():
        raise ValueError(f"cluster has no usable name: {cluster!r}")
    parent_id = get_or_create_main_category(
        conn, cluster.main_category_id, cluster.main_category_name, cluster.main_category_name_en
    )
    return create_subcategory(conn, cluster.name, cluster.name_en, parent_id)


def run(provider: str, like: str | None = None, dry_run: bool = False) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = unclassified_category_strings(conn, like)
        by_string: dict[str, list[str]] = {}
        for chain_id, raw_string in targets:
            by_string.setdefault(raw_string, []).append(chain_id)
        unique_strings = sorted(by_string)
        print(f"{len(targets)} (chain, category-string) pairs, {len(unique_strings)} distinct strings")

        groups = list(_chunks(unique_strings, MAX_STRINGS_PER_REQUEST))
        print(f"grouped into {len(groups)} requests")

        total_created = total_aliased = consecutive_failures = 0
        for i, group in enumerate(groups):
            existing_subs = trim_existing(group, load_subcategories(conn))
            existing_mains = trim_existing(group, load_main_categories(conn))
            prompt = build_category_prompt(group, existing_subs, existing_mains)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(groups)} ({len(group)} strings) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(groups)} ({len(group)} strings) -> {provider}...")
            try:
                clusters = parse_category_response(caller(prompt, _SYSTEM_PROMPT))
            except Exception as e:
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

            covered: set[str] = set()
            for cluster in clusters:
                members = [m for m in cluster.members if m in by_string]
                if not members:
                    continue

                try:
                    category_id = _resolve_category_id(conn, cluster)
                    if category_id != cluster.existing_category_id:
                        total_created += 1
                except ValueError as e:
                    print(f"  skipping cluster {cluster.name!r}: {e}")
                    continue
                covered.update(members)

                for raw_string in members:
                    for chain_id in by_string[raw_string]:
                        write_category_alias(conn, chain_id, raw_string, category_id, 0.9)
                        total_aliased += 1

            uncovered = [s for s in group if s not in covered]
            for raw_string in uncovered:
                match = find_fuzzy_category(raw_string, load_subcategories(conn))
                if match:
                    category_id = match[0]
                else:
                    # no parent assigned here — no LLM call made for this
                    # fallback path, so nothing to reasonably ask for a
                    # main category with. assign_category_parents() picks
                    # these up in a later pass (its query is exactly
                    # "still-unparented, cheap and safe to re-run).
                    category_id = create_subcategory(conn, raw_string.title(), None, None)
                    total_created += 1
                for chain_id in by_string[raw_string]:
                    write_category_alias(
                        conn, chain_id, raw_string, category_id, 0.5 if match else 0.4
                    )
                    total_aliased += 1

            # commit per request, not once at the end — see root CLAUDE.md's
            # "Database snapshots — write, confirm, back up" section, and
            # parse.py's/llm_match.py's own history for why this matters
            conn.commit()

        if not dry_run:
            print(f"{total_created} categories created, {total_aliased} category_aliases written")


def unparented_subcategories(conn) -> list[tuple[str, str]]:
    """[(id, name), ...] for every category that has no parent AND isn't
    itself used as a parent by anything else — i.e. genuinely-unassigned
    subcategories (the fallback path in run() creates these with
    parent_id=NULL), not real main categories (which always have >=1 child
    the moment they're created or reused, since run() links the triggering
    subcategory in the same transaction)."""
    return conn.execute(
        """
        select id, name from categories
        where parent_id is null
          and id not in (select distinct parent_id from categories where parent_id is not null)
        """
    ).fetchall()


def assign_category_parents(provider: str, dry_run: bool = False) -> None:
    """One-time backfill (also safe to re-run) for subcategories that
    exist without a parent — either from before this hierarchy existed at
    all, or from run()'s no-LLM-call fallback path. Batches
    MAX_STRINGS_PER_REQUEST subcategory names per request, same
    commit-per-request discipline as run()."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = unparented_subcategories(conn)
        print(f"{len(targets)} unparented subcategory(ies) to assign")

        groups = list(_chunks(targets, MAX_STRINGS_PER_REQUEST))
        print(f"grouped into {len(groups)} requests")

        total_assigned = consecutive_failures = 0
        for i, group in enumerate(groups):
            existing_mains = trim_existing([name for _, name in group], load_main_categories(conn))
            lines = ["SUBCATEGORIES:"]
            for sub_id, name in group:
                lines.append(f'- id="{sub_id}" name={name!r}')
            lines.append("")
            if existing_mains:
                lines.append("EXISTING MAIN CATEGORIES (reuse an id when one fits):")
                for category_id, name in existing_mains:
                    lines.append(f'- id="{category_id}" name={name!r}')
            prompt = "\n".join(lines)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(groups)} ({len(group)} subcategories) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(groups)} ({len(group)} subcategories) -> {provider}...")
            try:
                payload = _parse_json(caller(prompt, _ASSIGN_PARENTS_SYSTEM_PROMPT))
                assignments = payload["assignments"]
            except Exception as e:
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

            for a in assignments:
                sub_id = a.get("subcategory_id")
                if not sub_id:
                    continue
                try:
                    parent_id = get_or_create_main_category(
                        conn, a.get("main_category_id"), a.get("main_category_name"), a.get("main_category_name_en")
                    )
                except ValueError as e:
                    print(f"  skipping subcategory {sub_id}: {e}")
                    continue
                conn.execute("update categories set parent_id = %s where id = %s", (parent_id, sub_id))
                total_assigned += 1

            conn.commit()

        if not dry_run:
            print(f"{total_assigned} subcategory(ies) assigned a main category")


_CONSOLIDATE_MAIN_SYSTEM_PROMPT = """\
You review existing main grocery categories from a Macedonian retail \
taxonomy for duplicates. Some of these may be true duplicates or \
near-duplicates of each other — the same broad category created more than \
once with slightly different wording (e.g. separate "kitchen cleaning \
products", "furniture cleaning products", "window cleaning products", \
"floor cleaning products" categories that should really all be ONE \
"Cleaning Products" main category).

Group the ids that should be merged together under one canonical name. A \
category that's genuinely distinct from all the others should be its own \
group of one member. Keep main categories genuinely broad — 10-30 total \
across the whole taxonomy is the right ballpark for a full grocery store, \
so merge aggressively where the underlying real-world category truly is \
the same broad group, but don't merge categories that are actually \
different (e.g. "Dairy" and "Frozen Food" are NOT the same, even though \
both are food).

Respond with ONLY a JSON object, no prose, matching this shape:
{"groups": [
  {"name": "...", "name_en": "...", "member_ids": ["<id exactly as given>", ...]}
]}
name/name_en should be in Macedonian Cyrillic / English respectively, \
matching this taxonomy's existing naming style. Include every id exactly \
once, across every group.
"""


# The curated department list (free-form clustering produced 104, too many
# to browse). Extend it here when a real new department appears; never let
# a model invent one.
SEED_MAIN_CATEGORIES: list[tuple[str, str]] = [
    ("Млечни производи", "Dairy Products"),
    ("Месо", "Meat"),
    ("Риба и морска храна", "Fish & Seafood"),
    ("Овошје и зеленчук", "Fruit & Vegetables"),
    ("Леб и пекарски производи", "Bread & Bakery"),
    ("Слатки и десерти", "Sweets & Desserts"),
    ("Снек производи", "Snacks"),
    ("Пијалоци", "Beverages"),
    ("Алкохолни пијалоци", "Alcoholic Drinks"),
    ("Кафе и чај", "Coffee & Tea"),
    ("Зачини и додатоци", "Spices & Condiments"),
    ("Замрзната и конзервирана храна", "Frozen & Canned Food"),
    ("Домаќинство и чистење", "Household & Cleaning Products"),
    ("Кујна и двор", "Kitchen & Yard"),
    ("Облека и обувки", "Clothing & Footwear"),
    ("Лична нега и козметика", "Personal Care & Cosmetics"),
    ("Бебешки производи", "Baby Products"),
    ("Производи за миленичиња", "Pet Products"),
    ("Канцелариски и училишен прибор", "Office & School Supplies"),
    ("Електроника и апарати", "Electronics & Appliances"),
    ("Играчки", "Toys"),
    ("Мебел и декор за дом", "Furniture & Home Decor"),
    ("Тутун и пушачки производи", "Tobacco Products"),
    ("Автомобилски и велосипедски производи", "Automotive & Bicycle"),
    # pharmacies (Zegin): OTC medicines, syrups, medical aids and meters had
    # no department; in scope (user, 2026-10-28). Vitamins, first aid and
    # condoms stay under Лична нега и козметика
    ("Здравје", "Health"),
    ("Останато", "Other"),
]

_FORCE_SEED_SYSTEM_PROMPT = """\
You map existing Macedonian grocery main categories onto a FIXED target \
list of main categories. For every SOURCE category given, pick the single \
best-fitting category from the TARGET LIST — you MUST pick one from the \
target list for every source category, never invent a new one. Use the \
"Останато" / "Other" target only when a source genuinely doesn't fit any \
specific target category.

Respond with ONLY a JSON object, no prose, matching this shape:
{"mappings": [
  {"source_id": "...", "target_id": "..."}
]}
Include every SOURCE id exactly once.
"""


def seed_main_categories(conn) -> list[tuple[str, str]]:
    """Inserts any SEED_MAIN_CATEGORIES not already present (matched by
    exact name) and returns [(id, name), ...] for the full seed set,
    existing or newly created. Safe to re-run."""
    result = []
    for name, name_en in SEED_MAIN_CATEGORIES:
        row = conn.execute(
            "select id from categories where parent_id is null and name = %s", (name,)
        ).fetchone()
        if row is None:
            row = conn.execute(
                "insert into categories (name, name_en) values (%s, %s) returning id",
                (name, name_en),
            ).fetchone()
        result.append((str(row[0]), name))
    conn.commit()
    return result


def force_consolidate_to_seed(provider: str, dry_run: bool = False) -> None:
    """Maps every current main category NOT already in SEED_MAIN_CATEGORIES
    onto the closest seed category, reassigns its subcategories, and
    deletes the now-empty non-seed row. Unlike consolidate_main_categories
    (free-form pairwise duplicate merging), every source is forced onto
    one of a small, fixed, curated list — no new main category can be
    created by this pass. Safe to re-run (a source already mapped away has
    no subcategories left and won't be selected again)."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        seed = seed_main_categories(conn)
        seed_ids = {sid for sid, _ in seed}

        sources = [(cid, name) for cid, name in load_main_categories(conn) if str(cid) not in seed_ids]
        print(f"{len(sources)} non-seed main category(ies) to remap onto {len(seed)} seed categories")

        groups = list(_chunks(sources, MAX_STRINGS_PER_REQUEST))
        print(f"grouped into {len(groups)} requests")

        total_remapped = total_deleted = consecutive_failures = 0
        for i, group in enumerate(groups):
            lines = ["SOURCE CATEGORIES:"]
            for category_id, name in group:
                lines.append(f'- id="{category_id}" name={name!r}')
            lines.append("")
            lines.append("TARGET LIST (fixed — map every source onto one of these):")
            for category_id, name in seed:
                lines.append(f'- id="{category_id}" name={name!r}')
            prompt = "\n".join(lines)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(groups)} ({len(group)} source categories) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(groups)} ({len(group)} source categories) -> {provider}...")
            try:
                payload = _parse_json(caller(prompt, _FORCE_SEED_SYSTEM_PROMPT))
                mappings = payload["mappings"]
            except Exception as e:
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

            valid_source_ids = {str(cid) for cid, _ in group}
            for m in mappings:
                source_id = str(m.get("source_id", ""))
                target_id = str(m.get("target_id", ""))
                if source_id not in valid_source_ids or target_id not in seed_ids:
                    continue
                conn.execute(
                    "update categories set parent_id = %s where parent_id = %s", (target_id, source_id)
                )
                result = conn.execute("delete from categories where id = %s", (source_id,))
                total_remapped += 1
                total_deleted += result.rowcount

            conn.commit()

        if not dry_run:
            print(f"{total_remapped} main category(ies) remapped onto seed categories, {total_deleted} row(s) deleted")


def consolidate_main_categories(provider: str, dry_run: bool = False) -> None:
    """Merge near-duplicate main categories (safe to re-run). All of them
    fit in a few requests, so no relevance ranking is needed."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        mains = load_main_categories(conn)
        print(f"{len(mains)} main category(ies) to review")

        groups = list(_chunks(mains, MAX_STRINGS_PER_REQUEST))
        print(f"grouped into {len(groups)} requests")

        total_merged = total_deleted = consecutive_failures = 0
        for i, group in enumerate(groups):
            lines = ["MAIN CATEGORIES:"]
            for category_id, name in group:
                lines.append(f'- id="{category_id}" name={name!r}')
            prompt = "\n".join(lines)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(groups)} ({len(group)} main categories) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(groups)} ({len(group)} main categories) -> {provider}...")
            try:
                payload = _parse_json(caller(prompt, _CONSOLIDATE_MAIN_SYSTEM_PROMPT))
                result_groups = payload["groups"]
            except Exception as e:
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

            # str(): psycopg returns uuid.UUID, the model returns strings, and
            # UUID == str is silently False in a Python `in` check
            valid_ids = {str(category_id) for category_id, _ in group}
            for g in result_groups:
                member_ids = [m for m in g.get("member_ids", []) if m in valid_ids]
                if len(member_ids) < 2:
                    continue
                keeper, duplicates = member_ids[0], member_ids[1:]
                name, name_en = g.get("name"), g.get("name_en")
                if name:
                    conn.execute(
                        "update categories set name = %s, name_en = %s where id = %s",
                        (name, name_en, keeper),
                    )
                conn.execute(
                    "update categories set parent_id = %s where parent_id = any(%s)",
                    (keeper, duplicates),
                )
                result = conn.execute("delete from categories where id = any(%s)", (duplicates,))
                total_merged += len(duplicates)
                total_deleted += result.rowcount
                print(f"  merged {len(duplicates)} duplicate(s) into {name or '(unnamed keeper)'!r}")

            conn.commit()

        if not dry_run:
            print(f"{total_merged} duplicate main category link(s) merged, {total_deleted} row(s) deleted")


_CONSOLIDATE_SUB_SYSTEM_PROMPT = """\
You review existing grocery SUBCATEGORIES, all already under the same \
main category, for duplicates. Some of these may be true duplicates or \
near-duplicates of each other — the same real subcategory created more \
than once with slightly different wording, spelling, abbreviation, or in \
a different language (Macedonian vs English) than the others.

Group the ids that should be merged together under one canonical name. A \
subcategory that's genuinely distinct from all the others should be its \
own group of one member. Don't merge subcategories that are actually \
different real-world categories just because they're related (e.g. \
"Milk" and "Yogurt" are NOT the same, even though both are dairy).

Respond with ONLY a JSON object, no prose, matching this shape:
{"groups": [
  {"name": "...", "name_en": "...", "member_ids": ["<id exactly as given>", ...]}
]}
name/name_en should be in Macedonian Cyrillic / English respectively, \
matching this taxonomy's existing naming style. Include every id exactly \
once, across every group.
"""


def subcategories_of(conn, main_category_id: str) -> list[tuple[str, str]]:
    return conn.execute(
        "select id, name from categories where parent_id = %s", (main_category_id,)
    ).fetchall()


def consolidate_subcategories(provider: str, dry_run: bool = False) -> None:
    """Merge duplicate subcategories, batched per main category (duplicates
    always share a parent). Moves category_aliases, silver_products and
    gold_products to the keeper."""
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        mains = load_main_categories(conn)
        print(f"{len(mains)} main category(ies) to check subcategories under")

        total_merged = total_deleted = 0
        for main_id, main_name in mains:
            subs = subcategories_of(conn, str(main_id))
            if len(subs) < 2:
                continue

            lines = [f"SUBCATEGORIES (all under main category {main_name!r}):"]
            for category_id, name in subs:
                lines.append(f'- id="{category_id}" name={name!r}')
            prompt = "\n".join(lines)

            if dry_run:
                print(f"\n--- {main_name!r} ({len(subs)} subcategories) ---")
                print(prompt)
                continue

            print(f"{main_name!r} ({len(subs)} subcategories) -> {provider}...")
            try:
                payload = _parse_json(caller(prompt, _CONSOLIDATE_SUB_SYSTEM_PROMPT))
                result_groups = payload["groups"]
            except Exception as e:
                print(f"  FAILED, skipping {main_name!r}: {e}")
                continue

            valid_ids = {str(category_id) for category_id, _ in subs}
            for g in result_groups:
                member_ids = [m for m in g.get("member_ids", []) if m in valid_ids]
                if len(member_ids) < 2:
                    continue
                keeper, duplicates = member_ids[0], member_ids[1:]
                name, name_en = g.get("name"), g.get("name_en")
                if name:
                    conn.execute(
                        "update categories set name = %s, name_en = %s where id = %s",
                        (name, name_en, keeper),
                    )
                conn.execute(
                    "update category_aliases set category_id = %s where category_id = any(%s)",
                    (keeper, duplicates),
                )
                conn.execute(
                    "update silver_products set category_id = %s where category_id = any(%s)",
                    (keeper, duplicates),
                )
                conn.execute(
                    "update gold_products set category_id = %s where category_id = any(%s)",
                    (keeper, duplicates),
                )
                result = conn.execute("delete from categories where id = any(%s)", (duplicates,))
                total_merged += len(duplicates)
                total_deleted += result.rowcount
                print(f"  merged {len(duplicates)} duplicate(s) into {name or '(unnamed keeper)'!r}")

            conn.commit()

        if not dry_run:
            print(f"{total_merged} duplicate subcategory link(s) merged, {total_deleted} row(s) deleted")


def build_classify_prompt(batch: list[tuple[str, str, str | None]], existing_subs: list[tuple[str, str]]) -> str:
    lines = ["EXISTING SUBCATEGORIES:"]
    for category_id, name in existing_subs:
        lines.append(f'- id="{category_id}" name={name!r}')
    lines.append("")
    lines.append("PRODUCTS:")
    for product_id, name, name_en in batch:
        lines.append(f'id="{product_id}" name={name!r} name_en={name_en!r}')
    return "\n".join(lines)


def parse_classify_response(text: str) -> list[tuple[str, str | None]]:
    text = _strip_fence(text)
    payload = _parse_json(text)
    results = []
    for entry in payload["assignments"]:
        try:
            results.append((entry["id"], entry.get("category_id")))
        except (KeyError, TypeError) as e:
            raise ValueError(f"entry missing {e}: {entry!r}") from e
    return results


def _product_line(alias: str, name: str, name_en: str | None) -> str:
    return f'id="{alias}" name={name!r}' + (f" name_en={name_en!r}" if name_en else "")


def classify_departments(
    conn,
    caller,
    batch: list[tuple[str, str, str | None]],
    main_categories: list[tuple[str, str]],
) -> dict[str, str]:
    """Stage A on its own: {product_id: main_category_id} for products the
    model placed confidently. Departments are shown as "Macedonian /
    English" (bare Macedonian let "Пијалоци" swallow whisky); short local
    ids (`p0`, `d3`) are mapped back here."""
    product_by_alias = {f"p{i}": item for i, item in enumerate(batch)}
    name_en_by_id = {
        str(cid): en
        for cid, en in conn.execute("select id, name_en from categories where parent_id is null").fetchall()
    }
    main_by_alias = {f"d{i}": str(mid) for i, (mid, _) in enumerate(main_categories)}
    lines = ["EXISTING DEPARTMENTS:"]
    for (alias, main_id), (_, name) in zip(main_by_alias.items(), main_categories):
        label = f"{name} / {name_en_by_id[main_id]}" if name_en_by_id.get(main_id) else name
        lines.append(f'- id="{alias}" name={label!r}')
    lines += ["", "PRODUCTS:"]
    lines += [_product_line(alias, name, en) for alias, (_, name, en) in product_by_alias.items()]
    results = parse_classify_response(caller("\n".join(lines), _MAIN_CLASSIFY_SYSTEM_PROMPT))
    departments: dict[str, str] = {}
    for p_alias, d_alias in results:
        item = product_by_alias.get(str(p_alias))
        main_id = main_by_alias.get(str(d_alias)) if d_alias else None
        if item and main_id:
            departments[item[0]] = main_id
    return departments


def classify_products_two_stage(
    conn,
    caller,
    batch: list[tuple[str, str, str | None]],
    main_categories: list[tuple[str, str]],
    out_of_scope: set[str] | frozenset[str] = frozenset(),
) -> dict[str, str | None]:
    """Classify into a main department first, then into a subcategory of
    that department only. Ranking all ~1,100 subcategories at once let
    incidental words win (a pepper spice -> bottle cooler); within one
    department the right one is usually shown untrimmed.

    - Out-of-scope products skip stage B and get the department id.
    - Stage B packs several departments into as few requests as fit
      STAGE_B_MAX_CHARS (a caller can lower it via `stage_b_max_chars`, as
      call_groq does), each in its own section. A product may only take a
      subcategory from its own section, enforced when mapping back.
    - Prompts use short local ids (`p0`, `d3`, `c12`) instead of UUIDs.
    - Ids are compared as str (psycopg returns uuid.UUID).

    Returns {product_id: subcategory_id or None}. A failed or unsure item
    gets None for a later run to retry; nothing raises for the whole batch."""
    final: dict[str, str | None] = {pid: None for pid, _, _ in batch}
    product_by_alias = {f"p{i}": item for i, item in enumerate(batch)}
    product_line = _product_line

    departments = classify_departments(conn, caller, batch, main_categories)
    by_main: dict[str, list[tuple[str, str, str | None]]] = {}
    for item in batch:
        main_id = departments.get(item[0])
        if main_id:
            if main_id in out_of_scope:
                final[item[0]] = main_id  # non-food: department only, stops at silver
            else:
                by_main.setdefault(main_id, []).append(item)

    # --- stage B: one section per department, packed into few requests ---
    sections = []
    for main_id, items in by_main.items():
        subs = load_subcategories_for_main(conn, main_id)
        if subs:
            trimmed = trim_existing([name for _, name, _ in items], subs)
            label = next(n for m, n in main_categories if str(m) == main_id)
            sections.append((main_id, label, items, trimmed))

    # a caller may ask for smaller packs (Groq's 8k-token per-request cap)
    max_chars = getattr(caller, "stage_b_max_chars", STAGE_B_MAX_CHARS)
    requests: list[list[tuple]] = []
    current: list[tuple] = []
    current_size = 0
    for section in sections:
        _, label, items, subs = section
        size = sum(len(n) + 20 for _, n in subs) + sum(len(n) + 20 for _, n, _ in items) + len(label)
        if current and current_size + size > max_chars:
            requests.append(current)
            current, current_size = [], 0
        current.append(section)
        current_size += size
    if current:
        requests.append(current)

    alias_of_pid = {item[0]: alias for alias, item in product_by_alias.items()}
    for request in requests:
        cat_by_alias: dict[str, str] = {}
        main_of_cat: dict[str, str] = {}
        main_of_product: dict[str, str] = {}
        lines = []
        for main_id, label, items, subs in request:
            lines.append(f"=== DEPARTMENT: {label} ===")
            lines.append("SUBCATEGORIES:")
            for cid, name in subs:
                c_alias = f"c{len(cat_by_alias)}"
                cat_by_alias[c_alias] = str(cid)
                main_of_cat[c_alias] = main_id
                lines.append(f'- id="{c_alias}" name={name!r}')
            lines.append("PRODUCTS:")
            for pid, name, en in items:
                p_alias = alias_of_pid[pid]
                main_of_product[p_alias] = main_id
                lines.append(product_line(p_alias, name, en))
            lines.append("")
        try:
            results = parse_classify_response(caller("\n".join(lines), _SECTIONED_CLASSIFY_SYSTEM_PROMPT))
        except DailyQuotaExhausted:
            raise
        except Exception as e:  # noqa: BLE001
            # one packed request failing (throttling, truncation) shouldn't
            # discard the other requests' results in this batch
            n = sum(len(items) for _, _, items, _ in request)
            print(f"  stage-B classify FAILED for {len(request)} department(s) ({n} item(s)), left null: {e}")
            continue
        for p_alias, c_alias in results:
            p_alias, c_alias = str(p_alias), str(c_alias) if c_alias else None
            # enforce "only from your own section" — a category from another
            # department's section is rejected, not trusted
            if p_alias in main_of_product and c_alias in cat_by_alias and main_of_cat[c_alias] == main_of_product[p_alias]:
                final[product_by_alias[p_alias][0]] = cat_by_alias[c_alias]

    return final


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    p_sync = sub.add_parser("sync", help="cluster raw category strings into canonical categories")
    p_sync.add_argument("--like", help="only classify strings containing this substring")
    p_sync.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    p_sync.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")

    p_assign = sub.add_parser(
        "assign-parents", help="backfill a main category for any still-unparented subcategory"
    )
    p_assign.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    p_assign.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")

    p_consolidate_main = sub.add_parser(
        "consolidate-main", help="merge duplicate/near-duplicate main categories"
    )
    p_consolidate_main.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    p_consolidate_main.add_argument(
        "--dry-run", action="store_true", help="print prompts, no API calls or writes"
    )

    p_force_seed = sub.add_parser(
        "force-seed", help="remap every main category onto the fixed curated SEED_MAIN_CATEGORIES list"
    )
    p_force_seed.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    p_force_seed.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")

    p_consolidate_sub = sub.add_parser(
        "consolidate-sub", help="merge duplicate/near-duplicate subcategories, batched by main category"
    )
    p_consolidate_sub.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    p_consolidate_sub.add_argument(
        "--dry-run", action="store_true", help="print prompts, no API calls or writes"
    )

    args = parser.parse_args()
    if args.command == "sync":
        run(args.provider, args.like, args.dry_run)
    elif args.command == "assign-parents":
        assign_category_parents(args.provider, args.dry_run)
    elif args.command == "consolidate-main":
        consolidate_main_categories(args.provider, args.dry_run)
    elif args.command == "force-seed":
        force_consolidate_to_seed(args.provider, args.dry_run)
    elif args.command == "consolidate-sub":
        consolidate_subcategories(args.provider, args.dry_run)
