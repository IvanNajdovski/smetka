# Barcode check, 24 December 2026

`checked.csv` holds the 222 codes from the brand barcode search, each with the
result of opening its source page. A confidence of 0.95 means the code is confirmed and the
brand, variant and size match ours: 106 codes from paket.mk, plus 11
from Via Farm whose code a second source confirms (their Via Farm pages could
not be opened). The other 105 are leads and are not assigned; `note` says why.

`services/api/drizzle/0122_paket_barcodes_checked.sql` loads them and assigns
the 106, and `0123_viafarm_barcodes_checked.sql` the 11, through Actions ->
migrate. To do the same with a later file, from
`services/ingest` where the database is (each is a dry run without `--apply`):

    uv run python barcode_sightings.py load FILE --apply
    uv run python barcode_sightings.py promote --file FILE --apply
