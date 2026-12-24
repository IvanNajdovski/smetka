-- How well receipts are read and matched, per chain, from the saved scans
-- since migration 0122. Read-only. Example on the NAS:
--   docker exec -i smetka-postgres psql -U smetka -d smetka < receipt-matching-report.sql
-- A match nobody changed counts as right, so check a sample by hand too.
-- Scans thrown away or retaken aren't in here: only what was saved.

\echo Totals read, per chain
select coalesce(c.name, '(chain not recognised)') as chain, count(*) as receipts,
       count(*) filter (where r.parse_status <> 'manual') as total_read,
       count(*) filter (where r.parse_status = 'ok') as adds_up,
       round(100.0 * count(*) filter (where r.parse_status = 'ok') / count(*)) as adds_up_pct
from receipts r left join chains c on c.id = r.chain_id
where r.saved and exists (select 1 from receipt_lines l where l.receipt_id = r.id and l.matched_by is not null)
group by 1 order by receipts desc;

\echo Products matched, per chain
select c.name as chain, count(*) as lines,
       count(*) filter (where l.matched_by not in ('none', 'not_in_catalog') and not l.hand_picked) as automatic,
       count(*) filter (where l.matched_by not in ('none', 'not_in_catalog') and l.hand_picked) as corrected,
       count(*) filter (where l.matched_by in ('none', 'not_in_catalog') and l.hand_picked) as by_hand,
       count(*) filter (where l.gold_product_id is null) as unmatched,
       round(100.0 * count(*) filter (where l.matched_by not in ('none', 'not_in_catalog') and not l.hand_picked) / count(*)) as automatic_pct
from receipt_lines l join receipts r on r.id = l.receipt_id join chains c on c.id = r.chain_id
where r.saved and l.matched_by is not null
group by 1 order by lines desc;

\echo Matching steps, and how often each was corrected
select l.matched_by as step, count(*) as lines, count(*) filter (where l.hand_picked) as changed_by_hand
from receipt_lines l join receipts r on r.id = l.receipt_id
where r.saved and l.matched_by is not null
group by 1 order by lines desc;

\echo Names that fail most
select c.name as chain, l.raw_string, l.matched_by as step, count(*) as times, count(*) filter (where l.hand_picked) as fixed_by_hand
from receipt_lines l join receipts r on r.id = l.receipt_id join chains c on c.id = r.chain_id
where r.saved and (l.matched_by in ('none', 'not_in_catalog') or (l.hand_picked and l.matched_by is not null))
group by 1, 2, 3 order by times desc, 1, 2 limit 50;
