"""geocode_stores.py's query building, on real store strings (no network)."""
import pytest

from geocode_stores import clean_label, clean_street, confidence, queries


@pytest.mark.parametrize("raw,want", [
    ("Киппер 049, Охрид", "Охрид"),
    ("Kipper 068 – Resnje", "Resnje"),
    ("КАРПОШ 2", "КАРПОШ"),
    ("01 Продавница - Амаро Аеродром", "Аеродром"),
    ("Продавница 3 - Амаро Карпош", "Карпош"),
    ("10 Жито Ване Кат", "Ване Кат"),
    ("К.ВОДА 1", "Кисела Вода"),
    ("SPAR M.71 Пробиштип", "Пробиштип"),
    ("Аптека Буњаковец", "Буњаковец"),
])
def test_clean_label(raw, want):
    assert clean_label(raw) == want


@pytest.mark.parametrize("raw,want", [
    ("Ул.Ферид Мурати бр.5 Чаир", "Ферид Мурати 5 Чаир"),
    ("Ул. ЈНА бр.189-03/1, Гостивар", "ЈНА 189, Гостивар"),
    ("Бул. Јане Сандански бр.71А Аеродром", "Јане Сандански 71 Аеродром"),
    ("Матеја Матевски бр.20/лок.4 Аеродром", "Матеја Матевски 20 Аеродром"),
    ("Беласица бр. 2 (East Gate Mall)", "Беласица 2"),
])
def test_clean_street(raw, want):
    assert clean_street(raw) == want


def test_no_place_for_online_and_company_wide():
    assert queries("Eurofarm Online", "Online", "Online") == []
    assert queries("Месара Атанасовски", "Company-wide", "Company-wide") == []


def test_spar_name_is_not_a_street():
    # "Булевар" in a store name repeated as its address isn't an address
    qs = queries("SPAR M.10 Радовиш Булевар", "SPAR M.10 Радовиш Булевар", "Радовиш")
    assert all(q["kind"] != "street" for q in qs)
    assert qs[-1] == {"q": "Радовиш", "kind": "town", "skopje": False}


def test_vero_centar_means_skopje():
    qs = queries("ЏАМБО 1", "Бул. Кочо Рацин бр.1", "Центар")
    assert qs[0] == {"q": "Кочо Рацин 1, Скопје", "kind": "street", "skopje": False}


def test_neighbourhood_label_tries_skopje_first():
    qs = queries("ЃОРЧЕ ПЕТРОВ 2", "ЃОРЧЕ ПЕТРОВ 2", "ЃОРЧЕ ПЕТРОВ 2")
    assert qs[0] == {"q": "ЃОРЧЕ ПЕТРОВ", "kind": "label", "skopje": True}


@pytest.mark.parametrize("kind,hit,want", [
    ("street", {"addresstype": "road", "category": "highway"}, 0.9),
    ("label", {"addresstype": "road", "category": "highway"}, 0.3),
    ("label", {"addresstype": "suburb"}, 0.6),
    ("town", {"addresstype": "city"}, 0.3),
])
def test_confidence(kind, hit, want):
    assert confidence(kind, hit) == want
