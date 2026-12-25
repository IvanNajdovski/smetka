# Macedonian fiscal receipt format

Verified against Vero receipts. Referenced by `services/api`'s receipt
parser (`src/modules/receipts/receipt-parser.helpers.ts`) and `apps/mobile`'s
capture flow — see `docs/SCAFFOLD.md` §6 for the source of this note and the
build order.

## Layout

Header: shop name, address, tax number, store label.

Item block, two lines per item:

```
J6301170                 1 x 79,00
SAPUN ZA PRAVEWE BAL        79,00 A
```

- Line 1: `chainSku` (letter + 7 digits), qty, ` x `, unit price
- Line 2: product name (truncated, mixed Cyrillic/Latin transliteration),
  line total, VAT class letter

VAT classes (`VatClassEnum` in `@smetka/shared-types`): `A`=18%, `Б`=5%,
`В`=10%, `Г`=0%.

Footer: `ВКУПЕН ПРОМЕТ` (total), VAT breakdown,
`ДАТУМ dd-mm-yyyy hh:mm:ss`, device serial `ACnnnnnnnnn` (printed twice;
some registers print two different numbers, the first is the device's).

## Fiscal code payload (Data Matrix, sometimes QR)

The square code at the bottom is a **Data Matrix** on most receipts (KAM,
Spar, Vero seen) and a QR on some printers; readers must accept both.

`AC{serial}AC{serial2}AC{n}` (all digits, {n} 8 of them) + trailing binary
bytes. serial2 usually equals serial but not always (Spar M.75 prints
AC455111296 and AC455805664); the first is kept. **{n} is not the receipt number**: it is the same on every receipt
from one register. The receipt number is the counter printed beside ДАТУМ
(`0066030`), the binary part's first 4 bytes little-endian (KAM `53 a0 02 00`
= 0172115); its first byte may be an ASCII digit, so {n} is cut at 8 digits.
`parseQrPayload` stores it zero-padded to 7 digits as printed. Receipts
stored before 2026-12-03 carry {n} instead. **Read as
bytes, not a decoded string.** Gives store identity (via `fiscalDevices`) and
deduplication (`receipts` is unique on `(deviceSerial, receiptNumber)`) — no
line items, no total. Those come from OCR over the printed body.

In practice the mobile app can't get the bytes: expo-camera hands over a
decoded string only. `apps/mobile` re-encodes it so the ASCII prefix is
exact, but the trailing bytes are mostly lost, and the server reads the
printed receipt number instead — see `apps/mobile/CLAUDE.md`,
"QR: no raw bytes available".

## Validation gate

`sum(receiptLine.lineTotal) == ВКУПЕН ПРОМЕТ` (the parsed total). On
mismatch, set `receipts.parseStatus = 'total_mismatch'` and ask the user to
retake — never silently store a bad parse.

## Why this matters for matching

`chainSku` makes within-chain matching a dictionary lookup against
`product_aliases`, not fuzzy matching — personal purchase history and
personal inflation (SCAFFOLD.md build order §2–3) need no string matching at
all. Fuzzy matching (`rapidfuzz`, `services/ingest`) is only needed for
*cross-chain* comparison (build order §4–5), where each chain's own naming
differs.
