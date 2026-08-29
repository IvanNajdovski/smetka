"""The adapter contract every chain module implements.

An adapter's `discover(client)` returns a list of targets for archiver.py to
fetch and store content-addressed — it does no fetching or parsing itself.
Keep adapters dumb: no business logic, no writes, no retries. That all lives
in archiver.py (fetch/store) and parse.py (blob -> price_observation).

A target is `(label, url)` for a plain GET (Vero, KAM, Ramstore — the
common case), or `(label, url, post_data)` when the source needs a POST body
to return anything (Kipper's price data is a WordPress admin-ajax.php
DataTables endpoint that only reads `$_POST`, confirmed live: the identical
request as a GET returns zero rows). archiver.py's fetch() branches on
whether a target has a third element — don't add a fetch/save/parse method
to an adapter instead, that logic belongs one level up.
"""

from typing import Protocol, Union

import httpx

Target = Union[tuple[str, str], tuple[str, str, dict]]


class ChainAdapter(Protocol):
    def discover(self, client: httpx.Client) -> list[Target]: ...
