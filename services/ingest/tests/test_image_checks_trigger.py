"""Migration 0110's trigger: a listing leaving a gold product that keeps other
listings queues the photos that may be its own on To review > Photo checks.
The real case: KAM's Royal Fish trout was merged into Metro's trout, a search
found a Royal Fish pack for the product, and the split left it on Metro's.
Synthetic rows in a throwaway schema (see conftest)."""

from pathlib import Path

import pytest

MIGRATION = Path(__file__).resolve().parents[3] / "services" / "api" / "drizzle" / "0110_gold_image_checks.sql"


@pytest.fixture
def w(conn, seed):
    if conn.execute("select to_regclass('public.gold_image_checks')").fetchone()[0] is None:
        pytest.skip("DATABASE_URL has no gold_image_checks: apply migration 0110 first")
    conn.execute("create table gold_image_checks (like public.gold_image_checks including all)")
    # the function and triggers, created against the scratch tables (LIKE copies no triggers)
    conn.execute(MIGRATION.read_text().split("--> statement-breakpoint\n-- An AFTER ROW", 1)[1].split("\n", 1)[1]
                 .replace("--> statement-breakpoint", ""))

    class W:
        c = conn
        kam, spar, vero = seed.chain("kam"), seed.chain("spar"), seed.chain("vero")
        metro = seed.brand("Метро", "Metro")
        royal = seed.brand("Ројал Фиш", "Royal Fish")

        def product(self, *listings, brand=None):
            ids = [seed.silver(chain, raw, brand_id=b) for chain, raw, b in listings]
            return seed.gold("Пастрмка", ids, brand_id=brand), ids

        def image(self, gold, url, found_for=None):
            return str(conn.execute(
                """insert into gold_product_images (gold_product_id, url, source, found_for_silver_product_id)
                   values (%s, %s, 'search', %s) returning id""", (gold, url, found_for)).fetchone()[0])

        def checks(self):
            return conn.execute("select image_url, reason from gold_image_checks order by image_url").fetchall()

        def move(self, silver_id, to_gold):
            conn.execute("update silver_products_gold_product set gold_product_id = %s where silver_product_id = %s",
                         (to_gold, silver_id))

    return W()


def test_split_of_another_brand_queues_the_photo(w, seed):
    gold, (spar, kam) = w.product((w.spar, "PASTRMKA METRO", w.metro), (w.kam, "ПАСТРМКА БЕЛА", w.royal), brand=w.metro)
    w.image(gold, "https://img.smetka.mk/products/royal.webp")
    w.move(kam, seed.gold("Ројал Фиш Пастрмка", [], brand_id=w.royal))
    assert w.checks() == [("https://img.smetka.mk/products/royal.webp", "brand_left")]


def test_detach_queues_like_a_move(w):
    gold, (_, kam) = w.product((w.spar, "PASTRMKA METRO", w.metro), (w.kam, "ПАСТРМКА БЕЛА", w.royal), brand=w.metro)
    w.image(gold, "https://img.smetka.mk/products/royal.webp")
    w.c.execute("delete from silver_products_gold_product where silver_product_id = %s", (kam,))
    assert [r[1] for r in w.checks()] == ["brand_left"]


def test_same_brand_split_queues_nothing(w, seed):
    gold, (_, vero) = w.product((w.spar, "PASTRMKA METRO", w.metro), (w.vero, "МЕТРО ПАСТРМКА ЦРВЕНА", w.metro),
                                brand=w.metro)
    w.image(gold, "https://img.smetka.mk/products/metro.webp")
    w.move(vero, seed.gold("Метро Црвена", [], brand_id=w.metro))
    assert w.checks() == []


def test_photo_found_for_the_listing_is_queued_whatever_the_brand(w, seed):
    gold, (_, vero) = w.product((w.spar, "PASTRMKA METRO", w.metro), (w.vero, "МЕТРО ПАСТРМКА ЦРВЕНА", w.metro),
                                brand=w.metro)
    w.image(gold, "https://img.smetka.mk/products/red.webp", found_for=vero)
    w.image(gold, "https://img.smetka.mk/products/white.webp")
    w.move(vero, seed.gold("Метро Црвена", [], brand_id=w.metro))
    assert w.checks() == [("https://img.smetka.mk/products/red.webp", "found_for_listing")]


def test_merge_moving_every_listing_queues_nothing(w, seed):
    gold, _ = w.product((w.spar, "PASTRMKA METRO", w.metro), (w.kam, "ПАСТРМКА БЕЛА", w.royal), brand=w.metro)
    w.image(gold, "https://img.smetka.mk/products/royal.webp")
    keeper = seed.gold("Метро Пастрмка", [], brand_id=w.metro)
    w.c.execute("update silver_products_gold_product set gold_product_id = %s where gold_product_id = %s", (keeper, gold))
    assert w.checks() == []


def test_unbranded_listing_leaving_queues_nothing(w, seed):
    gold, (_, kam) = w.product((w.spar, "PASTRMKA METRO", w.metro), (w.kam, "ПАСТРМКА", None), brand=w.metro)
    w.image(gold, "https://img.smetka.mk/products/metro.webp")
    w.move(kam, seed.gold("Пастрмка", []))
    assert w.checks() == []


def test_branded_listing_leaving_an_unbranded_product_queues(w, seed):
    gold, (_, kam) = w.product((w.spar, "CIPURA SVEZA", None), (w.kam, "МЕТРО ЦИПУРА", w.metro))
    w.image(gold, "https://img.smetka.mk/products/metro-cipura.webp")
    w.move(kam, seed.gold("Метро Ципура", [], brand_id=w.metro))
    assert [r[1] for r in w.checks()] == ["brand_left"]


def test_photo_added_before_the_listing_joined_stays_out(w, seed):
    gold, (_, kam) = w.product((w.spar, "PASTRMKA METRO", w.metro), (w.kam, "ПАСТРМКА БЕЛА", w.royal), brand=w.metro)
    w.image(gold, "https://img.smetka.mk/products/old.webp")
    w.c.execute("update gold_product_images set created_at = now() - interval '1 day'")
    w.move(kam, seed.gold("Ројал Фиш Пастрмка", [], brand_id=w.royal))
    assert w.checks() == []
