"""store_towns: the town in a geocoder's address line, from real Google and
Nominatim answers (2026-11-24)."""
import pytest

from store_towns import real_city, town_in


@pytest.mark.parametrize("address, town", [
    ("Bulevar Cvetan Dimov broj 15, Kavadarci", "Кавадарци"),
    ("MK, Прашка 28-70, Shkupi 1000", "Скопје"),
    ("GTC Global, Стоковна Куќа Југопромет, Благој Јанков Мучето 1, Strumicë", "Струмица"),
    ("Тошо Арсов, Доклевац, Недопирливи, Кочани, Општина Кочани, 2300, Северна Македонија", "Кочани"),
    ("Костурски Херои, Буњаковец, Центар, Општина Центар, Скопје, Град Скопје, 1000, Северна Македонија", "Скопје"),
    ("Ilindenska Nr. 4, Velesi 1400", "Велес"),
    ("P5PR+RPH, Кеј Маршал Тито, Штип 2000", "Штип"),
    ("Желино, Општина Желино, 1225, Северна Македонија", "Желино"),
    ("Охридска 5, Скопје 1000", "Скопје"),  # a street named after a town
    ("Velešta", None),
    ("Ул. Борис Крајгер бр.20 А, Komuna e Shtipit 2000", "Штип"),
    ("Bulevar Cvetan Dimov broj 15, Kavadarc 1430", "Кавадарци"),
])
def test_town_in(address, town):
    assert town_in(address) == town


@pytest.mark.parametrize("city, name, address, real", [
    ("Тетово", "Киппер 001, Тетово", "Киппер 001, Тетово", True),
    ("", "Киппер 001, Тетово", "Киппер 001, Тетово", False),
    ("КАРПОШ 2", "КАРПОШ 2", "КАРПОШ 2", False),  # Stokomak repeats the label
    ("Центар", "ВЕРО 9", "Бул. Кочо Рацин бр.1", True),
    ("Велес", "Велес", "ул. Алексо Демниевски Бауман бр. 53", True),  # KAM: the label is the town
    ("КРУШЕВО", "КРУШЕВО", "КРУШЕВО", True),
    ("Strumicë", "Kipper 129 – Strumicë", "Kipper 129 – Strumicë", False),
    ("National", "dm.mk", None, True),
])
def test_real_city(city, name, address, real):
    assert real_city(city, name, address) is real
