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
  browser; signed in, named lists with rename, delete and sharing. A list is
  only a collection of products: nothing is ticked on it, and shopping never
  changes it. Ticks belong to a trip.
- **Combine** (`list-book/combine`, `prepareTrip` in `@smetka/api-client`):
  builds a trip list from several lists, summing equal products, with
  quantities editable (or the highest taken). Source lists stay unchanged;
  finishing a trip archives it and leaves them as they are.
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
  screen and the lists page. Its ✕ ends the trip, once confirmed.

### 2. One answer

- Use a compact header such as **Where to buy · 17 products from 2 lists**.
  A back action returns to the basket with selections and edits intact.
- By default, start from the single store that covers the most products, the cheapest
  among those that tie. A split replaces it as the recommendation only
  when it is worth the extra stop:
  - **Same products**: it saves at least 10% and 100 den for the same
    products and quantities.
  - **More products**: it finds products the single store lacks.
  - Either way, the extra travel is modest.
- The travel rule is the same for both kinds of split, so one rare product
  never forces a far second stop on its own. Proposed starting rule: keep
  the single store selected if the split adds more than 2 km or the
  distance cannot be compared. Validate the threshold with trip data.
- Compare the full trip from the same starting point through every stop,
  ending at the last store. `POST /shop/plan` works the distances out
  itself and returns them with the plans, so the answer arrives once and
  never flips when a route comes in late: it asks our OSRM (the same
  service as `POST /shop/route`, `OSRM_URL`) for the single-store trip and
  each candidate split, with a short timeout. Subtract the single-store
  trip distance from the split trip distance before rounding for display.
- Visiting order: OSRM fixes the starting point first and then picks the
  quickest order of the stops. The straight-line estimate does the same:
  it tries every order (at most 3 stops, so at most 6) and keeps the
  shortest, so the two methods differ only in road against straight line.
- If either route fails, estimate both trips that way, by straight-line
  legs including travel between stores. Label the difference **about 2 km
  farther (straight-line estimate)**. Never mix distance methods. With no
  starting point or a missing stop pin, show **Distance unknown** and leave
  the split available for manual selection. A town alone does not supply a
  starting point.
- Show the alternative in one tappable line:
  - same products: **Add Vero · save 200 den · about 7.5 km farther**;
  - more products: the single store shows **covers 16 of 17**, and the line
    names what the split adds: **Add Vero for the formula · about 7.5 km
    farther**.
  If the split is selected, offer the single store with its price,
  coverage and distance instead.
- Every other plan shows beside the answer; **Hide options** leaves the
  answer alone and is remembered on the device (the owner's call on
  2026-12-22: nothing hidden for the user to find). The 1/2/3-store tabs go.
- The map sits open inside the answer, not as a step; **Hide route** folds
  it and is remembered too.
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
  pin on the map without GPS (the website has no town picker: the owner
  dropped it on 2026-12-22). Include all markets by default and skip the market
  picker. Remember location and later market edits in the account when
  signed in, locally on the device otherwise.
- After that the location bar is one line, **Karpoš · 3 km · 6 markets**,
  and opens only when tapped: current location, saved places, pin, distance,
  markets, all in one sheet (a bottom sheet on mobile, a side panel on
  desktop). Each change saves and refreshes at once and **Done** closes it
  (the owner's call on 2026-12-22: edits held back for an Apply button were
  lost when the sheet was closed). Markets are one multi-select field,
  "All markets" until some are picked.
- Put **Shopping preference** inside the sheet. Default to **Balanced**
  (section 2); the other two are **Cheapest basket** and **Closest
  market**. (A fourth, "fewest stops", was dropped: Balanced already
  prefers one store, so the two almost always agreed.) Never require a choice before shopping. Save and remember
  changes like location edits. Changing preference leaves market exclusions,
  the distance filter and the basket intact.
  - **Cheapest basket** picks the lowest total for identical coverage and
    quantities, even for smaller savings. Keep the 2 km split limit.
  - **Closest market** picks the nearest single store among those covering
    the most products. If distances cannot be compared, use the cheapest
    of those stores and explain that distance is unknown.
  - For every preference, show partial coverage, keep alternatives accessible
    and never claim savings across different baskets.
- Keep **Budget** in the same preferences sheet. Leave it unset by default.
  When set, show **Estimated 1,240 / 2,000 den** on the plan and **In basket
  740 / 2,000 den** while shopping. A missing price makes the estimate low,
  so the budget line carries the coverage too: **Estimated 1,240 / 2,000
  den · 15 of 17 priced**, and what's left is **300 den left for 2 products
  without a price**, never "under budget". Allow shoppers to exceed the budget without a
  prompt. Clearing it hides the indicator.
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
  Say beside the action that the lists stay as they are.
- Finish immediately without a confirmation dialog. Count only ticked lines
  as bought, leave the source lists untouched and remove the trip from
  Continue shopping. Show **Done · estimated 1,240 den** for collected
  items and offer **Scan receipt** with the receipt total shown separately.
- A mis-tap must be recoverable without a dialog: show **Trip finished ·
  Undo** for a few seconds. Undo restores the trip exactly as it was (ticks,
  current stop, Continue shopping). Write the finish only when the toast closes, or
  reverse it on Undo; either way history ends with no entry for an undone
  finish.
- **Cancel** sits at the top of every step, in the ⋯ menu with Save as list (the owner's ask on
  2026-12-22). It asks **End this shopping?** in place, as the banner's ✕
  does; then the trip or draft goes and its lists stay as they are. A
  guest keeps their one list and only loses the ticks.
- Leaving without finishing keeps the trip available for 24 hours of
  inactivity. Then apply the same completion rules. Manual completion and
  timeout must never create duplicate history entries (the API's finish
  already refuses a trip that is archived).
- Check for expiry when loading trips, lists or history, including on
  app resume. No scheduled sweep. For signed-in shoppers the server checks
  before returning results. For guests the device checks local storage.
  An absent shopper's trip is finalized on the next load, with the effective
  finish time set to 24 hours after the last activity.
- Only shopper actions such as changing quantities, ticking a line or
  moving stops reset the timer. Reading or refreshing does not. Recheck
  the active state and last activity atomically before closing a trip so
  another device's recent edits or manual finish take precedence.
- Trip history (signed in): date, stores, estimate and, when scanned, the
  receipt total.

## Not in the main path

A per-market "finish this market" dialog is left out: it adds a decision
most trips don't need. Both apps' Shopping (the website's `/shop`, the
app's `/shop` screen) do use a step indicator
(Products → Where to shop → Shopping, the owner's call on 2026-12-22): the
answer sits at the end of the first step, so "Start shopping" still goes
straight to the store screen and the second step (every option, the map) is
only for those who want it. The app has no pin map, so there a town list
shows only when the phone's location can't be had (the owner's call on
2026-12-22); Me > Town is gone, while Home keeps `/town` as its own place
picker.

## Order of work

1. Shop button, one answer, Continue shopping (sections 1-2): mostly
   reorganising what exists. **Built** (web and mobile).
2. Ask once (section 3) with saved shopping preferences, budget, market
   selection and empty-result fixes. **Built** (web and mobile; saved
   places beyond one are not).
3. Done and trip history (section 5); the receipt link once receipt scanning
   reads every chain (Spar and Tinex codes still fail). **Built** (web and
   mobile): Finish without a dialog, Undo, 24-hour expiry. Not yet: the
   history entry's stores, estimate and receipt total, Scan receipt.
4. Per-stop screens (section 4), after checking how many trips use 2+ stores.

## Acceptance checks

1. With a saved location, reach the first stop in **2 taps** (Shop, Go).
   With no saved location and GPS permission already granted, the app uses
   the current position without asking (for that visit, not saved); the
   website allows one extra tap for it. With permission not yet granted, the
   browser's or system's own permission prompt is one more step on top;
   picking a town instead needs none. All markets start included. No market
   picker interrupts any path.
2. Shop two lists that both hold the same milk, scan an extra carton, then
   remove one list: the quantity drops by that list's amount, the scanned
   carton stays, both saved lists are unchanged.
3. A complete basket at 1,400 den beside a partial one at 1,100 den: the
   answer is the complete one, the partial shows **covers 15 of 17**, and no
   savings line claims 300 den.
4. Deny location: a pin works and the trip completes without GPS.
   Open the location sheet and change the distance: the answer refreshes
   at once, and closing the sheet keeps the change.
5. Exclude Ramstore: no plan uses it, and the next visit remembers.
6. Tick 5 of 17 lines, close the app, reopen: **Continue shopping · 5 of
   17**, the same stops, the ticks kept.
7. Two-stop trip: an unticked line the first store lacks appears at the
   second without a prompt; finishing leaves the source lists as they
   were and adds one trip to history.
8. Compare a single store at 1,850 den and 0.5 km with an identical split
   basket at 1,650 den and 8 km. Keep the single store selected and show
   the 200 den saving and 7.5 km extra distance. At 1.5 km total for the
   split, recommend it. With unknown distance, keep the single store.
9. Start with 17 products from two lists. Verify the plan header, then tick
   eight items at the first of two stops. The header shows the current
   stop and 8 of 17 collected. Moving to the next stop keeps that count.
10. Finish with 8 of 17 collected. All 17 items are still on their
    lists. Continue shopping disappears immediately and exactly one history
    entry exists on the next load after 24 hours. In a separate trip, finish and
    tap Undo: the trip is back with its ticks and stop, the source lists
    are as before, and no history entry was added.
11. Set a 2,000 den budget, verify the plan estimate and running basket
    amount, then clear it. The indicator disappears from both screens.
12. A single store covers 16 of 17 at 0.5 km; adding Vero brings
    the full trip to 8 km and covers the 17th.
    Keep the single store selected with **covers 16 of
    17** and the line **Add Vero for the formula · about 7.5 km farther**.
    At 1.5 km total for the split, recommend it.
13. Plan by town with no location: no split is recommended automatically,
    distances read **Distance unknown**, and the split is still one tap
    away under its line.
14. Set a budget with 2 of 17 products unpriced: the indicator reads
    **15 of 17 priced** beside the estimate.
15. Two stores sit 1.5 km from home in opposite directions. With routing
    offline, the split estimate is 4.5 km, adding 3 km. Keep the single
    store. If only one route succeeds, still estimate both the same way.
16. For identical baskets at 1,850 and 1,650 den, a split adds 1 km by
    straight lines but 3 km by road. With both routes available, use the
    road difference and keep the single store.
17. A nearby store costs 1,050 den, a farther one 1,000 den and a split
    960 den for the same basket. The split adds 1 km. Balanced chooses the
    1,000 den store, Closest market picks the nearby one
    and Cheapest basket picks the split. Verify a change survives
    reopening the sheet.
18. For both guests and signed-in shoppers, refresh after 23 hours and
    reopen after 25 hours. Close the trip once as of hour 24. Repeat with
    a product tick at hour 23 and verify the trip stays active at hour 25.

## Stores closed today

The answer leaves out stores closed on the day it is made (Skopje time;
`services/api/src/modules/shop/shop-hours.helpers.ts`):

- A store's own hours decide, day by day: a person's, else the chain's, else
  Google's. Where they don't say, stores in malls (`stores.in_mall`, set on the
  admin's chain page) open on Sundays and public holidays; the others work
  Monday to Saturday, said as "Usually open today" (open without times,
  `openUsually`). Without hours, a store in Ohrid or Struga is "check":
  stores there open on Sundays outside malls too.
- Public holidays are the days off for all citizens; days for one community
  are ordinary days. Fixed dates and Easter Monday are computed; **add Рамазан
  Бајрам to `BAJRAM` each year** from the ministry's programme. No source has
  holiday hours, so on a holiday a store is never said to close at a time.
- `closedStores.mode`: `hidden` (left out, "Show them" plans with
  `includeClosed`), `shown`, or `allClosed` (no open store has any of the
  list, so the closed ones show, marked).
- After closing time (known hours only, not when planning for another day):
  the API swaps a shut branch for one of the same chain still open that lists
  as many of the products (`withoutShutBranches`); `shopOptions` then
  replaces a shut suggestion with a store known to be open that finds at
  least half as many (`insteadOf`, reason `openNow`), and never suggests a
  split with a shut stop beside an open one. A store with unknown hours never
  replaces a shut one: it's likely shut too. With no replacement the usual
  answer stays, marked closed. A preferred chain and the shopper's own pick
  stay as they are. Before opening time nothing moves.
- `openDayNote` (`packages/api-client`) picks each store's line; an answer kept
  from another day shows none.
- The plan and the picked store are a day's answer. The app asks for a new plan
  when it comes back to the front the next day, or after ten minutes with no
  trip under way (`isPlanOld`); the site refetches on focus. A store picked on
  an earlier day isn't picked again; products and ticks stay.
