#!/usr/bin/env python3
"""Logo candidates on a company's own homepage, for the maker review.

    PYTHONPATH=. uv run python makers_review_logos.py URL [--save DIR]

Lists <img>/<svg>-ish candidates whose tag mentions "logo", the header's
first image, apple-touch-icon and og:image, as absolute URLs. With --save,
downloads each (as image_store would store it) to DIR so it can be looked at
before it is written: never store a logo you haven't seen.
"""
import re
import sys
from pathlib import Path
from urllib.parse import urljoin

import httpx

from download_remote_logos import to_file


def candidates(url: str) -> list[str]:
    with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True, timeout=20, verify=False) as c:
        r = c.get(url)
    html, base = r.text, str(r.url)
    found: list[str] = []
    for tag in re.findall(r"<img\b[^>]*>", html, re.I):
        if re.search(r"logo", tag, re.I):
            m = re.search(r"""\b(?:data-src|src)\s*=\s*["']([^"']+)""", tag, re.I)
            if m and not m.group(1).startswith("data:"):
                found.append(m.group(1))
    for pat in (r"""<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*href=["']([^"']+)""",
                r"""<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)""",
                r"""(?:href|src)=["']([^"']*logo[^"']*\.(?:svg|png|webp|jpe?g))"""):
        found += re.findall(pat, html, re.I)
    out: list[str] = []
    for u in found:
        u = urljoin(base, u.strip())
        if u not in out:
            out.append(u)
    return out


def main() -> None:
    url = sys.argv[1]
    save = Path(sys.argv[sys.argv.index("--save") + 1]) if "--save" in sys.argv else None
    for i, u in enumerate(candidates(url)[:8]):
        line = u
        if save:
            save.mkdir(parents=True, exist_ok=True)
            try:
                r = httpx.get(u, headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True, timeout=20, verify=False)
                body, ext = to_file(r.content)
                p = save / f"{i}.{ext}"
                p.write_bytes(body)
                line += f"  -> {p}"
            except Exception as e:  # noqa: BLE001
                line += f"  (not an image: {type(e).__name__})"
        print(line)


if __name__ == "__main__":
    main()
