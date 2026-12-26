# Home page: first screen (proposal)

Status: proposal, nothing built. `mockup.html` is a static page (open it in
a browser); `phone.png` (390×844) and `desktop.png` (1280×800) are what it
shows before scrolling.

| Phone | Desktop |
|---|---|
| ![Phone](phone.png) | ![Desktop](desktop.png) |

## Problem

The page opens on one chain's slide, so a new visitor can take Smetka for
that chain's site. Nothing says what the site does, and on a phone search is
only an icon.

## Page order

1. Continue shopping (only during a trip, as now)
2. New hero: headline, search with shortcuts, the receipt
3. Promoted chain, then the other chains (today's `chain-hero`, shortened)
4. In season
5. Deals, products and brands, as now
6. About and the app teaser

On phones, theme and language move into the menu.

## The receipt

The same products priced at every chain: cheapest, second, most expensive.

- A fixed basket chosen in advance, never picked to make the gap look big.
- Only chains that sell every item, with the date shown.
- Prices are the ones the site lists per chain; single stores can differ.

The mockup's 8 products are an example, with prices read from the site on
2026-12-26: Dim 834, Spar 856, Zurmarket 865, Montenegro 871, Zito 891,
Vero 898, Ramstore 905, Tinex 926 den.

## The chain slide

About 2,000 px tall on a phone today. Keep the logo, the main claim, 3-4
products and "Види ги понудите"; the department price bars and price changes
move to the chain's page. The mockup prints the chain's name because logos
couldn't be loaded; the real slide shows the logo.

## Paid place

- The paid chain gets the first slide, visible before scrolling and labelled
  "Промовирано". `chains` already holds paid places 1-3; this proposes
  selling one at a time, by the week.
- Never for sale: the receipt, the "cheapest" label, normal search order,
  the store suggested for a list.
- Measure views and clicks before selling. A free two-week trial, still
  labelled, gives the numbers to sell with.

Kipper is only an example in the mockup; it has not paid for or agreed to
anything. Its claim and prices are from the site on 2026-12-26.

## Do first: search order

A large search box needs better results. First hits on 2026-12-26:

| Search | First result |
|---|---|
| млеко (milk) | Bekutan children's body milk |
| шеќер (sugar) | Sugar-free Red Bull |
| банани (bananas) | Hipp baby food |
| масло (oil) | Johnson's baby oil |
| ориз (rice) | Hipp baby porridge |

A search that names a type of product should list that type first.

## Steps

1. Search order
2. New hero and receipt (needs an endpoint for the fixed basket)
3. Shorter chain slide, placed under the hero
4. Compare the share of visitors who search or start a list, before and after
