# Retail barcode candidates · 29 December 2026

[Candidate barcodes](candidates.tsv) lists one row per product and retail code, including a source and review note. Import GTINs as text.

All 24 candidates for 20 products passed checksum and catalog collision checks. No assignments were made. Verify the local pack before import. Four dmBio items have different codes in Serbia and Croatia. The [Denkmit ingredient sheet](https://content.services.dmtech.com/rootpage-dm-shop-de-de/resource/blob/2819006/82410b6337d5cdcb93fcd7a20f4c106c/4066447790696-denkmit-wc-reiniger-nat-750ml-data.pdf) confirms the Nature variant for 4066447790696.

Run check.py from this directory with services/ingest on PYTHONPATH and the configured ingest environment to repeat the checksum and catalog checks. The script performs no database writes.
