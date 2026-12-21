# Shopping in Smetka

Proposed flow for mobile and web. Keep existing features and organize them around one shopping trip.

**Prepare → Compare → Shop**

Show the current step and completed steps throughout the trip. Keep one primary action at the bottom of each screen, clear of the keyboard and the last list item. Let shoppers revisit completed steps without losing their work.

## 1. Prepare the basket

Start from **Start shopping** or resume with **Continue shopping · 7 of 17 collected**.

- Select one or several saved lists, create a list, or start with individual products. Show item counts beside each list.
- Keep search and barcode scanning available alongside list selection. Extra products belong to this trip by default.
- Combine identical products and sum their quantities. Keep different sizes and variants separate. Show which lists contributed to a combined quantity so the shopper can correct overlaps.
- Show the combined basket with quantity controls and removal. Deselecting a list removes only its contribution. Preserve manually added products and leave the original lists unchanged.
- Put budget, sharing and list management under **More**.

Enable **Compare markets** once the basket contains at least one product.

## 2. Compare markets

Show the location summary, selected markets and shopping options first. Reuse saved preferences. If location access is unavailable and no location is saved, offer manual place search without requiring GPS.

| Visible control | Opens in one tap |
| --- | --- |
| Location row, for example **Karpoš, Skopje · 3 km**, with a settings icon | Location options, map pin and radius controls |
| Market logos, overflow count and **Edit** | Market selection with include and exclude controls |
| **View map** | Store locations and a route preview for the selected option |

Use a bottom sheet on mobile and a popover or side panel on desktop. Make the entire location row tappable. Inside, offer current location, saved places, a draggable map pin and a radius control with the distance shown in kilometres. Keep less common filters under **More options**.

**Apply** saves preferences, refreshes results and updates the visible summary. Dismissing the panel discards pending edits. Include **Reset defaults**. If no stores match, offer to change the radius or markets while keeping the basket intact.

Present one-, two- and three-market options when available. Show market names, estimated total, priced item count, distance where known and savings against a comparable single-market basket. Flag missing prices separately from confirmed unavailability. Never count an unpriced item as free or rank a partial basket as the cheapest complete option. Let shoppers review alternatives before accepting substitutions.

**Start shopping** opens the selected plan at the first market.

## 3. Shop in store

- Show the current market, its position in the route and the number of items collected. Group the checklist by department within each market.
- Let shoppers check and uncheck items, change quantities and add products. Update the collected subtotal, remaining estimate and estimated trip total immediately. Clearly flag unknown prices.
- Keep replacements, unavailable items, price corrections and route details within reach through item actions or **More**.
- **Finish this market** offers to carry unresolved items forward or leave them unpurchased. Preserve checked items when advancing to the next market.
- At the last stop, **Finish shopping** records the trip in history. Offer an optional receipt scan and distinguish receipt totals from estimates.

## Session and recovery

A shopping session holds the selected list contributions, extra products, quantity edits, preferences, chosen plan, current stop and item progress. Save after each change. Support local sessions for signed-out shoppers. Keep reusable lists independent of trip progress.

When the basket or market preferences change, refresh the plan for remaining items and preserve collected products and their recorded prices. Show any changed stops before the shopper accepts a revised route.

## Acceptance checks

1. Select two lists containing the same milk, scan an extra carton, then remove one list. Verify the remaining quantity and confirm both saved lists are unchanged.
2. Complete a trip with saved preferences without opening settings. Repeat with GPS denied and a manually chosen location.
3. Open the location row once and verify both pin and radius controls are available. Cancel an edit, then apply one and verify the summary and results update only on apply.
4. Compare a complete basket with a lower partial total. Verify missing prices are visible and no misleading savings appear.
5. Check off products, close and reopen the app, revisit Compare and finish a two-market trip. Verify progress survives, unresolved items are accounted for and history contains one completed trip.
