# Gold barcode coverage on 21 December 2026

The local Smetka database gained 480 barcodes for 480 previously uncovered
products. The denominator includes pending products. Count distinct product
IDs in `gold_product_barcodes` because a product can have several codes.

| Local snapshot | Distinct barcodes | Products covered | Total products | Coverage |
| --- | ---: | ---: | ---: | ---: |
| Before | 12,806 | 12,741 | 94,891 | 13.43% |
| After Montenegro Foods | 12,887 | 12,822 | 94,891 | 13.51% |
| After Viola | 12,890 | 12,825 | 94,891 | 13.52% |
| After retailer and priority reviews | 13,286 | 13,221 | 94,891 | 13.93% |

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

## Initial retailer evidence and follow-up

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

## Subsequent reviews

[Added barcodes](added.csv) records the 480 local additions with product ID,
name, source evidence and confidence. Paket supplied 368, Montenegro Foods
109 and Viola 3. Read barcodes as text to preserve leading zeros. This file
documents the local changes. Git does not apply them to another database.
Recheck product identity and code ownership before using these records elsewhere.

For released products with positive prices at five or more enabled chains
during December 12–18, the [last review](priority90-review-results.csv)
added 191 codes and held two cases. Coverage rose from 4,482 to 4,673 of
6,471 products (72.21%). The [remaining queue](priority90-remaining.csv)
has 1,798 products. Reaching 90% requires 1,151 more at this denominator.

The following files preserve earlier decisions and leads. Samples overlap
and their statuses predate the final review. Use the additions file to
identify completed matches.

- Compare the [100-product pilot](search100-results.csv) with the
  [5,000-product search](search5000-all-results.csv), [ownership conflicts](phase2-conflicts.csv)
  and [duplicate decisions](search5000-duplicate-decisions.csv).
- Review [shop coverage](shop-audit.csv), [retailer leads](retailer-review.csv),
  [Barcode List results](bl100-results.csv), the [GS1 pilot](gs1-review.md)
  and [GS1 candidates](gs1-candidates.csv).
- Across [20 regional snapshots](experiments-regional.csv), the
  [benchmark](experiments-benchmark.csv) found 198 agreements and 86
  disagreements among 284 single-code matches by name and size. Confirm
  Macedonian packaging before accepting Serbian or Croatian codes.
- [Image reads](experiments-image-reads.csv) yielded codes for 199 of 4,500
  uncovered products. Only four of 500 controls decoded and two agreed
  with existing assignments. Treat decoded codes as leads.
