"""The adapter contract every chain module implements.

An adapter's `discover(client)` returns [(label, url), ...] for archiver.py to
fetch and store content-addressed — it does no fetching or parsing itself.
Keep adapters dumb: no business logic, no writes, no retries. That all lives
in archiver.py (fetch/store) and, later, parse.py (blob -> price_observation).
"""

from typing import Protocol

import httpx


class ChainAdapter(Protocol):
    def discover(self, client: httpx.Client) -> list[tuple[str, str]]: ...
