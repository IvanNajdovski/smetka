# Retail barcode candidates · 29 December 2026

[Candidate barcodes](candidates.tsv) lists one row per product and retail code, including a source and review note. Import GTINs as text.

All 24 candidates for 20 products passed checksum and catalog collision checks. No assignments were made. Verify the local pack before import. Four dmBio items have different codes in Serbia and Croatia. The [Denkmit ingredient sheet](https://content.services.dmtech.com/rootpage-dm-shop-de-de/resource/blob/2819006/82410b6337d5cdcb93fcd7a20f4c106c/4066447790696-denkmit-wc-reiniger-nat-750ml-data.pdf) confirms the Nature variant for 4066447790696.

Run check.py from this directory with services/ingest on PYTHONPATH and the configured ingest environment to repeat the checksum and catalog checks. The script performs no database writes.

## Becutan 72-count correction

The standard pack was the only missing barcode among eight products priced by exactly 14 enabled chains on 28 December. The Montenegro listing and the dm regional match point to the standard product. The existing chain assignment and two barcode-based label sightings point to almond.

| Pack | EAN-13 | Evidence |
| --- | --- | --- |
| Standard with chamomile | 5310001910730 | [GS1 Macedonia](https://www.katalog.com.mk/Katalog/GTINPrikaz.aspx?GTIN=05310001910730) and [Paket.mk](https://www.paket.mk/product/becutan-vlazhni-maramici-721) |
| Almond oil | 5310001282271 | [Paket.mk](https://www.paket.mk/product/becutan-vlazhni-maramici-so-badem-721) |

These two codes are separate from the 24 unassigned candidates. Run `python becutan.py` with the same environment as check.py for a rolled-back trial. The script requires the reviewed products, assignments and evidence. It corrects the chain assignment, reconciles four chamomile sightings and checks the new almond sighting with the ingest promotion rules. The explicit `--apply` option commits both changes together. Merging this PR alone does not update the database.

## Garnier Color Naturals 7 Natural Blond

The only missing assignment among 29 products priced by exactly 12 enabled chains on 28 December was shade 7. The Montenegro listing and [Paket.mk](https://www.paket.mk/product/garnier-color-naturals-farba-za-kosa-7-natural-blond) agree on **3600540335647**. [dm Serbia article 2109407](https://products.dm.de/product/products/detail/rs/dan/2109407) uses 3600540640192. That regional code is excluded.

Run `python garnier7.py` with the same environment as check.py. It verifies the linked Montenegro listing, records Paket evidence, checks the ingest promotion rules and tests the assignment in a transaction that rolls back by default. Use `--apply` to persist this single assignment and its two confirmed sightings. This operation is independent of the Becutan correction and the original candidate list.

## Products priced by exactly 11 chains on 28 December

Run `python eleven.py` in the same ingest environment for a rolled-back trial. The optional `--apply` commits these three changes together. The trial increased coverage from 124 to 127 of 134 products.

| Product | EAN-13 | Evidence |
| --- | --- | --- |
| Garnier Color Naturals 8 | 3600540335654 | Montenegro shade 8 confirmed by [dm Croatia](https://www.dm.hr/p/d/2024587/garnier-color-naturals-boja-za-kosu-8-natural-light-blond) |
| Garnier Color Naturals 9.1 | 3600540335715 | Montenegro shade 9.1 confirmed by [dm Croatia](https://www.dm.hr/p/d/2028528/garnier-color-naturals-boja-za-kosu-9-1-natural-extra-light-ash-blonde) |
| Dove Men+Care Extra Fresh 150 ml | 8717644579886 | Montenegro lists standard and Advanced separately. The [standard spray](https://uae.sharafdg.com/product/dove-mencare-48h-extra-fresh-150ml-deodorant/) code currently sits on Advanced. |

The script keeps 8720181284427 on Advanced, matching Montenegro and [dm Serbia](https://www.dm.rs/p/d/2705034/dove-men-care-advanced-extra-fresh-anti-perspirant-dezodorans-u-spreju). It leaves 8720181570452 unassigned because [Paket.mk](https://www.paket.mk/product/dove-men-care-extra-fresh-deodorant-za-mazhi-150ml) says Extra Fresh while the [photo](https://storage.googleapis.com/paket.mk/assets/KOL11416.jpg) shows Fresh.

Seven produce records remain open. Pineapple, cucumber, ginger, mandarins and bananas include loose or weight-based listings. Orange and red grapefruit mix loose and netted listings. No single retail pack was established for any of these records.

## Follow-up on seven produce records

Across 114 linked raw listings for the seven products, no feed supplied a barcode. [Selected listings](produce-listings.tsv) preserves 16 chain-specific SKUs as text and two additional packed listings. Keep leading zeros. These IDs only identify items inside their own chain.

[Same-store comparisons](pack-prices.tsv) use the December 28, 2026 UTC snapshot, positive in-stock prices in MKD and distinct stores within each chain that offered both forms. Prices differed in all 92 comparisons. Review the grouping before considering any future pack-specific code.

- Ramstore lists oranges under 27010436 and netted oranges under 27010516. The [Ramstore price list](https://ramstore.com.mk/marketi/ramstore-park/) distinguishes the net. Dim also lists packed oranges separately.
- [Stokomak](https://stokomak.proverkanaceni.mk/?org=5&page=2&perPage=100&search=) lists red grapefruit loose and in a 1 kg net marked 75–84.
- No grouping changes are included.

## Products priced by exactly ten chains on 28 December

Run `python ten.py` in the ingest environment for a trial. Only `--apply` persists these three assignments. The trial raised coverage from 219 to 222 of 239.

| Product | EAN | Evidence |
| --- | --- | --- |
| Colgate Propolis 75 ml | 6920354836039 | [Bomago item 009626](https://img1.wsimg.com/blobby/go/504e20f5-7835-4bd6-8ad3-298d1f3b9126/CENOVNIK%20NA%20ARTIKLI%2008.05.2025.pdf#page=24) and [dm Slovenia](https://www.dm.si/p/d/2275302/colgate-zobna-pasta-propolis). Excludes Whitening 6920354836091 and the twin pack. |
| Kraš Animal Kingdom 5 × 15 g | 3850102010721 | [Paket.mk multipack](https://www.paket.mk/product/krash-zhivotinsko-carstvo-set-5x15gr) |
| Bravo Premium 200 g | 5319990088482 | [Paket.mk](https://www.paket.mk/product/bravo-premium-kafe-200gr) and [Bomago item 001975](https://img1.wsimg.com/blobby/go/504e20f5-7835-4bd6-8ad3-298d1f3b9126/CENOVNIK%20NA%20ARTIKLI%2008.05.2025.pdf#page=9) |

### Held for review

- Cedevita forest fruit candies 18 g have two leads. [dm Bosnia](https://products.dm.de/product/products/detail/ba/dan/2559474) lists 38506246, also visible in a search excerpt of [Joki item 3087](https://jokikompani.mk/Cenovnik.pdf#page=100). The Joki PDF could not be reopened. [Bomago item 004554](https://img1.wsimg.com/blobby/go/504e20f5-7835-4bd6-8ad3-298d1f3b9126/cenovnik%2030.3.26.pdf#page=14) lists 3850322005507. Verify the current local wrapper.
- [Gloss universal wipes](https://www.alkaloid.mk/product/gloss-wet-wipes-universal) need a household variant match. The antibacterial code 5310001210236 is already assigned elsewhere.
- Winston Blue and Davidoff Gold Slim include Style or Superslims wording in linked listings. No exact Macedonian pack code was verified.
- Perutnina frozen chicken trays include approximate weights. Boneless pork and potatoes mix packaged and loose listings. The other ten produce records lack evidence for one specific retail pack.

## Nine-chain review

[Review of all 44 gaps](nine-review.tsv) records proposals and reasons for holding the remaining records. The codes examined include rejected matches and conflicting assignments. Never import this table directly. The group includes two pending products.

Run `python nine.py` with the ingest environment for a rolled-back trial. The explicit `--apply` option writes the ten reviewed changes together. The script uses helpers from ten.py and eleven.py without running those batches. The 28 December snapshot went from 356/400 to 366/400 in the trial.

- Four local matches cover ordinary Barilla Penne Rigate, Gorska still water in PET, Rexona Cotton Dry and Frosch Baby Sensitive. Gorska uses the EAN-13 representation of the GS1 Macedonia trade item number.
- The Montenegro Sprite 5+1 offer matches six 330 ml cans. The code belongs to the multipack.
- Colgate Natural Extracts and Rexona Advanced Cobalt each take their own code from a similar record that retains a separate barcode. The trial leaves unrelated sightings and existing rejections intact.
- [Gloss Flower](https://paket.mk/product/gloss-flower-vlazhni-maramchinja-za-chistenje-1001) and Lemon should be reviewed separately. The Max White Purple assignment needs a local check of the [Advanced White alternative](https://products.dm.de/product/products/detail/rs/dan/3068833).

### Nine-chain follow-up

- [Every Day All Cotton](https://www.paket.mk/product/every-day-all-cotton-sekodnevni-vloshki-601) matches the Normal 60 pack. [Evropa](https://evropa.com.mk/en/product/69) lists separate unit and carton barcodes for Bonbonuar 100 g. Only the unit code is proposed.
- [Bomago item 010039](https://img1.wsimg.com/blobby/go/504e20f5-7835-4bd6-8ad3-298d1f3b9126/CENOVNIK%20NA%20ARTIKLI%2008.05.2025.pdf#page=24) independently lists the 250 g cocoa Frondi pack. The catalog and [retailer image](https://www.paket.mk/product/frondi-cocoa-vafli-so-kakao-polnee-250gr) show the same cocoa pack. The script keeps the rejected Paket sighting unchanged and checks the independent local price list.
- Two prior rejections warrant manual review. [Kraš, page 16](https://www.kras.hr/datastore/filestore/73/Katalog_Izvoz-2023-6x.pdf#page=16) identifies Bronhi Original 100 g and the [local bag](https://storage.googleapis.com/paket.mk/uploads/ZMA11065.jpg) confirms Original. The [Good Nature box](https://storage.googleapis.com/paket.mk/uploads/PNS16756.jpg) shows 60% cranberries and 100 g. Neither code is assigned by this script.
- The TSV links the two Alexandria records and Metro hake to their registry evidence and lists the existing owners for review. Check the Classic and Cuvée records separately. No products are merged.

## Eight-chain review

The [91 reviewed gaps](eight-review.tsv) use December 28 positive prices at eight distinct enabled chains, joined to catalog assignments on December 30. The later catalog mapping gives 761 products and 670 with a barcode. The table includes rejected and mismatched codes, so use the decisions and reasons before considering any code.

Run `python eight.py` with the ingest environment for a rolled-back trial. The default batch adds 12 previously unassigned codes and moves regular Divella spaghetti off the wholegrain record. The wholegrain pack retains 8005121052084. Default coverage reached 683/761. Badel and Grand use exact Montenegro raw feed matches. Bomago independently supports the Polimark tube while the original rejected sighting stays unchanged.

The optional `--include-transfers` trial reached 686/761. It moves the only codes on Cabernet Sauvignon, lemon sparkling water and blueberry green tea to [Vranec](https://tikves.rs/proizvodi/tikves-luda-mara-vranec-075l/), [plain sparkling water](https://paket.mk/product/pelisterka-gazirana-voda-15l) and [plain green tea](https://www.dm.hr/p/d/2394295/franck-zeleni-caj-20-vrecica). Each previous owner falls outside the eight-chain group and would need a replacement. Total catalog coverage is unchanged by these three moves.

Only `--apply` persists changes. The script checks the reviewed owners and sources and stops on conflicts. Tests covered both modes, repeated execution, simulated reassignment, preservation of the prior rejection and rollback. No live changes were made.
