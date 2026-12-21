"""Apply review/photos decisions (branch review-photos): python apply_photo_review.py FILE... [--apply]

- wrong: the photo leaves the product (remove_gold_image), only while it is still
  on that product. With belongs_to, it is queued in To review > Images for that
  listing's product, if the listing is in another product by now.
- unsure lines and note lines are listed for the owner.
- every kept photo gets its `shows` label (gold_product_images.shows) and, for
  another size of the same pack (kept, user rule), size_differs = true, so an
  exact-size photo can replace it (migration 0111). An ok verdict marks the
  label reviewed (shows_reviewed, migration 0112: the site's alt text). Labels are also appended
  to data/logs/photo_labels.jsonl.
Dry run unless --apply."""
import json, sys, uuid
from pathlib import Path
import httpx
import db, image_store
from gold_images import remove_gold_image

APPLY = '--apply' in sys.argv
files = [Path(a) for a in sys.argv[1:] if not a.startswith('--')]
ROOT = Path(__file__).resolve().parents[2]
SUG = ROOT / 'data/uploads/suggestions'
c = db.connect()
c.execute("select set_config('smetka.actor_id','00000000-0000-0000-0000-00000000c1a0',false)")
labels, owner, removed, queued, gone = [], [], 0, 0, 0
for f in files:
    for line in open(f):
        if not line.strip():
            continue
        d = json.loads(line)
        name = c.execute("select canonical_name from gold_products where id=%s", (d['gold_id'],)).fetchone()
        name = name[0] if name else '(gone)'
        if d['type'] == 'note':
            owner.append(f"NOTE  {name}: {d['why']}"); continue
        labels.append({'image_id': d['image_id'], 'gold_id': d['gold_id'], 'shows': d.get('shows'), 'verdict': d['verdict'], 'size_differs': bool(d.get('size_differs')), 'file': f.name})
        if d['verdict'] == 'unsure':
            owner.append(f"UNSURE {name}: {d.get('shows')} | {d.get('why')}"); continue
        if d['verdict'] != 'wrong':
            continue
        row = c.execute("select url, source_url from gold_product_images where id=%s and gold_product_id=%s", (d['image_id'], d['gold_id'])).fetchone()
        if not row:
            gone += 1; print('already gone:', name); continue
        url, src = row
        left = c.execute("select count(*) - 1 from gold_product_images where gold_product_id=%s", (d['gold_id'],)).fetchone()[0]
        msg = f"remove from {name} [{left} left]: {d.get('shows')} | {d.get('why')}"
        target = None
        if d.get('belongs_to'):
            t = c.execute("select gold_product_id::text from silver_products_gold_product where silver_product_id=%s", (d['belongs_to'],)).fetchone()
            if t and t[0] != d['gold_id'] and not c.execute("select 1 from gold_product_images where gold_product_id=%s and url=%s", (t[0], url)).fetchone():
                target = t[0]; msg += f" -> queue for {c.execute('select canonical_name from gold_products where id=%s', (target,)).fetchone()[0]}"
        print(msg)
        if APPLY:
            body = httpx.get(url, timeout=30).content if target else None
            remove_gold_image(c, d['gold_id'], url)
            if target:
                fn = f'{uuid.uuid4()}.webp'
                (SUG / fn).write_bytes(body); image_store.stage_review(fn, body)
                c.execute("""insert into gold_image_suggestions (gold_product_id, file_name, source_url, note, status, found_for_silver_product_id)
                             values (%s, %s, %s, %s, 'pending', %s)""", (target, fn, src or url, f'photo review: was on "{name}"', d['belongs_to']))
                queued += 1
            c.commit()
        removed += 1
flagged = [x for x in labels if x['size_differs'] and x['verdict'] == 'ok']
print(len(flagged), 'photos flagged: another size of the same pack')
if APPLY:
    for x in labels:
        if x['verdict'] != 'wrong':
            # an ok verdict confirms the label (the site's alt text, migration 0112);
            # an unsure one keeps it unreviewed for the next export
            c.execute("""update gold_product_images set shows = coalesce(left(%s, 300), shows),
                                size_differs = size_differs or %s, shows_reviewed = shows_reviewed or %s where id=%s""",
                      (x['shows'], x['size_differs'] and x['verdict'] == 'ok', x['verdict'] == 'ok' and bool(x['shows']), x['image_id']))
    c.commit()
if APPLY:
    with open(ROOT / 'data/logs/photo_labels.jsonl', 'a') as out:
        for x in labels: out.write(json.dumps(x, ensure_ascii=False) + '\n')
print(f"\n{removed} wrong removed, {queued} queued, {gone} already gone, {len(labels)} labels", 'APPLIED' if APPLY else '(dry run)')
print('\nFor the owner:'); print('\n'.join(owner))
