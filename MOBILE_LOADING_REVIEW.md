# Mobile list loading review for Opus 5.6

Reviewed origin/master at ebe5401a. Paths below start at apps/mobile/src.
Static review plus a local TanStack InfiniteQueryObserver check. With A loaded
and B pending, keepPreviousData returned A's items and total with
isPlaceholderData=true and isLoading=false. Device testing remains pending.

## Findings and reproduction

Throttle requests and choose an uncached destination for each transition.

1. **Shop add-products can act on an old result.** In
   components/lists/shop-product-search/shop-product-search.component.tsx
   lines 26–61, replace a successful search with an unrelated term. After the
   500 ms debounce, the old data suppresses the indicator and add/remove
   remains active on the previous products. Hide those controls with the rows.
2. **Deals and Brands show a mismatched count and rows.** Switch a Deals
   department or type a new brand name. api/queries/landing/landing.queries.ts
   lines 77 and 87 retain the previous pages. app/deals.tsx lines 22–31 and
   app/brands/index.tsx lines 19–44 consume both items and total directly.
   Also test starting with zero results so a stale empty message cannot appear.
3. **Search and collection search hide only the count.** Replace млеко with
   сок in one department or collection. app/(tabs)/search.tsx lines 50–52
   and 95–102 and app/collections/[slug].tsx lines 35–37 and 66 still pass
   the previous rows. utils/helpers/product-filter.helpers.ts accepts any
   two nonempty terms in the same scope. Its spec explicitly preserves
   refinements. Update the spec if changing that policy. Genuine refinements
   are a UX decision separate from unrelated replacements.
4. **Loading visuals.** components/lists/product-list/product-list.component.tsx
   lines 33–49 always binds products and shows a footer spinner. Setting
   isLoading alone leaves old rows visible. Provide row-shaped skeletons
   for initial and replacement loads, including the separate brand and Shop
   layouts. Keep the input and filters usable.

## Acceptance checks and limits

- Once the new filter or debounced term takes effect, show matching cached
  data immediately or skeletons until it resolves. Hide stale counts, empty
  states and actions. Verify rapid A → B → C with B resolving last.
- Preserve current rows during same-key refresh and pagination. Keep footer
  progress and retry. Check initial error, retry, and successful empty results.
- Brand detail and scan already suppress placeholder rows. Department and
  category changes in product search already drop prior results. Use these
  as controls. Avoid global cache resets or replacing all fetching states.
- If disputing a finding, identify the query key, pending state and what
  remains visible or actionable. An equivalent implementation is fine.
