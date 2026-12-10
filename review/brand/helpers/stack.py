"""Stack image_sheet.py's per-gold PNGs into allN.png pages (N golds a page).
Usage (repo root): services/ingest/.venv/bin/python review/brand/helpers/stack.py <dir> [per_page=6]"""
import os, sys
from PIL import Image
d = sys.argv[1]; per = int(sys.argv[2]) if len(sys.argv) > 2 else 6
fs = [l.split('\t')[0] + '.png' for l in open(os.path.join(d, 'q.tsv')) if l.strip()]
fs = [f for f in fs if os.path.exists(os.path.join(d, f))]
for k in range(0, len(fs), per):
    ims = [Image.open(os.path.join(d, f)) for f in fs[k:k + per]]
    o = Image.new('RGB', (max(x.width for x in ims), sum(x.height for x in ims)), 'white'); y = 0
    for x in ims: o.paste(x, (0, y)); y += x.height
    o.save(os.path.join(d, f'all{k // per}.png'))
    print(f'all{k // per}.png:', ' '.join(f[:-4] for f in fs[k:k + per]))
