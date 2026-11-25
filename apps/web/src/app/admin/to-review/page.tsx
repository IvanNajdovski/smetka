'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useCallback, useMemo, useState } from 'react';

import {
  useCatalogCategoriesQuery,
  useCategoryConflictsQuery,
  useEnglishNameReviewsQuery,
  useHeldGoldQuery,
  useImageSuggestionsQuery,
  useListingChecksQuery,
  useCopyrightImagesQuery,
  useMissingImagesQuery,
  useProductNameReviewsQuery,
  useReviewQueueCountsQuery,
  useSilverReviewSampleQuery,
  useSizeReviewsQuery,
} from '@/api/queries/admin/admin.queries';

import {
  BrandAdminFilterEnum,
  ChainAdminFilterEnum,
  ManufacturerAdminFilterEnum,
  SilverReviewModeEnum,
} from '@smetka/shared-types';
import type { TMissingImageDepartment } from '@smetka/validation';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { CategoryConflictCard } from '@/components/cards/category-conflict-card/category-conflict-card.component';
import { HeldGoldCard } from '@/components/cards/held-gold-card/held-gold-card.component';
import { CopyrightImageCard } from '@/components/cards/copyright-image-card/copyright-image-card.component';
import { ImageSuggestionCard } from '@/components/cards/image-suggestion-card/image-suggestion-card.component';
import { ListingCheckCard } from '@/components/cards/listing-check-card/listing-check-card.component';
import { EnglishNameCard } from '@/components/cards/english-name-card/english-name-card.component';
import { ProductNameCard } from '@/components/cards/product-name-card/product-name-card.component';
import { SizeReviewCard } from '@/components/cards/size-review-card/size-review-card.component';
import { SilverReviewCard } from '@/components/cards/silver-review-card/silver-review-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';
import { BrandAdminList } from '@/components/lists/brand-admin-list/brand-admin-list.component';
import { ChainAdminList } from '@/components/lists/chain-admin-list/chain-admin-list.component';
import { ManufacturerAdminList } from '@/components/lists/manufacturer-admin-list/manufacturer-admin-list.component';
import { Pagination } from '@/components/navigation/pagination/pagination.component';
import { usePageClamp } from '@/hooks/use-page-clamp/use-page-clamp.hook';

import { MISSING_IMAGE_DEPARTMENT_PILLS, NEW_TABS, QUEUE_PAGE_SIZE, QUEUE_TABS, REVIEW_GROUPS } from './to-review.constants';
import type { TNewTab, TQueueTab, TReviewTab } from './to-review.constants';

// Everything services/ingest left for a person, one queue per tab with its
// count. Postgres pages each queue (the pager under the list); settled
// items drop out locally, and "Refresh" draws the page again (settled ones
// are gone server-side). The New tabs are
// the Data sections' own lists, filtered to what isn't on the site yet.
const ToReviewPage = () => {
  const router = useRouter();
  const pathname = usePathname();
  const [tab, setTab] = useState<TReviewTab>('listings');
  const [page, setPage] = useState<Record<TQueueTab, number>>({
    listings: 0,
    heldGold: 0,
    images: 0,
    missingImages: 0,
    copyrightImages: 0,
    categories: 0,
    sizes: 0,
    names: 0,
    englishNames: 0,
    brands: 0,
  });
  const [done, setDone] = useState<Set<string>>(new Set());
  const [missingDepartment, setMissingDepartment] = useState<TMissingImageDepartment | undefined>(undefined);
  const [looseOnly, setLooseOnly] = useState(true);

  const { data: counts } = useReviewQueueCountsQuery();
  const { data: categories } = useCatalogCategoriesQuery();
  const listingsQuery = useListingChecksQuery(page.listings, QUEUE_PAGE_SIZE);
  const heldGoldQuery = useHeldGoldQuery(page.heldGold, QUEUE_PAGE_SIZE);
  const imagesQuery = useImageSuggestionsQuery(page.images, QUEUE_PAGE_SIZE);
  const missingImagesQuery = useMissingImagesQuery(
    page.missingImages,
    QUEUE_PAGE_SIZE,
    missingDepartment,
    looseOnly,
    tab === 'missingImages',
  );
  const copyrightQuery = useCopyrightImagesQuery(page.copyrightImages, QUEUE_PAGE_SIZE, tab === 'copyrightImages');
  const conflictsQuery = useCategoryConflictsQuery(page.categories, QUEUE_PAGE_SIZE);
  const sizesQuery = useSizeReviewsQuery(page.sizes, QUEUE_PAGE_SIZE);
  const productNamesQuery = useProductNameReviewsQuery(page.names, QUEUE_PAGE_SIZE);
  const namesQuery = useEnglishNameReviewsQuery(page.englishNames, QUEUE_PAGE_SIZE);
  const brandsQuery = useSilverReviewSampleQuery(SilverReviewModeEnum.UndeterminedBrand, page.brands, QUEUE_PAGE_SIZE);

  const listings = useMemo(
    () => (listingsQuery.data?.items ?? []).filter((l) => !done.has(l.listing.silverProductId)),
    [listingsQuery.data, done],
  );
  const heldGold = heldGoldQuery.data?.items ?? [];
  const imageGroups = useMemo(
    () => (imagesQuery.data?.items ?? []).filter((g) => !done.has(g.goldProductId)),
    [imagesQuery.data, done],
  );
  // cards stay after an upload: a product can take several photos
  const missingGroups = missingImagesQuery.data?.items ?? [];
  const copyrightGroups = useMemo(
    () => (copyrightQuery.data?.items ?? []).filter((g) => !done.has(g.goldProductId)),
    [copyrightQuery.data, done],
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
  const isNewTab = NEW_TABS.some((t) => t.tab === tab);
  const queueTab = (isNewTab ? 'listings' : tab) as TQueueTab;
  const activeQuery = {
    listings: listingsQuery,
    heldGold: heldGoldQuery,
    images: imagesQuery,
    missingImages: missingImagesQuery,
    copyrightImages: copyrightQuery,
    categories: conflictsQuery,
    sizes: sizesQuery,
    names: productNamesQuery,
    englishNames: namesQuery,
    brands: brandsQuery,
  }[queueTab];
  const activeHint = [...QUEUE_TABS, ...NEW_TABS].find((t) => t.tab === tab)?.hint;
  const tabLabel = (t: TReviewTab) => [...QUEUE_TABS, ...NEW_TABS].find((q) => q.tab === t)?.label ?? t;
  const activeCount = {
    listings: listings.length,
    heldGold: heldGold.length,
    images: imageGroups.length,
    missingImages: missingGroups.length,
    copyrightImages: copyrightGroups.length,
    categories: conflicts.length,
    sizes: sizes.length,
    names: productNames.length,
    englishNames: names.length,
    brands: brandRows.length,
  }[queueTab];

  const activeTotal = activeQuery.data?.total;

  const settle = (id: string) => setDone((prev) => new Set(prev).add(id));
  const goToPage = useCallback((next: number) => setPage((prev) => ({ ...prev, [queueTab]: next })), [queueTab]);

  // a New tab's list keeps its search in the URL: start each one clean
  const pickTab = (next: TReviewTab) => {
    setTab(next);
    router.replace(pathname, { scroll: false });
  };

  const pickMissing = (department: TMissingImageDepartment | undefined, loose: boolean) => {
    setMissingDepartment(department);
    setLooseOnly(loose);
    setPage((prev) => ({ ...prev, missingImages: 0 }));
  };

  const pillClass = (active: boolean) =>
    `rounded-chip border px-3 py-1 text-sm transition-colors ${
      active ? 'border-foreground bg-foreground text-background' : 'border-line text-foreground hover:border-ink-2/40'
    }`;

  usePageClamp(page[queueTab], QUEUE_PAGE_SIZE, isNewTab ? undefined : activeTotal, goToPage);

  return (
    <AdminShell title="To review" wide>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">To review</h1>
        <p className="mt-1 text-sm text-slate">
          Decisions the pipeline left for a person. Each item disappears once you settle it.
        </p>
      </div>

      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          {REVIEW_GROUPS.map((g) => (
            <div key={g.label} className="flex flex-col gap-1.5" role="group" aria-label={g.label}>
              <span className="text-xs font-medium uppercase tracking-wide text-slate">{g.label}</span>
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
        <p className="text-sm text-slate">{activeHint}</p>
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
        <Suspense>
          <NewList tab={tab as TNewTab} />
        </Suspense>
      ) : activeQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : activeCount === 0 ? (
        <p className="text-sm text-slate">Nothing left on this page — refresh, or pick another page below.</p>
      ) : tab === 'listings' ? (
        <div className="grid gap-3 xl:grid-cols-2">
          {listings.map((l) => (
            <ListingCheckCard key={l.listing.silverProductId} item={l} onResolved={settle} />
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
      ) : tab === 'copyrightImages' ? (
        <div className="space-y-4">
          {copyrightGroups.map((g) => (
            <CopyrightImageCard key={g.goldProductId} item={g} onResolved={settle} />
          ))}
        </div>
      ) : tab === 'categories' ? (
        <div className="space-y-4">
          {conflicts.map((c) => (
            <CategoryConflictCard key={c.goldProductId} conflict={c} categories={categories ?? []} onResolved={settle} />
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
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {brandRows.map((s) => (
            <SilverReviewCard key={s.id} product={s} categories={categories ?? []} onReviewed={settle} />
          ))}
        </div>
      )}
      {!isNewTab && activeTotal ? (
        <div className="mt-6 pb-10">
          <Pagination page={page[queueTab]} pageSize={QUEUE_PAGE_SIZE} total={activeTotal} onChange={goToPage} />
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

export default ToReviewPage;
