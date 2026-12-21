"""Several images per gold product (table gold_product_images, in display
order by `position`). gold_products.image_url stays as the primary: the
position-0 row, kept in sync here and by the API. Every script that writes
a gold image goes through these functions, never straight to image_url.

No hotlinks: add_gold_image() stores an outside URL on R2 first
(image_store.py) and saves only that copy; the outside URL is kept as
source_url. An unsure match is not added here at all: it goes to To review
as a suggestion.
"""

import httpx

import image_store


def sync_primary(cur, gold_product_id: str) -> None:
    """Point gold_products.image_url at the first image (null when none)."""
    cur.execute(
        """update gold_products set image_url = (
             select url from gold_product_images where gold_product_id = %s
             order by position, created_at limit 1)
           where id = %s""",
        (gold_product_id, gold_product_id))


def add_gold_image(conn, gold_product_id: str, url: str, source: str,
                   source_url: str | None = None, primary: bool = False,
                   found_for: str | None = None, shows: str | None = None) -> bool:
    """Append an image (or move it to the front with `primary`); returns
    False when the product already had that image (it's then only moved) or
    an outside URL couldn't be fetched as an image (nothing is written).
    `found_for`: the silver id of the listing the photo was found for, when
    the search used one listing rather than the gold name (migration 0110:
    a split of that listing then queues the photo on To review > Photo checks).
    `shows`: the found page's product title, kept as the photo's label but
    unreviewed (migration 0112) until a photo review confirms it."""
    if not image_store.is_own_url(url):
        with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True) as client:
            got = image_store.fetch_image(client, url)
        if not got:
            print(f"  not stored (not an image or unreachable): {url}")
            return False
        source_url = source_url or url
        url = image_store.store_product_image(got[0], gold_product_id)
    with conn.cursor() as cur:
        cur.execute(
            """insert into gold_product_images (gold_product_id, url, position, source, source_url,
                                               found_for_silver_product_id, shows)
               values (%s, %s, coalesce((select max(position) + 1 from gold_product_images
                                         where gold_product_id = %s), 0), %s, %s, %s, left(nullif(trim(%s), ''), 300))
               on conflict (gold_product_id, url) do nothing returning id""",
            (gold_product_id, url, gold_product_id, source, source_url, found_for, shows))
        added = cur.fetchone() is not None
        if primary:
            set_primary(cur, gold_product_id, url)
        sync_primary(cur, gold_product_id)
    return added


def set_primary(cur, gold_product_id: str, url: str) -> None:
    """Move `url` to position 0, keeping the others' order."""
    cur.execute(
        """with ordered as (
             select id, row_number() over (order by (url = %s) desc, position, created_at) - 1 pos
             from gold_product_images where gold_product_id = %s)
           update gold_product_images i set position = o.pos from ordered o where o.id = i.id""",
        (url, gold_product_id))


def remove_gold_image(conn, gold_product_id: str, url: str) -> None:
    """Drop one image; the next one becomes the primary."""
    with conn.cursor() as cur:
        cur.execute("delete from gold_product_images where gold_product_id = %s and url = %s",
                    (gold_product_id, url))
        cur.execute(
            """with ordered as (
                 select id, row_number() over (order by position, created_at) - 1 pos
                 from gold_product_images where gold_product_id = %s)
               update gold_product_images i set position = o.pos from ordered o where o.id = i.id""",
            (gold_product_id,))
        sync_primary(cur, gold_product_id)


def replace_gold_image_url(cur, image_id: str, new_url: str) -> str | None:
    """Repoint one image (an R2 copy of the same file); returns its gold id."""
    cur.execute("update gold_product_images set url = %s where id = %s returning gold_product_id::text",
                (new_url, image_id))
    row = cur.fetchone()
    if row:
        sync_primary(cur, row[0])
    return row[0] if row else None


def move_gold_images(cur, from_gold_id: str, to_gold_id: str) -> None:
    """On a merge: the merged-away product's images move after the keeper's,
    keeping their ids (local files and R2 keys are named by image id); an
    URL the keeper already has is dropped. Call before deleting the product,
    or its images cascade away."""
    cur.execute(
        """delete from gold_product_images f where f.gold_product_id = %(from)s
           and exists (select 1 from gold_product_images k where k.gold_product_id = %(to)s and k.url = f.url)""",
        {"from": from_gold_id, "to": to_gold_id})
    cur.execute(
        """with base as (select coalesce(max(position) + 1, 0) b from gold_product_images where gold_product_id = %(to)s),
                ordered as (select id, row_number() over (order by position, created_at) - 1 n
                            from gold_product_images where gold_product_id = %(from)s)
           update gold_product_images i set gold_product_id = %(to)s, position = base.b + o.n
           from ordered o, base where o.id = i.id""",
        {"from": from_gold_id, "to": to_gold_id})
    sync_primary(cur, to_gold_id)
