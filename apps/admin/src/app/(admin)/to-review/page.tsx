'use client';

import { Suspense, useMemo, useState } from 'react';

import {
  useCatalogCategoriesQuery,
  useChainsQuery,
  useCategoryConflictsQuery,
  useEnglishNameReviewsQuery,
  useHeldGoldQuery,
  useBrandImageSuggestionsQuery,
  useImageSuggestionsQuery,
  useListingChecksQuery,
  useCopyrightImagesQuery,
  useImageChecksQuery,
  useMissingImagesQuery,
  useBrokenImagesQuery,
  useProductNameReviewsQuery,
  useReviewQueueCountsQuery,
  useSilverReviewSampleQuery,
  useSizeReviewsQuery,
  useDuplicatesQuery,
  useAuditFindingsQuery,
  useStoreHoursReviewQuery,
  useTaxNumbersReviewQuery,
} from '@/api/queries/admin/admin.queries';
import type { IQueueFilters } from '@/api/queries/admin/admin.queries';

import {
  BrandAdminFilterEnum,
  ChainAdminFilterEnum,
  ManufacturerAdminFilterEnum,
  SilverReviewModeEnum,
  StoreHoursReasonEnum,
} from '@smetka/shared-types';
import type { TMissingImageDepartment } from '@smetka/validation';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BrandImageSuggestionCard } from '@/components/cards/brand-image-suggestion-card/brand-image-suggestion-card.component';
import { CategoryConflictCard } from '@/components/cards/category-conflict-card/category-conflict-card.component';
import { HeldGoldCard } from '@/components/cards/held-gold-card/held-gold-card.component';
import { CopyrightImageCard } from '@/components/cards/copyright-image-card/copyright-image-card.component';
import { ImageCheckCard } from '@/components/cards/image-check-card/image-check-card.component';
import { ImageSuggestionCard } from '@/components/cards/image-suggestion-card/image-suggestion-card.component';
import { ListingCheckCard } from '@/components/cards/listing-check-card/listing-check-card.component';
import { EnglishNameCard } from '@/components/cards/english-name-card/english-name-card.component';
import { ProductNameCard } from '@/components/cards/product-name-card/product-name-card.component';
import { AuditFindingCard } from '@/components/cards/audit-finding-card/audit-finding-card.component';
import { auditKindLabel } from '@/components/cards/audit-finding-card/audit-finding-card.helpers';
import { DuplicatePairCard } from '@/components/cards/duplicate-pair-card/duplicate-pair-card.component';
import { StoreHoursCard } from '@/components/cards/store-hours-card/store-hours-card.component';
import { STORE_HOURS_REASON_LABELS } from '@/components/cards/store-hours-card/store-hours-card.constants';
import { TaxNumberCard } from '@/components/cards/tax-number-card/tax-number-card.component';
import { taxNumberKey } from '@/components/cards/tax-number-card/tax-number-card.helpers';
import { SizeReviewCard } from '@/components/cards/size-review-card/size-review-card.component';
import { SilverReviewCard } from '@/components/cards/silver-review-card/silver-review-card.component';
import { FilterChip, Skeleton } from '@smetka/ui';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { BrandAdminList } from '@/components/lists/brand-admin-list/brand-admin-list.component';
import { ChainAdminList } from '@/components/lists/chain-admin-list/chain-admin-list.component';
import { ManufacturerAdminList } from '@/components/lists/manufacturer-admin-list/manufacturer-admin-list.component';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { blockerLabel } from '@/components/cards/listing-check-card/listing-check-card.helpers';
import { Pagination } from '@/components/navigation/pagination/pagination.component';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { usePageClamp } from '@/hooks/use-page-clamp/use-page-clamp.hook';

import {
  ALL_TABS,
  AUDIT_SCORE_OPTIONS,
  AUDIT_SORT_OPTIONS,
  BLOCKER_CHIPS,
  FILTERABLE_TABS,
  MISSING_IMAGE_DEPARTMENT_PILLS,
  NEW_TABS,
  QUEUE_PAGE_SIZE,
  QUEUE_TABS,
  REVIEW_GROUPS,
} from './to-review.constants';
import type { TNewTab, TQueueTab, TReviewTab } from './to-review.constants';

// Everything services/ingest left for a person, one queue per tab with its
// count. Postgres pages each queue (the pager under the list); settled
// items drop out locally, and "Refresh" draws the page again (settled ones
// are gone server-side). The tab, page, search, chain and reason live in the
// URL, so a reload or Back keeps the place. The New tabs are the Data
// sections' own lists, filtered to what isn't on the site yet.
const ToReviewContent = () => {
  const list = useAdminListParams();

  const [done, setDone] = useState<Set<string>>(new Set());
  const [missingDepartment, setMissingDepartment] = useState<TMissingImageDepartment | undefined>(undefined);
  const [looseOnly, setLooseOnly] = useState(true);

  const urlTab = list.get('tab') as TReviewTab | undefined;
  const tab: TReviewTab = urlTab && ALL_TABS.includes(urlTab) ? urlTab : 'listings';
  const chain = list.get('chain');
  const blocker = list.get('blocker');
  const auditScore = list.get('score') ?? '';
  const auditSort = list.get('sort') === 'newest' ? 'newest' : undefined;
  const filters = useMemo<IQueueFilters>(() => ({ search: list.query, chain, blocker }), [list.query, chain, blocker]);
  const page = list.page;
  // only the open tab pages; the others ask for their first page
  const pageOf = (t: TQueueTab) => (tab === t ? page : 0);
  const filtersOf = (t: TQueueTab): IQueueFilters => (tab !== t ? {} : BLOCKER_CHIPS[t] ? filters : { ...filters, blocker: undefined });

  const { data: counts } = useReviewQueueCountsQuery();
  const { data: categories } = useCatalogCategoriesQuery();
  const { data: chains } = useChainsQuery();
  const listingsQuery = useListingChecksQuery(pageOf('listings'), QUEUE_PAGE_SIZE, filtersOf('listings'), tab === 'listings');
  const duplicatesQuery = useDuplicatesQuery(pageOf('duplicates'), QUEUE_PAGE_SIZE, filtersOf('duplicates'), tab === 'duplicates');
  const auditQuery = useAuditFindingsQuery(
    pageOf('audit'),
    QUEUE_PAGE_SIZE,
    { ...filtersOf('audit'), minScore: auditScore ? Number(auditScore) : undefined, sort: auditSort },
    tab === 'audit',
  );
  const heldGoldQuery = useHeldGoldQuery(pageOf('heldGold'), QUEUE_PAGE_SIZE, filtersOf('heldGold'), tab === 'heldGold');
  const imagesQuery = useImageSuggestionsQuery(pageOf('images'), QUEUE_PAGE_SIZE);
  const brandImagesQuery = useBrandImageSuggestionsQuery(pageOf('brandImages'), QUEUE_PAGE_SIZE, tab === 'brandImages');
  const missingImagesQuery = useMissingImagesQuery(
    pageOf('missingImages'),
    QUEUE_PAGE_SIZE,
    missingDepartment,
    looseOnly,
    tab === 'missingImages',
  );
  const brokenImagesQuery = useBrokenImagesQuery(pageOf('brokenImages'), QUEUE_PAGE_SIZE, tab === 'brokenImages');
  const copyrightQuery = useCopyrightImagesQuery(pageOf('copyrightImages'), QUEUE_PAGE_SIZE, tab === 'copyrightImages');
  const imageChecksQuery = useImageChecksQuery(pageOf('imageChecks'), QUEUE_PAGE_SIZE, tab === 'imageChecks');
  const conflictsQuery = useCategoryConflictsQuery(pageOf('categories'), QUEUE_PAGE_SIZE);
  const sizesQuery = useSizeReviewsQuery(pageOf('sizes'), QUEUE_PAGE_SIZE);
  const productNamesQuery = useProductNameReviewsQuery(pageOf('names'), QUEUE_PAGE_SIZE, filtersOf('names'), tab === 'names');
  const namesQuery = useEnglishNameReviewsQuery(pageOf('englishNames'), QUEUE_PAGE_SIZE, filtersOf('englishNames'), tab === 'englishNames');
  const storeHoursQuery = useStoreHoursReviewQuery(pageOf('storeHours'), QUEUE_PAGE_SIZE, filtersOf('storeHours'), tab === 'storeHours');
  const taxNumbersQuery = useTaxNumbersReviewQuery(pageOf('taxNumbers'), QUEUE_PAGE_SIZE, tab === 'taxNumbers');
  const brandsQuery = useSilverReviewSampleQuery(
    SilverReviewModeEnum.UndeterminedBrand,
    pageOf('brands'),
    QUEUE_PAGE_SIZE,
    filtersOf('brands'),
    tab === 'brands',
  );
  const brandDoubtsQuery = useSilverReviewSampleQuery(
    SilverReviewModeEnum.BrandDoubt,
    pageOf('brandDoubts'),
    QUEUE_PAGE_SIZE,
    filtersOf('brandDoubts'),
    tab === 'brandDoubts',
  );

  const listings = useMemo(
    () => (listingsQuery.data?.items ?? []).filter((g) => !done.has(g.goldProductId)),
    [listingsQuery.data, done],
  );
  const duplicates = useMemo(
    () => (duplicatesQuery.data?.items ?? []).filter((c) => !done.has(c.id)),
    [duplicatesQuery.data, done],
  );
  const auditFindings = useMemo(
    () => (auditQuery.data?.items ?? []).filter((f) => !done.has(f.id)),
    [auditQuery.data, done],
  );
  const heldGold = heldGoldQuery.data?.items ?? [];
  const imageGroups = useMemo(
    () => (imagesQuery.data?.items ?? []).filter((g) => !done.has(g.goldProductId)),
    [imagesQuery.data, done],
  );
  const brandImageGroups = useMemo(
    () => (brandImagesQuery.data?.items ?? []).filter((g) => !done.has(g.brandId)),
    [brandImagesQuery.data, done],
  );
  // cards stay after an upload: a product can take several photos
  const missingGroups = missingImagesQuery.data?.items ?? [];
  const brokenGroups = brokenImagesQuery.data?.items ?? [];
  const copyrightGroups = useMemo(
    () => (copyrightQuery.data?.items ?? []).filter((g) => !done.has(g.goldProductId)),
    [copyrightQuery.data, done],
  );
  const imageChecks = useMemo(
    () => (imageChecksQuery.data?.items ?? []).filter((c) => !done.has(c.id)),
    [imageChecksQuery.data, done],
  );
  const conflicts = useMemo(
    () => (conflictsQuery.data?.items ?? []).filter((c) => !done.has(c.goldProductId)),
    [conflictsQuery.data, done],
  );
  const sizes = useMemo(
    () => (sizesQuery.data?.items ?? []).filter((s) => !done.has(s.goldProductId)),
    [sizesQuery.data, done],
  );
  const productNames = useMemo(
    () => (productNamesQuery.data?.items ?? []).filter((n) => !done.has(n.id)),
    [productNamesQuery.data, done],
  );
  const names = useMemo(() => (namesQuery.data?.items ?? []).filter((n) => !done.has(n.id)), [namesQuery.data, done]);
  const brandRows = useMemo(() => (brandsQuery.data?.items ?? []).filter((s) => !done.has(s.id)), [brandsQuery.data, done]);
  const brandDoubtRows = useMemo(
    () => (brandDoubtsQuery.data?.items ?? []).filter((s) => !done.has(s.id)),
    [brandDoubtsQuery.data, done],
  );
  const storeHours = useMemo(
    () => (storeHoursQuery.data?.items ?? []).filter((s) => !done.has(s.storeId)),
    [storeHoursQuery.data, done],
  );
  const taxNumbers = useMemo(
    () => (taxNumbersQuery.data?.items ?? []).filter((n) => !done.has(taxNumberKey(n))),
    [taxNumbersQuery.data, done],
  );
  const isNewTab = NEW_TABS.some((t) => t.tab === tab);
  const queueTab = (isNewTab ? 'listings' : tab) as TQueueTab;
  const activeQuery = {
    listings: listingsQuery,
    duplicates: duplicatesQuery,
    audit: auditQuery,
    heldGold: heldGoldQuery,
    images: imagesQuery,
    missingImages: missingImagesQuery,
    brokenImages: brokenImagesQuery,
    copyrightImages: copyrightQuery,
    imageChecks: imageChecksQuery,
    categories: conflictsQuery,
    sizes: sizesQuery,
    names: productNamesQuery,
    englishNames: namesQuery,
    brands: brandsQuery,
    brandDoubts: brandDoubtsQuery,
    brandImages: brandImagesQuery,
    storeHours: storeHoursQuery,
    taxNumbers: taxNumbersQuery,
  }[queueTab];
  const activeHint = [...QUEUE_TABS, ...NEW_TABS].find((t) => t.tab === tab)?.hint;
  const tabLabel = (t: TReviewTab) => [...QUEUE_TABS, ...NEW_TABS].find((q) => q.tab === t)?.label ?? t;
  const activeCount = {
    listings: listings.length,
    duplicates: duplicates.length,
    audit: auditFindings.length,
    heldGold: heldGold.length,
    images: imageGroups.length,
    missingImages: missingGroups.length,
    brokenImages: brokenGroups.length,
    copyrightImages: copyrightGroups.length,
    imageChecks: imageChecks.length,
    categories: conflicts.length,
    sizes: sizes.length,
    names: productNames.length,
    englishNames: names.length,
    brands: brandRows.length,
    brandDoubts: brandDoubtRows.length,
    brandImages: brandImageGroups.length,
    storeHours: storeHours.length,
    taxNumbers: taxNumbers.length,
  }[queueTab];

  const activeTotal = activeQuery.data?.total;

  const showFilters = FILTERABLE_TABS.includes(queueTab) && !isNewTab;
  const blockerChips = isNewTab ? undefined : BLOCKER_CHIPS[queueTab];
  const blockerCounts =
    queueTab === 'listings'
      ? listingsQuery.data?.filterCounts
      : queueTab === 'heldGold'
        ? heldGoldQuery.data?.filterCounts
        : queueTab === 'audit'
          ? auditQuery.data?.filterCounts
          : queueTab === 'storeHours'
            ? storeHoursQuery.data?.filterCounts
            : undefined;
  const chipLabel =
    queueTab === 'audit'
      ? auditKindLabel
      : queueTab === 'storeHours'
        ? (key: string) => STORE_HOURS_REASON_LABELS[key as StoreHoursReasonEnum] ?? key
        : blockerLabel;

  const settle = (id: string) => setDone((prev) => new Set(prev).add(id));
  const goToPage = list.setPage;

  // each tab starts clean: its own search, chain, reason and page
  const pickTab = (next: TReviewTab) => {
    list.replaceAll({ tab: next === 'listings' ? undefined : next });
  };

  const pickMissing = (department: TMissingImageDepartment | undefined, loose: boolean) => {
    setMissingDepartment(department);
    setLooseOnly(loose);
    list.setPage(0);
  };

  const pillClass = (active: boolean) =>
    `rounded-chip border px-3 py-1 text-sm transition-colors ${
      active ? 'border-foreground bg-foreground text-background' : 'border-line text-foreground hover:border-ink-2/40'
    }`;

  usePageClamp(page, QUEUE_PAGE_SIZE, isNewTab ? undefined : activeTotal, goToPage);

  return (
    <AdminShell title="To review" wide>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">To review</h1>
        <p className="mt-1 text-sm text-slate">
          Decisions the pipeline left for a person. Each item disappears once you settle it.
        </p>
      </div>

      <div className="mb-6 space-y-3">
        <div className="flex flex-col gap-3">
          {REVIEW_GROUPS.map((g) => (
            <div key={g.label} className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4" role="group" aria-label={g.label}>
              <span className="text-xs font-medium uppercase tracking-wide text-slate sm:w-28 sm:shrink-0 sm:pt-2">{g.label}</span>
              <div className="flex flex-wrap gap-2">
                {g.tabs.map((t) => (
                  <button key={t} type="button" className={pillClass(tab === t)} onClick={() => pickTab(t)}>
                    {tabLabel(t)}
                    {counts && t in counts ? ` · ${(counts[t as TQueueTab] ?? 0).toLocaleString()}` : ''}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={isNewTab ? 'hidden' : 'ml-auto flex gap-2'}>
            <ActionButton variant="neutral" onClick={() => activeQuery.refetch()} loading={activeQuery.isFetching}>
              Refresh
            </ActionButton>
          </span>
        </div>
        <p className="max-w-4xl text-sm text-slate">{activeHint}</p>
        {showFilters ? (
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={list.search}
              onChange={(e) => list.setSearch(e.target.value)}
              placeholder="Search by any name…"
              aria-label="Search this queue"
              className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20 sm:w-80"
            />
            <div className="w-full sm:w-56">
              <BaseSelect
                aria-label="Chain"
                value={chain ?? ''}
                onChange={(e) => list.set('chain', e.target.value || undefined)}
                options={[{ value: '', label: 'All chains' }, ...(chains ?? []).map((c) => ({ value: c.slug, label: c.name }))]}
              />
            </div>
            {queueTab === 'audit' ? (
              <>
                <div className="w-full sm:w-56">
                  <BaseSelect
                    aria-label="Lowest score"
                    value={auditScore}
                    onChange={(e) => list.set('score', e.target.value || undefined)}
                    options={AUDIT_SCORE_OPTIONS}
                  />
                </div>
                <div className="w-full sm:w-56">
                  <BaseSelect
                    aria-label="Order"
                    value={auditSort ?? ''}
                    onChange={(e) => list.set('sort', e.target.value || undefined)}
                    options={AUDIT_SORT_OPTIONS}
                  />
                </div>
              </>
            ) : null}
          </div>
        ) : null}
        {blockerChips ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Reason">
            {blockerChips
              .filter((key) => (blockerCounts?.[key] ?? 0) > 0 || blocker === key)
              .map((key) => (
                <FilterChip
                  key={key}
                  label={chipLabel(key)}
                  count={blockerCounts?.[key]}
                  checked={blocker === key}
                  onChange={(on) => list.set('blocker', on ? key : undefined)}
                />
              ))}
          </div>
        ) : null}
        {tab === 'missingImages' ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Department">
            {MISSING_IMAGE_DEPARTMENT_PILLS.map((d) => (
              <button
                key={d.label}
                type="button"
                className={pillClass(missingDepartment === d.department)}
                onClick={() => pickMissing(d.department, looseOnly)}
              >
                {d.label}
              </button>
            ))}
            <button
              type="button"
              className={pillClass(looseOnly)}
              aria-pressed={looseOnly}
              onClick={() => pickMissing(missingDepartment, !looseOnly)}
            >
              Loose only
            </button>
          </div>
        ) : null}
      </div>

      {isNewTab ? (
        <NewList tab={tab as TNewTab} />
      ) : activeQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : activeCount === 0 ? (
        <p className="text-sm text-slate">
          {activeTotal === 0
            ? showFilters && (list.query || chain || blocker)
              ? 'Nothing matches this search and these filters.'
              : 'Nothing to review here.'
            : 'Nothing left on this page — refresh, or pick another page below.'}
        </p>
      ) : tab === 'listings' ? (
        <div className="grid gap-3 xl:grid-cols-2">
          {listings.map((l) => (
            <ListingCheckCard key={l.goldProductId} item={l} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'heldGold' ? (
        <div className="grid gap-3 xl:grid-cols-2">
          {heldGold.map((g) => (
            <HeldGoldCard key={g.goldProductId} item={g} />
          ))}
        </div>
      ) : tab === 'images' ? (
        <div className="space-y-4">
          {imageGroups.map((g) => (
            <ImageSuggestionCard key={g.goldProductId} item={g} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'missingImages' ? (
        <div className="space-y-4">
          {missingGroups.map((g) => (
            <ImageSuggestionCard key={g.goldProductId} item={g} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'brokenImages' ? (
        <div className="space-y-4">
          {brokenGroups.map((g) => (
            <ImageSuggestionCard key={g.goldProductId} item={g} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'copyrightImages' ? (
        <div className="space-y-4">
          {copyrightGroups.map((g) => (
            <CopyrightImageCard key={g.goldProductId} item={g} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'imageChecks' ? (
        <div className="space-y-4">
          {imageChecks.map((c) => (
            <ImageCheckCard key={c.id} item={c} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'brandImages' ? (
        <div className="space-y-4">
          {brandImageGroups.map((g) => (
            <BrandImageSuggestionCard key={g.brandId} item={g} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'categories' ? (
        <div className="space-y-4">
          {conflicts.map((c) => (
            <CategoryConflictCard key={c.goldProductId} conflict={c} categories={categories ?? []} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'duplicates' ? (
        <div className="space-y-4">
          {duplicates.map((c) => (
            <DuplicatePairCard key={c.id} candidate={c} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'audit' ? (
        <div className="space-y-4">
          {auditFindings.map((f) => (
            <AuditFindingCard key={f.id} finding={f} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'storeHours' ? (
        <div className="space-y-3">
          {storeHours.map((s) => (
            <StoreHoursCard key={s.storeId} item={s} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'taxNumbers' ? (
        <div className="grid gap-3 md:grid-cols-2">
          {taxNumbers.map((n) => (
            <TaxNumberCard key={taxNumberKey(n)} item={n} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'sizes' ? (
        <div className="grid gap-3 xl:grid-cols-2">
          {sizes.map((s) => (
            <SizeReviewCard key={s.goldProductId} item={s} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'names' ? (
        <div className="grid gap-3 md:grid-cols-2">
          {productNames.map((n) => (
            <ProductNameCard key={n.id} item={n} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'englishNames' ? (
        <div className="grid gap-3 md:grid-cols-2">
          {names.map((n) => (
            <EnglishNameCard key={n.id} item={n} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'brandDoubts' ? (
        <div className="grid gap-3 md:grid-cols-2">
          {brandDoubtRows.map((s) => (
            <SilverReviewCard key={s.id} product={s} categories={categories ?? []} onReviewed={settle} />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {brandRows.map((s) => (
            <SilverReviewCard key={s.id} product={s} categories={categories ?? []} onReviewed={settle} />
          ))}
        </div>
      )}
      {!isNewTab && activeTotal ? (
        <div className="mt-6 pb-10">
          <Pagination page={page} pageSize={QUEUE_PAGE_SIZE} total={activeTotal} onChange={goToPage} />
        </div>
      ) : null}
    </AdminShell>
  );
};

// a New tab: the Data section's list with only what isn't released yet
const NewList = ({ tab }: { tab: TNewTab }) => {
  const title = NEW_TABS.find((t) => t.tab === tab)?.label;
  if (tab === 'newBrands') return <BrandAdminList fixedFilter={BrandAdminFilterEnum.Unreleased} title={title} description="" />;
  if (tab === 'newManufacturers')
    return <ManufacturerAdminList fixedFilter={ManufacturerAdminFilterEnum.Unreleased} title={title} description="" />;
  return <ChainAdminList fixedFilter={ChainAdminFilterEnum.Unreleased} title={title} description="" />;
};

// useSearchParams needs a Suspense boundary
const ToReviewPage = () => (
  <Suspense>
    <ToReviewContent />
  </Suspense>
);

export default ToReviewPage;
