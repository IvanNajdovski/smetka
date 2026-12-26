# Christmas pack contents handoff

**15 December 2026 · Новогодишни пакетчиња · research only**

The NAS snapshot has 131 products in this category, including 89 released. Of the released products, 14 have at least one contents row and 75 have none. Five of the 75 already had weight-matched research. That leaves **70 released products** in this search. All 70 were searched. No contents were written to the database.

## Start here

1. Open [remaining-70.csv](remaining-70.csv), sorted by evidence. Search the admin catalogue by the full product ID. The six-digit IDs in the older duplicate review are historical prefixes.
2. Check [store-names.csv](store-names.csv) for the original spelling, year, seller and barcode. The 132 listings include multiple sellers for some products. A barcode on one listing does not verify the others.
3. For eleven of the 70 products, [candidate-items.csv](candidate-items.csv) has a breakdown to check against the pack. Filter by **both product_id and source_edition**. The 119 rows include competing editions and alternative matches. Never import the whole file.
4. Confirm each assortment against a local wrapper or a distributor specification. Check whether someone has already added contents using [check-coverage.sql](check-coverage.sql). Save quantities and the source URL. Only link an individual catalogue product when its flavour and size match. Leave uncertain links open.

The files use UTF-8. Import barcodes as text. Unit amounts are per piece. A blank amount means unknown. Components use short English descriptions. Gifts and packaging are noted separately in the review notes. Liquids and solids have separate units.

## Review order

| Evidence | Records | Next step |
| --- | ---: | --- |
| Strong | 2 | Check HiPP and Riegelein first. |
| Candidate | 4 | Verify the local edition for Roshen 730 g, Žito 935 g and two Moja Kravica listings. |
| Partial | 1 | Schogetten has a 5 × 100 g lead. Flavours are unknown. |
| Conflict | 12 | Resolve differences in barcodes, weights, editions or product names. |
| Check category | 1 | SPAR calls the Vincinni 460 g backpack Back to School. |
| Identity only | 6 | The source identifies the product but omits its contents. |
| Unresolved | 44 | No reliable itemization found. Use the recorded query and store names to request label photos. |

### Two strongest leads

- **HiPP 5/1** (`82ae2170`). [Paket.mk](https://www.paket.mk/product/hipp-novogodishno-paketche-765gr) lists five foods totalling 765 g. Barcode 4062300032026 matches Montenegro. The catalogue's 5/1 is a count. Vero explicitly mentions 2025, so check the year across stores.
- **Riegelein house 174 g** (`734bc2e5`). [Kaufland](https://www.kaufland.at/product/509171343/) lists one 65 g Santa, three milk-cream cones, one milk chocolate cone and seven milk chocolate balls. Compare EAN 4013900509029 with the local packaging. The listing omits individual weights for the cones and balls.

### Avoid false matches

- **Vitaminka Looney Tunes** has the same barcode 5310005027533 and code 6043 in [2024, page 7](https://vitaminka.company/wp-content/uploads/2024/10/Vitaminka_catalog_2024_2025_WEB.pdf#page=7) and [2025, page 6](https://vitaminka.company/wp-content/uploads/2025/12/vitaminka-clubeconomy-novogodisna-ponuda-catalog-2025.pdf#page=6). The earlier list totals 23 pieces and 1,075 g. The later one totals 26 pieces and 1,044 g. SPAR omits the year.
- **Vitaminka 899 g** has 844 g of listed items. The 55 g difference remains unexplained. The manufacturer lists another weight under the same barcode.
- **Vincinni** uses 5310115007470 on several backpacks. The 935 g list is a lead for the unbranded Žito pack only. The 950 g record needs separate evidence.
- **Moja Kravica** Type 1 includes 800 ml of drinks and 321 g of sweets. The retailer barcode also appears on a 1,730 g/L listing. Type 2 appears against two possible records. Check packaging and gifts before assigning either assortment.
- **Busto 360 g** has a matching green box and matching weight, but the retailer and Montenegro barcodes differ. **Roshen 730 g** is a Ukrainian assortment. Its shape and edition still need local confirmation.

## Previously researched and outside the 70

[previous-five.csv](previous-five.csv) contains 63 component lines for Evropa Elka 485 g and Vitaminka 394, 592, 593 and 1,161 g. Their sums match the published weights. Check the 592 g Type 2 and 593 g Type 1 bag separately because the sources share barcode 5310005014717.

Three released Štark packs already have contents, but the snapshot lacks the following lines. Check for equivalent labels before adding.

| Product ID | Missing line | Retail listing |
| --- | --- | --- |
| 243e1f40-1f27-4254-93ee-72c94769ede0 | Prima salted sticks 40 g | [Red 658 g](https://ananas.mk/proizvod/stark-novogodisno-paketce-crveno-658-g/7483774) |
| 76758432-1ad4-4539-9790-c5cba5d23ee2 | Prima peanut sticks 100 g | [Green 856 g](https://ananas.mk/proizvod/stark-novogodisno-paketce-zeleno-856-g/7483780) |
| 55ce97d6-d3b9-4a4d-9f9f-604a69feb04e | Prima salted sticks 95 g | [Yellow 1,046 g](https://ananas.mk/proizvod/stark-novogodisno-paketce-zolto-1046-g/7483778) |

## Kraš 1,133 g follow-up

The released Ramstore listing lacks a barcode and box type. Ramstore is the retailer. The catalogue now uses КРАШ Новогодишно Пакетче 1133г. The original store text remains in store-names.csv.

[Reptil on Wolt](https://wolt.com/mk/mkd/skopje/venue/reptil-market-aerodrom/items/menucategory-2) labels a red box 1,133 g. Its listing data also uses code 022309, GTIN 3850102505944 and the [same front photo](https://imageproxy.wolt.com/assets/6b101bf6616e1047156a1c7f) for a 1,145 g box. [Paket.mk](https://www.paket.mk/product/kra-novogodishno-paketche-crvena-kutia-1145gr) gives that GTIN and nine items totaling 1,145 g, 12 g over the target.

The nine candidate rows describe only the 1,145 g edition. Obtain a Ramstore back-label photo showing weight, barcode and assortment before linking components or merging the pending Type C red box.
