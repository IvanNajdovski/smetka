"""Check a photo-review decisions file against its batch: python3 check_decisions.py decisions/batch-NN.jsonl"""
import json, sys, re
from pathlib import Path
f = Path(sys.argv[1]); m = re.search(r'batch-(\d+)\.jsonl$', f.name)
if not m: sys.exit('name the file decisions/batch-NN.jsonl')
cases = {}
for line in open(f.parent.parent / 'cases' / f.name):
    x = json.loads(line); cases[x['gold_id']] = x
photos = {p['image_id']: g for g, x in cases.items() for p in x['photos']}
seen, errs = set(), []
for n, line in enumerate(open(f), 1):
    if not line.strip(): continue
    try: d = json.loads(line)
    except Exception as e: errs.append(f'line {n}: not JSON ({e})'); continue
    t = d.get('type')
    if d.get('gold_id') not in cases: errs.append(f'line {n}: gold_id not in this batch'); continue
    if t == 'note':
        if not str(d.get('why', '')).strip(): errs.append(f'line {n}: note needs why')
        continue
    if t != 'photo': errs.append(f'line {n}: type must be photo or note'); continue
    iid = d.get('image_id')
    if photos.get(iid) != d['gold_id']: errs.append(f'line {n}: image_id not a photo of that gold product'); continue
    if iid in seen: errs.append(f'line {n}: image {iid} answered twice')
    seen.add(iid)
    v = d.get('verdict')
    if v not in ('ok', 'wrong', 'unsure'): errs.append(f'line {n}: verdict must be ok, wrong or unsure')
    if not str(d.get('shows', '')).strip(): errs.append(f'line {n}: shows is required')
    if v in ('wrong', 'unsure') and not str(d.get('why', '')).strip(): errs.append(f'line {n}: {v} needs why')
    b = d.get('belongs_to')
    if b and b not in {l['silver_id'] for l in cases[d['gold_id']]['listings']}: errs.append(f'line {n}: belongs_to is not a listing of that product')
missing = set(photos) - seen
if missing: errs.append(f'{len(missing)} photos have no line, e.g. {sorted(missing)[:3]}')
print('\n'.join(errs) if errs else f'OK: {len(seen)} photos')
sys.exit(1 if errs else 0)
