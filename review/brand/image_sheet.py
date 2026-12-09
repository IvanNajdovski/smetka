"""Contact sheet of image-search candidates, for picking product photos by eye.

    PYTHONPATH=. uv run python ../../review/brand/image_sheet.py queries.tsv out_dir
queries.tsv: <key>\t<english query>. Writes out_dir/<key>.png (numbered
thumbnails) and out_dir/<key>.json (the candidate URLs, same numbers).
"""
import io, json, sys, time
from pathlib import Path
import httpx
from PIL import Image, ImageDraw
from match_image_search import ddg_image_search

out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True, timeout=20) as c:
    for line in open(sys.argv[1]):
        if not line.strip():
            continue
        key, q = line.rstrip("\n").split("\t")
        try:
            res = ddg_image_search(c, q, 8)
        except Exception as e:  # noqa: BLE001
            print(key, "search failed", e); time.sleep(5); continue
        sheet = Image.new("RGB", (8 * 210, 250), "white"); d = ImageDraw.Draw(sheet); keep = []
        for i, r in enumerate(res[:8]):
            url = r["image_url"]
            try:
                im = Image.open(io.BytesIO(c.get(url).content)).convert("RGB")
            except Exception:  # noqa: BLE001
                continue
            w, h = im.size; im.thumbnail((200, 220)); sheet.paste(im, (i * 210, 25))
            d.text((i * 210 + 4, 4), f"{i} {w}x{h}", fill="red"); keep.append({"n": i, "url": url, "title": r.get("title"), "size": [w, h]})
        sheet.save(out / f"{key}.png"); json.dump(keep, open(out / f"{key}.json", "w"), indent=1)
        print(key, len(keep)); time.sleep(3)
