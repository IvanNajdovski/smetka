"""gold_images: several images per gold product, gold_products.image_url
always the first one."""

from gold_images import add_gold_image, move_gold_images, remove_gold_image


def _state(conn, gid):
    urls = [u for (u,) in conn.execute(
        "select url from gold_product_images where gold_product_id = %s order by position", (gid,))]
    primary = conn.execute("select image_url from gold_products where id = %s", (gid,)).fetchone()[0]
    return urls, primary


def test_images_append_and_the_first_is_primary(conn, seed):
    gid = seed.gold("Јогурт 1кг")
    assert add_gold_image(conn, gid, "https://a/1.jpg", "search")
    assert add_gold_image(conn, gid, "https://a/2.jpg", "montenegro")
    assert not add_gold_image(conn, gid, "https://a/1.jpg", "search")  # same URL twice: one row
    assert _state(conn, gid) == (["https://a/1.jpg", "https://a/2.jpg"], "https://a/1.jpg")


def test_primary_moves_to_front_and_removal_promotes_the_next(conn, seed):
    gid = seed.gold("Јогурт 1кг")
    for i in (1, 2, 3):
        add_gold_image(conn, gid, f"https://a/{i}.jpg", "search")
    add_gold_image(conn, gid, "https://a/3.jpg", "url", primary=True)
    assert _state(conn, gid) == (["https://a/3.jpg", "https://a/1.jpg", "https://a/2.jpg"], "https://a/3.jpg")
    remove_gold_image(conn, gid, "https://a/3.jpg")
    assert _state(conn, gid) == (["https://a/1.jpg", "https://a/2.jpg"], "https://a/1.jpg")
    remove_gold_image(conn, gid, "https://a/1.jpg")
    remove_gold_image(conn, gid, "https://a/2.jpg")
    assert _state(conn, gid) == ([], None)


def test_merge_moves_images_after_the_keepers(conn, seed):
    keep, gone = seed.gold("Јогурт 1кг"), seed.gold("Јогурт 1кг")
    add_gold_image(conn, keep, "https://a/1.jpg", "search")
    for u in ("https://a/1.jpg", "https://a/2.jpg", "https://a/3.jpg"):
        add_gold_image(conn, gone, u, "search")
    moved_id = conn.execute("select id from gold_product_images where url = 'https://a/2.jpg'").fetchone()[0]
    with conn.cursor() as cur:
        move_gold_images(cur, gone, keep)
    assert _state(conn, keep) == (["https://a/1.jpg", "https://a/2.jpg", "https://a/3.jpg"], "https://a/1.jpg")
    assert _state(conn, gone) == ([], "https://a/1.jpg")  # the product's own image_url, deleted next anyway
    assert conn.execute("select gold_product_id::text from gold_product_images where id = %s", (moved_id,)).fetchone()[0] == keep
