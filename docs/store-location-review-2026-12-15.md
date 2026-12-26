# Store location review · 15 December 2026

Of 29 physical branches missing coordinates in the local database, two have retailer-provided directions and eight have strong Google Places matches. **19 still need verification.** Three online or company-wide records were excluded. Two additional Žito records already had pins in the wrong cities.

The numbers below are Smetka `stores.store_no` values. Leading numbers in branch names come from the retailer. This review makes no database changes.

## Correct the city conflicts first

The [Žito Ohrid listing](https://www.google.com/maps/search/?api=1&query=Zito+Ohrid&query_place_id=ChIJ4zN0dgXbUBMRBfRvYOjnzwE) on 7-ми Ноември is assigned to **450 · Струга**. **451 · Охрид** points to Skopje. Check the [retailer map](https://zito.com.mk/marketi/) before reassigning the Ohrid listing to 451. Find an independent Struga listing for 450. Swapping the pins would leave Struga in Skopje.

## How to read the evidence

Searches used branch names, storefront brands, street numbers and nearby landmarks. Candidates were compared with other stores in the same chain. A nearby address can identify a building without establishing which shop occupies it. The Maps links use place IDs so reviewers can reopen the results without committing Google coordinates or API responses. Follow the [ingest location guidance](../services/ingest/CLAUDE.md) before using any pin.

## Stokomak Usje matches store 345 · КИСЕЛА ВОДА 2

A receipt dated 27 November 2026, reviewed on 16 December 2026, identified **СТОКОМАК ПРОДАВНИЦА БР 63** at **Мери Бошкова 97, Скопје**. The [retailer price roster](https://stokomak.proverkanaceni.mk/) maps external ID 63 to КИСЕЛА ВОДА 2, Smetka store 345. [InStore’s opening report](https://instore.mk/category/novi-objekti/13067) places that address opposite the Usje cement plant.

The [shared map](https://share.google/So3VYDySMAgZGq7L4) shows Борис Трајковски 12 near Булевар Србија. [Pakomak](https://pakomak.mk/Pages/Index/povratni_vending_masini?selectPage=prezemi_aplikacija) lists Стокомак Усје on Борис Трајковски. Use the receipt address for the branch and verify the exact entrance before replacing the pin shared with store 285. This is a correction to an existing store, outside the 29 missing pins. Stores 296 and 348 remain unresolved.

### Matching another receipt to a branch

1. Read the branch number following `ПРОДАВНИЦА БР` and the address directly beneath it. The company address, receipt sequence and fiscal device number serve different purposes.
2. Look up the number as `stores.external_id` within the same chain. For Stokomak, price roster ID 63 corresponds to Smetka `store_no` 345. ID 1 belongs to store 285 (КИСЕЛА ВОДА). Their shared pin cannot distinguish them.
3. Cross-check the street and municipality against independent branch evidence. This example establishes one match. Other retailers may use different numbering systems. Leave conflicting matches open for review.
4. Verify coordinates separately. Record the business details and supporting sources without publishing receipt images, transaction identifiers or barcodes.

## Retailer directions (2)

| Store | Chain | Branch | Evidence |
| --- | --- | --- | --- |
| 22215 | kipper | Kipper 173 – Ohër | Ohrid, Tek Biser – ish Bazaro. Directions on the branch page. [Source](https://kipper.mk/mk/kipper-173-oher/) |
| 22217 | kipper | Kipper 169 – Shkup GTC | Skopje, GTC in Centar. Directions on the branch page. [Source](https://kipper.mk/mk/kipper-169-shkup-gtc/) |

## Strong storefront candidates (8)

| Store | Chain | Branch | Evidence |
| --- | --- | --- | --- |
| 555 | zito | [80 Ла Фамилиа ЕАСТ ГАТЕ](https://www.google.com/maps/search/?api=1&query=La+Familia+Liquor+Tobacco+%26+Gift+Shop&query_place_id=ChIJuc0lQ24VVBMRkd5LYQ3qAgQ) | East Gate Mall confirms La Familia on level −2. [Source](https://eastgatemall.mk/en/store/la-familia) |
| 22905 | tinex | [Тинекс - Карпош 3](https://www.google.com/maps/search/?api=1&query=%D0%9C%D0%B0%D1%80%D0%BA%D0%B5%D1%82+%E2%80%9E%D0%A2%D0%B8%D0%BD%D0%B5%D0%BA%D1%81%E2%80%9C+%28%D0%9A%D0%B0%D1%80%D0%BF%D0%BE%D1%88+3%29&query_place_id=ChIJY-E2iW4UVBMRnvjDisbp2fY) | Branch and street agree, Google lacks house number. [Source](https://www.tinex.com.mk/marketi) |
| 22925 | tinex | [Супер Тинекс - Битола 2](https://www.google.com/maps/search/?api=1&query=%D0%A2%D0%B8%D0%BD%D0%B5%D0%BA%D1%81+%D0%BC%D0%B0%D1%80%D0%BA%D0%B5%D1%82+%D0%B1%D1%80.2&query_place_id=ChIJ86gs9BYlVxMRSgmvnD8fOnY) | Branch number and street agree, Google lacks house number. [Source](https://www.tinex.com.mk/marketi) |
| 452 | zito | [88 Ла Фамилија Охрид](https://www.google.com/maps/search/?api=1&query=La+Familia&query_place_id=ChIJGV4JPgDbUBMRrXG_hyBYE6Q) | Distinct La Familia listing in Ohrid near the misassigned Žito pin on 450. |
| 22923 | tinex | [Тинекс - Хром (Конто)](https://www.google.com/maps/search/?api=1&query=%D0%9C%D0%B0%D1%80%D0%BA%D0%B5%D1%82+%E2%80%9E%D0%A2%D0%B8%D0%BD%D0%B5%D0%BA%D1%81%E2%80%9C+%28%D0%A5%D1%80%D0%BE%D0%BC%29&query_place_id=ChIJV6lP0vQTVBMRFL3-ADrLEm0) | Konto lists Klenoec 69, same address as the Hrom Tinex listing. [Source](https://www.kontomarket.com.mk/) |
| 22932 | tinex | [Тинекс - Драмски](https://www.google.com/maps/search/?api=1&query=%D0%A1%D1%83%D0%BF%D0%B5%D1%80+%D0%A2%D0%B8%D0%BD%D0%B5%D0%BA%D1%81+-+%D0%94%D1%80%D0%B0%D0%BC%D1%81%D0%BA%D0%B8&query_place_id=ChIJfWcC2I0TVBMRPH2yNTSjPEw) | The Dramski listing is about 33 m from Шекспирова 6. [Source](https://www.tinex.com.mk/marketi) |
| 22935 | tinex | [Тинекс - Млечен (Конто)](https://www.google.com/maps/search/?api=1&query=%D0%9A%D0%BE%D0%BD%D1%82%D0%BE+%D0%BC%D0%B0%D1%80%D0%BA%D0%B5%D1%82+-+%D0%9C%D0%BB%D0%B5%D1%87%D0%B5%D0%BD&query_place_id=ChIJb5hRoWwUVBMRfVvhzrqDfu0) | Konto Mlecen at Bagdadska 36. Google gives 36A. [Source](https://www.kontomarket.com.mk/) |
| 22931 | tinex | [Тинекс - Куманово (Конто)](https://www.google.com/maps/search/?api=1&query=Konto+Market&query_place_id=ChIJO8noeQBPVBMR30OVk0GhmGI) | Konto Kumanovo near the official square address, Marshal Tito 55. Number absent on listing. [Source](https://www.kontomarket.com.mk/) |

## Building only (5)

| Store | Chain | Branch | Evidence |
| --- | --- | --- | --- |
| 22906 | tinex | [Спот - Шипад](https://www.google.com/maps/search/?api=1&query=%D0%91%D1%83%D0%BB%D0%B5%D0%B2%D0%B0%D1%80+%D0%9A%D0%BE%D1%87%D0%BE+%D0%A0%D0%B0%D1%86%D0%B8%D0%BD+14&query_place_id=ChIJ6_14rbcVVBMRPTEcQhI7fjU) | Кочо Рацин 14 from local data. |
| 22907 | tinex | [Спот - Водњанска](https://www.google.com/maps/search/?api=1&query=%D0%9C%D0%B0%D1%98%D0%BA%D0%B0+%D0%A2%D0%B5%D1%80%D0%B5%D0%B7%D0%B0+11&query_place_id=Ei5Nb3RoZXIgVGVyZXNhIDExLCBTa29wamUgMTAwMCwgTm9ydGggTWFjZWRvbmlhIjASLgoUChIJYz_KgTYUVBMRld9RhPzHquYQCyoUChIJj_k3hTYUVBMRPYMLvOBYECw) | SPOT lists Мајка Тереза 11. Association with Водњанска is inferred. [Source](https://www.tinex.com.mk/spot) |
| 22921 | tinex | [Тинекс - Битола 1 (Конто)](https://www.google.com/maps/search/?api=1&query=%D0%9F%D1%80%D0%B8%D0%BB%D0%B5%D0%BF%D1%81%D0%BA%D0%B0+5&query_place_id=Ei3Qn9GA0LjQu9C10L_RgdC60LAgNSwgQml0b2xhLCBOb3J0aCBNYWNlZG9uaWEiMBIuChQKEgltvAJF-CRXExE8X80XFhBYTxAFKhQKEgm5pXP4VyRXExGPhY4_hmNH6w) | Konto lists Прилепска 5. The АСНОМ listing belongs to Bitola 2. [Source](https://www.kontomarket.com.mk/) |
| 22909 | tinex | [Спот - Државна Болница](https://www.google.com/maps/search/?api=1&query=%D0%9C%D0%B0%D1%98%D0%BA%D0%B0+%D0%A2%D0%B5%D1%80%D0%B5%D0%B7%D0%B0+41&query_place_id=Ei5Nb3RoZXIgVGVyZXNhIDQxLCBTa29wamUgMTAwMCwgTm9ydGggTWFjZWRvbmlhIjASLgoUChIJS3YbzzYUVBMRY4EhqWAWfQEQKSoUChIJj_k3hTYUVBMRPYMLvOBYECw) | Мајка Тереза 41 from local data. |
| 22929 | tinex | [Тинекс - Стара Телевизија](https://www.google.com/maps/search/?api=1&query=%D0%9D%D0%B8%D0%BA%D0%BE%D0%BB%D0%B0+%D0%9F%D0%B0%D1%80%D0%B0%D0%BF%D1%83%D0%BD%D0%BE%D0%B2+27-2%2F2&query_place_id=ChIJ-7lZZHYUVBMRjxKRePOo2EI) | Address result for a unit at Никола Парапунов 27. [Source](https://www.tinex.com.mk/marketi) |

## Branch identity needs review (7)

| Store | Chain | Branch | Evidence |
| --- | --- | --- | --- |
| 373 | zito | [10 Жито Ване Кат](https://www.google.com/maps/search/?api=1&query=%D0%96%D0%B8%D1%82%D0%BE+%D0%9C%D0%B0%D1%80%D0%BA%D0%B5%D1%82%D0%B8+%D0%92%D0%B0%D0%BD%D0%B5&query_place_id=ChIJqQ4RcIkpVBMRdy1McApXl1E) | Vane stores 372 and 373 may share premises. Floor unverified. |
| 455 | zito | [91 Тетово тетовчанка](https://www.google.com/maps/search/?api=1&query=%D0%96%D0%B8%D1%82%D0%BE+%D0%9C%D0%B0%D1%80%D0%BA%D0%B5%D1%82%D0%B8&query_place_id=ChIJB7xPZ8PwUxMRdxM2TjZP_mc) | Town only, verify Tetovcanka. |
| 22912 | tinex | [Тинекс - Илинден](https://www.google.com/maps/search/?api=1&query=Super+Tinex&query_place_id=ChIJK-oWWgA_VBMR4Sf2o_3rvow) | Town matches, street unverified. [Source](https://www.tinex.com.mk/marketi) |
| 348 | stokomak | [НОВОСЕЛСКИ ПАТ](https://www.google.com/maps/search/?api=1&query=%D0%9C%D0%B0%D1%80%D0%BA%D0%B5%D1%82+%E2%80%9E%D0%A1%D1%82%D0%BE%D0%BA%D0%BE%D0%BC%D0%B0%D0%BA%E2%80%9C+%28%D0%94%D0%B0%D0%BC%D0%B5+%D0%93%D1%80%D1%83%D0%B5%D0%B2%29&query_place_id=ChIJMxsrrncTVBMR9Pj6XbSdKgk) | Opening announcement gives ul. 1 no. 3B, Novoselski Pat. Dame Gruev listing lacks this address. [Source](https://www.linkedin.com/feed/update/urn%3Ali%3Aactivity%3A7080945991280902144/) |
| 296 | stokomak | [СИНГЕЛИЧ](https://www.google.com/maps/search/?api=1&query=%D0%A1%D1%82%D0%BE%D0%BA%D0%BE%D0%BC%D0%B0%D0%BA&query_place_id=ChIJsyz1Jbc_VBMRz0h0k2IchA0) | Different from store 316. Cento listing does not confirm Singelic. |
| 608 | viola | [Аптека Арт К4](https://www.google.com/maps/search/?api=1&query=%D0%91%D1%83%D0%BB%D0%B5%D0%B2%D0%B0%D1%80+%D0%9F%D0%B0%D1%80%D1%82%D0%B8%D0%B7%D0%B0%D0%BD%D1%81%D0%BA%D0%B8+%D0%9E%D0%B4%D1%80%D0%B5%D0%B4%D0%B8+62&query_place_id=ChIJYy1SU2kUVBMRO1PJOQYYwTc) | Viola lists Карпош 4 at number 62, [Moj Lek](https://mojlek.mk/sr/apteka/viola-art-302) lists Art at 80 and a business result gives 87. [Source](https://viola.mk/apteki.html) |
| 22911 | tinex | [Спот - Младина](https://www.google.com/maps/search/?api=1&query=Spot-on&query_place_id=ChIJqxxRHgAVVBMRYJ2SLt5maZo) | Dame Gruev 5 listed by SPOT. Mapping to Mladina unconfirmed. [Source](https://www.tinex.com.mk/spot) |

## Conflicting address results (2)

| Store | Chain | Branch | Evidence |
| --- | --- | --- | --- |
| 22910 | tinex | [Тинекс - Центар](https://www.google.com/maps/search/?api=1&query=%D1%83%D0%BB.+%D0%92%D0%B0%D1%81%D0%B8%D0%BB+%D0%93%D0%BB%D0%B0%D0%B2%D0%B8%D0%BD%D0%BE%D0%B2+3&query_place_id=ChIJQXlCrbQVVBMRr_sDRjQfFAk) | Two results for Васил Главинов 3 are about 53 m apart. [Source](https://www.tinex.com.mk/marketi) |
| 22920 | tinex | [Тинекс - Мајчин Дом](https://www.google.com/maps/search/?api=1&query=%D0%91%D1%83%D0%BB%D0%B5%D0%B2%D0%B0%D1%80+%D0%88%D0%B0%D0%BD%D0%B5+%D0%A1%D0%B0%D0%BD%D0%B4%D0%B0%D0%BD%D1%81%D0%BA%D0%B8+13&query_place_id=EjlCb3VsZXZhcmQgSmFuZSBTYW5kYW5za2kgMTMsIFNrb3BqZSAxMDAwLCBOb3J0aCBNYWNlZG9uaWEiMBIuChQKEgmFFvIjlRVUExEDYe98_b1l0hANKhQKEgmRc0rA8hVUExEfoZ6Yhgdbiw) | Two results for Јане Сандански 13 are about 710 m apart. [Source](https://www.tinex.com.mk/marketi) |

## No reliable match (5)

| Store | Chain | Branch | Evidence |
| --- | --- | --- | --- |
| 445 | zito | 81 Ла Фамилиа Кавадарци | No matching liquor shop found in Kavadarci. |
| 447 | zito | 83 Жито Дос Велес | Top result belongs to store 392, Општина. |
| 22937 | tinex | Супер Тинекс - Цветен | The flower market landmark does not identify a Tinex branch. |
| 438 | zito | 72 Жито Кочани Излез | Results belong to stores 380, 367 and 413. |
| 443 | zito | 78 Ла Фамилиа Велес | Restaurant of the same name excluded. |
