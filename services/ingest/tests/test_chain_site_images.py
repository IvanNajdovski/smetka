"""chain_site_images.py: page names built from real listings."""

import pytest

from chain_site_images import kam_page, kam_slug, name_key, ramstore_keys, ramstore_page


@pytest.mark.parametrize(
    "raw, slug",
    [
        ("ГРОЗЈЕ ЦРНО", "grozje-crno"),
        ("СЕМЕ МОРКОВ МИНИ ГРАДИНАРСКИ", "seme-morkov-mini-gradinarski"),
        ("ПИЛЕШКИ КОПАН СО НАДКОП. СВЕЖ КОКО ДА", "pileski-kopan-so-nadkop-svez-koko-da"),
        ("КОПАН МИСИРКИН СВЕЖ 1КГР ВИНДИЈА", "kopan-misirkin-svez-1kgr-vindija"),
        ("ЛОСОС ФИЛЕТА ЧАДЕНА 100Г", "losos-fileta-cadena-100g"),
        ("ЏЕМ ЃЕВРЕК ЌЕБАП ЉУТО ЊОКИ ЅИД", "dzem-gevrek-kebap-ljuto-njoki-dzid"),
    ],
)
def test_kam_slug(raw, slug):
    assert kam_slug(raw) == slug


@pytest.mark.parametrize(
    "raw, page",
    [
        ("ОЛИВИЈА МАСЛИНКА ЦРНА 720Г", "оливија-маслинка-црна-720г"),
        ("СТОБИ ФЛИПС СО КИКИРИКИ МАГНУС 200Г ", "стоби-флипс-со-кикирики-магнус-200г-"),
        ("ЈАПОНСКО ЈАБОЛКО 1КГ. (Р)", "јапонско-јаболко-1кг"),
        ("ДИЊА РУСКИ АНАНАС 1КГ (P)", "диња-руски-ананас-1кг"),
    ],
)
def test_ramstore_key_matches_page_name(raw, page):
    assert name_key(page) in ramstore_keys(raw)


def test_kam_page_reads_json_ld_and_drops_br():
    text = (
        '<script type="application/ld+json">{"@type":"Product","name":"САЛАТА&lt;br&gt;СИМФОНИЈА",'
        '"image":["https://www.kam.com.mk/2025/11/12/x.png"]}</script>'
    )
    assert kam_page(text) == ("САЛАТА СИМФОНИЈА", "https://www.kam.com.mk/2025/11/12/x.png")


def test_kam_page_without_image_is_a_miss():
    text = '<script type="application/ld+json">{"@type":"Product","name":"КОПАН","image":[]}</script>'
    assert kam_page(text) is None


def test_ramstore_page_skips_placeholder_and_resolves_relative_url():
    base = "https://ramstoredodoma.com.mk/x"
    real = '<meta property="og:image" content="/images/thumbs/0006222_olivia_510.jpg" /><h1>ОЛИВИЈА</h1>'
    assert ramstore_page(real, base) == ("ОЛИВИЈА", "https://ramstoredodoma.com.mk/images/thumbs/0006222_olivia_510.jpg")
    placeholder = '<meta property="og:image" content="/images/thumbs/default-image_510.png" />'
    assert ramstore_page(placeholder, base) is None
