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

## Broader mobile review

The following references are relative to apps/mobile/src. Shopping list
provider refers to context/shopping-list/ShoppingList.context.provider.tsx.
The 74 mobile helper tests passed using the branch sources for api-client,
shared-types and validation in a temporary test copy. These are code review
findings. The scenarios below still need integration or device tests.

### High priority

1. **Guest favourites can disappear at sign-in.** The shopping list provider
   (299–305) catches each follow failure and then clears every local favourite.
   Fail one of two follow calls. Keep failed items recoverable for the same
   account, retry them and refresh followed state after successful imports.
   Check that the successful item is not duplicated.
2. **An old sign-in can still migrate guest data.** The provider (282–320)
   checks the account only after following products, creating lists and
   clearing phone storage. Delay account A's getShoppingLists, sign out,
   then release the response after signing into B. A stale run must not
   initiate writes in B's session, erase guest data or set B's load error.
   Guard asynchronous work by load generation, including failure paths.
3. **Offline edits can disappear after renaming a list.** The provider
   (90–98, 244–250, 315–326) ignores the updatedAt returned by rename.
   The API advances it on update (services/api/src/modules/shopping-lists/
   shopping-lists.service.ts around 146). Rename online, go offline, edit
   items, wait for the failed save and restart. restoreUnsaved rejects the
   old base timestamp (ShoppingList.context.helpers.ts line 73). Record the
   new server timestamp. Also initialize it for the replacement list created
   after deleting the last ordinary list (264), or persistence skips that
   list entirely. Retain the check against genuine edits from another device.
4. **Failed deletion drops edits from the save queue.** The provider
   (255–266) removes pending and unsaved entries before awaiting deletion.
   Edit offline, let the save fail, then try deleting the list while offline.
   After the delete error, reconnect without restarting. The existing list's
   edits must still retry. Also test a successful delete followed by failure
   to create the replacement. Reconcile with the server so the deleted list
   does not remain editable.

### Medium priority

5. **Trip budget changes can silently revert.** The provider (196–205)
   updates the displayed budget and swallows failures. Change an active
   trip budget offline, then reopen it. Expose failure and offer retry or
   restore the confirmed value. A late failure must preserve any newer edit.
6. **Town selection can appear unresponsive.** In app/town.tsx (17–35),
   fail the account settings read while allowing the town directory to load.
   Rows remain pressable but handlePick returns immediately. Surface the
   settings error with recovery and expose disabled state while unavailable.
   Keep the existing protection against overwriting unloaded preferences.
7. **Shop search has no error or empty feedback.** In components/lists/
   shop-product-search/shop-product-search.component.tsx (26–42), compare a
   failed search with a successful zero-match search. Both leave blank space.
   Distinguish them, offer retry for errors and keep short input neutral.

### Device check before treating as a defect

Deny camera permission permanently, use Settings from CameraPermissionGate,
grant access and return to Scan without navigating away. The gate reads only
the permission and request function. The installed Expo permission hook
does not itself subscribe to foreground changes. Check Android and iOS with
the screen still mounted. Refresh permission on return if the prompt stays
visible. Drop the change where existing lifecycle behavior covers this.
