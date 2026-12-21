# Shopping in Smetka

How a shopping trip should feel on mobile and web, and what to change from
today's flow to get there. The rule for every change: **fewer decisions**.
Each choice is made once, has a good default, or isn't on the way to the
store at all.

The main path from a list:

**Shop → the answer → Go → tick items → Done**

With two or more lists there is one extra screen (pick the lists). Everything
else (distance, pin, chains, other plans, list management) stays reachable
but off the path.

## What exists today

Built, on web and mobile; this plan reorganises it rather than replacing it.

- **Lists**: "Add to list" on every product; signed out, one list in the
  browser; signed in, named lists with rename, delete and sharing.
- **Combine** (`list-book/combine`, `prepareTrip` in `@smetka/api-client`):
  builds a trip list from several lists, summing equal products, with
  quantities editable (or the highest taken). Source lists stay unchanged;
  finishing a trip ticks the bought lines on them and archives the trip.
  Also merge, copy and move modes.
- **Where to buy** (the list's second tab, `/shop/plan`): 1-, 2- and 3-store
  plans as store tabs, ranked by how many products they cover, then price,
  then fewer stores, then distance. Each store's own prices (price spans),
  exact pins only for distance, a location bar (town, current location, pin)
  with distance choices, a trip bar, a route map, a Closest toggle and a card
  for what no store in the plan has.
- **In store**: lines ticked off by department (ticked lines sink and grey
  out); ticking never re-plans the trip; a reload stays on Where to buy.

## Changes

### 1. "Shop" is the first tap

- Every list has one **Shop this list** button that opens the answer
  directly. No preparation step for one list.
- **Shop several lists** opens the list picker: tick the lists, see the
  combined lines with summed quantities, edit a quantity on its line, go.
  Removing a list removes only its lines; products added by hand stay.
- Merge, copy and move leave the shopping path and live in list management.
  The "sum or highest quantity" choice goes: quantities are summed and edited
  on the line.
- An unfinished trip shows as **Continue shopping · 7 of 17** on the home
  screen and the lists page.

### 2. One answer

- Use a compact header such as **Where to buy · 17 products from 2 lists**.
  A back action returns to the basket with selections and edits intact.
- Recommend the plan that covers the most products. When a single store
  matches that coverage, start with the cheapest such store. Compare
  savings only for the same products and quantities. A split qualifies
  for automatic recommendation if it saves at least 10% and 100 den
  and the extra travel is modest.
- Proposed starting rule for equal baskets: keep the single store selected
  if the split adds more than 2 km or the distance cannot be compared.
  Validate this threshold with trip data. Compare both trips from the same
  starting point using the same distance method. Label estimates and show
  **Distance unknown** when reliable coordinates are missing.
- Show a worthwhile alternative in one tappable line, such as **Add Vero
  · save 200 den · 7.5 km farther**. If the split is selected, offer the
  single store with its price and distance instead.
- The other plans move behind **Other options**; the 1/2/3-store tabs go.
- The map sits inside the answer, collapsed (**Show route**), not as a step.
- Plain words for prices:
  - **No price at Ramstore** for a product a store's list doesn't carry.
    Never "unavailable" or "out of stock": we can't know that (Vero's "Не" is
    wrong, KAM drops products it's out of without a flag).
  - A plan that doesn't cover everything says so beside its total:
    **1,240 den · covers 15 of 17**. Never rank a partial basket as the
    cheapest complete option, never count an unpriced item as free.
  - Savings in denars, not percentages.

### 3. Ask once, remember

- Ask only for location when none is saved. Offer current location or a
  town without GPS. Include all markets by default and skip the market
  picker. Remember location and later market edits in the account when
  signed in, locally on the device otherwise.
- After that the location bar is one line, **Karpoš · 3 km · 6 markets**,
  and opens only when tapped: current location, saved places, pin, distance,
  markets, all in one sheet (a bottom sheet on mobile, a side panel on
  desktop). **Apply** saves and refreshes; closing it discards the edits.
- Keep **Budget** in the same preferences sheet. Leave it unset by default.
  When set, show **Estimated 1,240 / 2,000 den** on the plan and **In basket
  740 / 2,000 den** while shopping. Flag missing prices and allow shoppers
  to exceed the budget without a prompt. Clearing it hides the indicator.
- When nothing matches, say so and offer the two fixes in place: **Show
  stores up to 10 km** and **Include all markets**. The basket stays.

### 4. In the store: one screen per stop, ticks only

- Go opens the first stop: its lines grouped by department, large tick
  targets and each line's price. Show **KAM · Market 1 of 2** above
  **8 of 17 collected** for the whole trip. Omit the stop count for a
  single market. Show the running estimate, including the budget if set.
- More than one stop: a **Next: Vero** button (or swipe). Unticked lines come
  along to the next stop when that store has them, with no "carry forward?"
  dialog; lines no stop has stay in a short **Not found** group at the end.
- Item actions stay on a long press or a line menu: quantity, swap for
  another size or brand, remove. Adding a product (search or barcode) works
  in the store too.
- Ticking never re-plans. Changing the basket or the location re-plans only
  what isn't ticked, and shows any changed stop before switching.

### 5. Done without a dialog

- Offer **Finish shopping** at any stop, even with unticked items. Keep it
  secondary while another stop remains and primary at the last stop.
  Show how many items will stay on the lists beside the action.
- Finish immediately without a confirmation dialog. Count only ticked lines
  as bought, leave unticked items on their source lists and remove the trip
  from Continue shopping. Show **Done · estimated 1,240 den** for collected
  items and offer **Scan receipt** with the receipt total shown separately.
- Leaving without finishing keeps the trip available for 24 hours of
  inactivity. Then apply the same completion rules. Manual completion and
  timeout must never create duplicate history entries.
- Trip history (signed in): date, stores, estimate and, when scanned, the
  receipt total.

## Not in the main path

The step indicator (Prepare → Compare → Shop), a separate map step
and a per-market "finish this market" dialog are left out: each adds a
decision or a screen most trips don't need. Revisit them only if usage shows
a need (for example, many trips with three stops).

## Order of work

1. Shop button, one answer, Continue shopping (sections 1-2): mostly
   reorganising what exists.
2. Ask once (section 3) with optional budget, market selection and the empty-result
   fixes.
3. Done and trip history (section 5); the receipt link once receipt scanning
   reads every chain (Spar and Tinex codes still fail).
4. Per-stop screens (section 4), after checking how many trips use 2+ stores.

## Acceptance checks

1. With a saved location, reach the first stop in **2 taps** (Shop, Go).
   With no saved location and GPS permission already granted, allow one
   extra tap for current location. All markets start included. No market
   picker interrupts either path.
2. Shop two lists that both hold the same milk, scan an extra carton, then
   remove one list: the quantity drops by that list's amount, the scanned
   carton stays, both saved lists are unchanged.
3. A complete basket at 1,400 den beside a partial one at 1,100 den: the
   answer is the complete one, the partial shows **covers 15 of 17**, and no
   savings line claims 300 den.
4. Deny location: the town picker works and the trip completes without GPS.
   Open the location sheet, change the distance and close it: nothing
   changes; change it and Apply: the answer refreshes.
5. Exclude Ramstore: no plan uses it, and the next visit remembers.
6. Tick 5 of 17 lines, close the app, reopen: **Continue shopping · 5 of
   17**, the same stops, the ticks kept.
7. Two-stop trip: an unticked line the first store lacks appears at the
   second without a prompt; finishing ticks the bought lines on the source
   lists and adds one trip to history.
8. Compare a single store at 1,850 den and 0.5 km with an identical split
   basket at 1,650 den and 8 km. Keep the single store selected and show
   the 200 den saving and 7.5 km extra distance. At 1.5 km total for the
   split, recommend it. With unknown distance, keep the single store.
9. Start with 17 products from two lists. Verify the plan header, then tick
   eight items at the first of two stops. The header shows the current
   stop and 8 of 17 collected. Moving to the next stop keeps that count.
10. Finish with 8 of 17 collected. The nine unchecked items remain on their
    lists. Continue shopping disappears immediately and exactly one history
    entry exists after 24 hours for a signed-in shopper.
11. Set a 2,000 den budget, verify the plan estimate and running basket
    amount, then clear it. The indicator disappears from both screens.
