"""Write an images ops file from (gold8, frame) picks on the sheets.
Usage: python3 review/brand/helpers/pick_images.py <dir> <Brand EN> <ops.json> g8:frame [g8:frame ...]"""
import json, os, sys
d, brand, out, *picks = sys.argv[1:]
imgs = []
for p in picks:
    g, n = p.split(':')
    x = [x for x in json.load(open(os.path.join(d, f'{g}.json'))) if x['n'] == int(n)][0]
    imgs.append([g, x['url'], x.get('page') or x.get('source') or x['url'], 'search'])
json.dump({'brand': brand, 'images': imgs}, open(out, 'w'), ensure_ascii=False, indent=1)
print(len(imgs), 'images ->', out)
