"""Gold product images from Montenegro's distribution catalog.

montenegrofoods.mk is a WordPress site whose posts are the products Montenegro
distributes (Maestro, Green Deli, Jaus, Krnjevac, Mikado, ...): ~530 posts,
each with a photo gallery and a brand category. The WordPress API serves them
(`/wp-json/wp/v2/posts?per_page=100&_embed=wp:term`), so no HTML scraping.

A post gives its first gallery image to one gold product, only when:
  - its brand category resolves to one of our brands (TAG_FIX maps the site's
    spellings), and the gold product's brand is in that brand's family
    (coalesce(manufacturer_id, id));
  - the size parsed from the post title equals the gold product's total size;
  - every word of the title (3+ letters, not GENERIC) appears in the gold name
    or one member listing, so "намаз билки" can't take "намаз чили" and
    "мега бургер" can't take "бургер";
  - variant_guard finds no conflict with any member listing;
  - the best match beats the runner-up by 5 points.
Only gold products without an image are written. A wrong image is worse than
none: read the dry run's matches before --apply, and add a post to EXCLUDE
when it names a different product than its match.

    uv run match_montenegro_images.py            # dry run, writes the TSV
    uv run match_montenegro_images.py --apply
"""

import argparse
import re
from collections import Counter, defaultdict
from pathlib import Path

import httpx
from rapidfuzz import fuzz

import db
from brand_rules import brand_name_key
from categorize import _script_normalize
from normalize import parse_size
from variant_guard import variant_conflict

CATALOG = "https://montenegrofoods.mk/wp-json/wp/v2/posts"
LOG = Path(__file__).resolve().parents[2] / "data" / "logs" / "montenegro_image_matches.tsv"
TAG_FIX = {"1. Maestro": "Maestro", "2. Paladin": "Paladin", "GORANOVIC": "Goranović", "GESAS": "Gesaš",
           "Dal Molise": "Dalmolise", "Prsut Vostane": "Pršut Voštane", "Апетит": "Apetit"}
GENERIC = {"gr", "so", "od", "za", "vo", "refus", "klasa", "priroden", "tegla", "pakuvanje"}
# checked by hand 2026-10-22: the post names a different product than its
# best match (regular vs mega bun, dairy vs plant cheese, plain vs sweet
# pepper, plain vs grain bread)
EXCLUDE = {"КВИКБЕРИ Бургер лепчиња 300 гр", "МАЕСТРО ТОПЕНО СИРЕЊЕ 250 ГР",
           "МАЕСТРО Пиперка во павлака 400 гр", "КВИКБЕРИ Јаус Леб црн 500 гр"}
SIZE_WORDS = re.compile(r"\d+([.,]\d+)?\s*(гр|г|кг|мл|л|ml|g|kg|l|gr)\b\.?|\d+\s*[xх/]\s*\d+", re.I)
IMG_RE = re.compile(r"""(?:href|src)=['"](https://montenegrofoods\.mk/wp-content/uploads/[^'"]+\.(?:jpe?g|png|webp))['"]""")


def fetch_catalog() -> list[dict]:
    posts = []
    with httpx.Client(timeout=60, headers={"User-Agent": "Mozilla/5.0"}) as client:
        for page in range(1, 50):
            resp = client.get(CATALOG, params={"per_page": 100, "page": page, "_embed": "wp:term"})
            if resp.status_code == 400:  # past the last page
                break
            resp.raise_for_status()
            batch = resp.json()
            for p in batch:
                tags = [t["name"] for group in p.get("_embedded", {}).get("wp:term", []) for t in group
                        if t.get("taxonomy") == "category"]
                images = list(dict.fromkeys(IMG_RE.findall(p["content"]["rendered"])))
                title = re.sub(r"&#8216;|&#8217;", "‘", p["title"]["rendered"]).strip()
                posts.append({"title": title, "tags": tags, "images": images})
            if len(batch) < 100:
                break
    return posts


def words(text: str, drop: set[str]) -> str:
    t = SIZE_WORDS.sub(" ", _script_normalize(text).lower())
    return " ".join(w for w in re.findall(r"[a-zčćšžđ0-9%]+", t) if w not in drop)


def size_key(value, unit, pack):
    return None if value is None else (unit, round(float(value) * (pack or 1), 1))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    posts = [p for p in fetch_catalog() if p["title"] not in EXCLUDE and p["images"]]
    with db.connect("montenegro-catalog") as c:
        brands = c.execute("select id::text, canonical_name, canonical_name_en,"
                           " coalesce(manufacturer_id, id)::text from brands").fetchall()
        by_key: dict[str, list[tuple]] = defaultdict(list)
        family: dict[str, list[str]] = defaultdict(list)
        for b in brands:
            family[b[3]].append(b[0])
            for n in (b[1], b[2]):
                if n:
                    by_key[brand_name_key(n)].append(b)

        out, matched = [], {}
        for p in posts:
            tag = next((TAG_FIX.get(t, t) for t in p["tags"] if t != "Некатегоризирано"), None)
            hits = by_key.get(brand_name_key(tag)) if tag else None
            ps = parse_size(p["title"])
            if not tag or not hits or not ps:
                why = "no brand tag" if not tag else "brand not in catalog" if not hits else "no size in title"
                out.append((p["title"], tag or "", why, "", ""))
                continue
            bids = [bid for f in {h[3] for h in hits} for bid in family[f]]
            pkey = (ps.unit, round(ps.value * (ps.package_count or 1), 1))
            drop = {w for h in hits for n in (h[1], h[2]) if n for w in words(n, set()).split()}
            title = words(p["title"], drop)
            need = [w for w in title.split() if len(w) >= 3 and w not in GENERIC]
            scored = []
            for gid, name, img, sv, su, pk, raws in c.execute("""
                    select g.id::text, g.canonical_name, g.image_url, g.size_value, g.size_unit, g.package_size,
                           array_agg(s.raw_string)
                    from gold_products g join silver_products_gold_product l on l.gold_product_id = g.id
                    join silver_products s on s.id = l.silver_product_id
                    where g.brand_id = any(%s::uuid[]) group by g.id""", (bids,)):
                if size_key(sv, su, pk) != pkey or any(variant_conflict(p["title"], r) for r in raws):
                    continue
                texts = [t for t in (words(x, drop) for x in [name, *raws])
                         if all(any(x[:4] == w[:4] for x in t.split()) for w in need)]
                if texts:
                    scored.append((max(fuzz.token_sort_ratio(title, t) for t in texts), gid, name, img))
            scored.sort(reverse=True)
            if not scored or scored[0][0] < 70:
                out.append((p["title"], tag, "no match", "", ""))
            elif len(scored) > 1 and scored[0][0] - scored[1][0] < 5:
                out.append((p["title"], tag, f"ambiguous: {scored[0][2]} / {scored[1][2]}", "", ""))
            else:
                score, gid, name, img = scored[0]
                out.append((p["title"], tag, "has image" if img else "match", name, f"{score:.0f}"))
                if not img:
                    matched.setdefault(gid, p["images"][0])

        LOG.write_text("\n".join("\t".join(r) for r in out) + "\n")
        print(Counter(r[2].split(":")[0] for r in out))
        print(f"{len(matched)} gold products would get an image; matches in {LOG}")
        if a.apply:
            with c.cursor() as cur:
                for gid, url in matched.items():
                    cur.execute("update gold_products set image_url = %s where id = %s and image_url is null", (url, gid))
            c.commit()
            print("applied")


if __name__ == "__main__":
    main()
