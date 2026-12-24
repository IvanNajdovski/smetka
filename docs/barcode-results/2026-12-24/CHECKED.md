# Barcode check, 24 December 2026

`checked.csv` holds the 222 codes from the brand barcode search, each with the
result of opening its source page. A confidence of 0.95 means the page prints the code and the
brand, variant and size match ours: 106 codes, all from paket.mk. The other
116 are leads and are not assigned; `note` says why.

Run where the database is, from `services/ingest`:

    F=../../docs/barcode-results/2026-12-24/checked.csv
    uv run python barcode_sightings.py load $F            # dry run, then --apply
    uv run python barcode_sightings.py promote --file $F  # dry run, then --apply

Then `pnpm db:snapshot -- "Paket barcodes checked 2026-12-24"` from the root.
