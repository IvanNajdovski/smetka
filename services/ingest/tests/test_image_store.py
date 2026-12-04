"""No hotlinks: only our own R2 (not its review/ area) or /uploads/ paths
may be saved; add_gold_image stores an outside URL on R2 first."""

import pytest

import gold_images
import image_store

BASE = "https://img.smetka.mk"


@pytest.fixture(autouse=True)
def _base(monkeypatch):
    monkeypatch.setenv("CLOUDFLARE_R2_PUBLIC_BASE_URL", BASE + "/")


@pytest.mark.parametrize("url,own", [
    (f"{BASE}/products/abc-123.webp", True),
    ("/uploads/products/abc.webp", True),
    (f"{BASE}/review/x.jpg", False),  # waiting for a person, never live
    ("https://vitaminka.company/wp-content/uploads/stobi.png", False),
    ("https://img.smetka.mk.evil.com/x.png", False),
    ("http://img.smetka.mk/products/x.webp", False),
])
def test_is_own_url(url, own):
    assert image_store.is_own_url(url) is own


class _Cur:
    def __init__(self):
        self.calls = []

    def execute(self, sql, params=None):
        self.calls.append((sql, params))

    def fetchone(self):
        return ("id",)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class _Conn:
    def __init__(self):
        self.cur = _Cur()

    def cursor(self):
        return self.cur


def test_outside_url_is_stored_on_r2_first(monkeypatch):
    monkeypatch.setattr(image_store, "fetch_image", lambda client, url: (b"img", "png"))
    monkeypatch.setattr(image_store, "store_product_image", lambda body, gid: f"{BASE}/products/{gid}-ff.webp")
    conn = _Conn()
    gold_images.add_gold_image(conn, "g1", "https://amaro.mk/a.jpg", "chain_site")
    insert = conn.cur.calls[0][1]
    assert insert[1] == f"{BASE}/products/g1-ff.webp"
    assert insert[4] == "https://amaro.mk/a.jpg"  # kept as the credit


def test_unfetchable_outside_url_writes_nothing(monkeypatch):
    monkeypatch.setattr(image_store, "fetch_image", lambda client, url: None)
    conn = _Conn()
    assert gold_images.add_gold_image(conn, "g1", "https://amaro.mk/gone.jpg", "chain_site") is False
    assert conn.cur.calls == []
