# Gold barcode coverage on 21 December 2026

The local Smetka database gained 84 barcodes for 84 previously uncovered
products. The denominator includes pending products. Count distinct product
IDs in `gold_product_barcodes` because a product can have several codes.

| Local snapshot | Distinct barcodes | Products covered | Total products | Coverage |
| --- | ---: | ---: | ---: | ---: |
| Before | 12,806 | 12,741 | 94,891 | 13.43% |
| After Montenegro Foods | 12,887 | 12,822 | 94,891 | 13.51% |
| After Viola | 12,890 | 12,825 | 94,891 | 13.52% |

## What runs automatically

A full gold sync or a Montenegro Foods sync runs the
[promotion query](../../services/ingest/promote_chain_barcodes.sql) after matching.
Dry runs, name filters, row limits and syncs for other chains skip it.
The query requires a unique raw listing, a matching checked silver row,
a released gold product, link confidence of at least 0.90, matching name,
brand, category, size and package details, and a valid checksum.
A missing gold variant is allowed when the full name matches.
Conflicting variants, reused codes and already covered products are excluded.
The local preview matched all 81 inserts. A repeat selection returned zero.

To preview against another database, run from the repository root in a test
session with psql. The transaction rolls back the returned inserts.

```sql
BEGIN;
\i services/ingest/promote_chain_barcodes.sql
ROLLBACK;
```

The three manual Viola additions came from codes embedded in listing names.
Babyono confirmed [5901435414286](https://babyono.com/en/silicone-flexible-spoon/3-47-677),
[5901435415795](https://babyono.com/en/silicone-flexible-spoon/3-47-678)
and [5901435417034](https://babyono.com/elastyczna-silikonowa-lyzeczka-bezowa/3-47-713).
These local inserts are outside the automatic sync.

## Retailer evidence and follow-up

The [18 archived feeds](feeds.csv) cover snapshots from December 1–19.
The scan checked digit runs of length 8, 12, 13 or 14 in archived files,
skipping PDF, PNG and JPEG bodies. Counts include incidental matches such
as URL fragments and internal SKUs. A checksum alone cannot identify an item.

The initial 3,353 silver candidates included DM matches inferred from
Croatian and Serbian catalogs. Keep regional matches out of automatic
promotion until independently confirmed for the Macedonian package.
Both regional observation tables were empty in this local snapshot.

1. Resolve the [eight outstanding cases](review.csv). Two Medicube codes
   already have owners. Compare both records and the conflicting cream
   code before considering a merge. Four other Coslovemetics matches need
   independent confirmation. Preserve the chain's archive-only status.
   One Viola product is pending and another needs a pack-count check.
2. Check local online stores, manufacturer catalogs and GS1 Macedonia for
   explicit GTINs, starting with Vero, Spar and Ramstore. Record the source,
   variant and pack size. Image filenames can repeat across sizes.
3. Benchmark regional matching against locally confirmed codes before
   expanding automation. Track wrong assignments and coverage separately.
