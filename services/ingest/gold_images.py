"""Several images per gold product (table gold_product_images, in display
order by `position`). gold_products.image_url stays as the primary: the
position-0 row, kept in sync here and by the API. Every script that writes
a gold image goes through these functions, never straight to image_url.
"""


def sync_primary(cur, gold_product_id: str) -> None:
    """Point gold_products.image_url at the first image (null when none)."""
    cur.execute(
        """update gold_products set image_url = (
             select url from gold_product_images where gold_product_id = %s
             order by position, created_at limit 1)
           where id = %s""",
        (gold_product_id, gold_product_id))


def add_gold_image(conn, gold_product_id: str, url: str, source: str,
                   source_url: str | None = None, primary: bool = False) -> bool:
    """Append an image (or move it to the front with `primary`); returns
    False when the product already had that URL (it's then only moved)."""
    with conn.cursor() as cur:
        cur.execute(
            """insert into gold_product_images (gold_product_id, url, position, source, source_url)
               values (%s, %s, coalesce((select max(position) + 1 from gold_product_images
                                         where gold_product_id = %s), 0), %s, %s)
               on conflict (gold_product_id, url) do nothing returning id""",
            (gold_product_id, url, gold_product_id, source, source_url))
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
