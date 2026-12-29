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
