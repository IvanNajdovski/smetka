"""parsers/dm_mk.choose_price: OCR's price against the page text's own price
for the SKU and the product's previous price. Real cases from 2026-12-03..08."""

import pytest

from parsers.dm_mk import choose_price

PRINTED = {95.0, 125.0, 215.0, 355.0, 479.0, 79.0, 915.0, 419.0, 225.0}


@pytest.mark.parametrize("ocr, text, previous, expected", [
    # both reads agree
    (479.0, (479.0, 31.93), None, (479.0, "agree")),
    # Ariel Color 2.6 kg: OCR "9", printed nowhere as a selling price
    (9.0, (915.0, 35.19), None, (915.0, "text")),
    (9.0, (915.0, 35.19), 915.0, (915.0, "previous")),
    # Finish rinse aid 400 ml: OCR dropped a digit
    (25.0, (215.0, None), None, (215.0, "text")),
    # Mr. Muscolo drain gel 1000 ml: the text's cells were out of row order,
    # OCR was right, and the previous price says so
    (355.0, (79.0, None), 355.0, (355.0, "previous")),
    # Vileda Mocho refill, same with no history: either could be wrong
    (419.0, (225.0, None), None, (None, "disagree")),
    # no text price for the SKU: OCR's, if printed and plausible
    (125.0, None, None, (125.0, "ocr")),
    (125.0, None, 105.0, (125.0, "ocr")),
    (9.0, None, None, (None, "unprinted")),
    (95.0, None, 915.0, (None, "implausible")),
])
def test_choose_price(ocr, text, previous, expected):
    assert choose_price(ocr, text, PRINTED, previous) == expected
