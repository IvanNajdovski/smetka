'use client';

import { useMemo, useState } from 'react';

import {
  useCatalogCategoriesQuery,
  useCategoryConflictsQuery,
  useEnglishNameReviewsQuery,
  useHeldGoldQuery,
  useImageSuggestionsQuery,
  useListingChecksQuery,
  useProductNameReviewsQuery,
  useReviewQueueCountsQuery,
  useSilverReviewSampleQuery,
  useSizeReviewsQuery,
} from '@/api/queries/admin/admin.queries';

import { SilverReviewModeEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { CategoryConflictCard } from '@/components/cards/category-conflict-card/category-conflict-card.component';
import { HeldGoldCard } from '@/components/cards/held-gold-card/held-gold-card.component';
import { ImageSuggestionCard } from '@/components/cards/image-suggestion-card/image-suggestion-card.component';
import { ListingCheckCard } from '@/components/cards/listing-check-card/listing-check-card.component';
import { EnglishNameCard } from '@/components/cards/english-name-card/english-name-card.component';
import { ProductNameCard } from '@/components/cards/product-name-card/product-name-card.component';
import { SizeReviewCard } from '@/components/cards/size-review-card/size-review-card.component';
import { SilverReviewCard } from '@/components/cards/silver-review-card/silver-review-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';

import { QUEUE_PAGE_SIZE, QUEUE_TABS } from './to-review.constants';
import type { TQueueTab } from './to-review.constants';

// Everything services/ingest left for a person, one queue per tab with its
// count. A page is drawn once and settled items drop out locally; "Refresh"
// draws the same page again (settled ones are gone server-side), "Skip
// page" moves on past items you'd rather leave for later.
const ToReviewPage = () => {
  const [tab, setTab] = useState<TQueueTab>('listings');
  const [page, setPage] = useState<Record<TQueueTab, number>>({
    listings: 0,
    heldGold: 0,
    images: 0,
    categories: 0,
    sizes: 0,
    names: 0,
    englishNames: 0,
    brands: 0,
  });
  const [done, setDone] = useState<Set<string>>(new Set());

  const { data: counts } = useReviewQueueCountsQuery();
  const { data: categories } = useCatalogCategoriesQuery();
  const listingsQuery = useListingChecksQuery(page.listings, QUEUE_PAGE_SIZE);
  const heldGoldQuery = useHeldGoldQuery(page.heldGold, QUEUE_PAGE_SIZE);
  const imagesQuery = useImageSuggestionsQuery(page.images, QUEUE_PAGE_SIZE);
  const conflictsQuery = useCategoryConflictsQuery(page.categories, QUEUE_PAGE_SIZE);
  const sizesQuery = useSizeReviewsQuery(page.sizes, QUEUE_PAGE_SIZE);
  const productNamesQuery = useProductNameReviewsQuery(page.names, QUEUE_PAGE_SIZE);
  const namesQuery = useEnglishNameReviewsQuery(page.englishNames, QUEUE_PAGE_SIZE);
  const brandsQuery = useSilverReviewSampleQuery(SilverReviewModeEnum.UndeterminedBrand);

  const listings = useMemo(
    () => (listingsQuery.data ?? []).filter((l) => !done.has(l.listing.silverProductId)),
    [listingsQuery.data, done],
  );
  const heldGold = heldGoldQuery.data ?? [];
  const imageGroups = useMemo(
    () => (imagesQuery.data ?? []).filter((g) => !done.has(g.goldProductId)),
    [imagesQuery.data, done],
  );
  const conflicts = useMemo(
    () => (conflictsQuery.data ?? []).filter((c) => !done.has(c.goldProductId)),
    [conflictsQuery.data, done],
  );
  const sizes = useMemo(
    () => (sizesQuery.data ?? []).filter((s) => !done.has(s.goldProductId)),
    [sizesQuery.data, done],
  );
  const productNames = useMemo(
    () => (productNamesQuery.data ?? []).filter((n) => !done.has(n.id)),
    [productNamesQuery.data, done],
  );
  const names = useMemo(() => (namesQuery.data ?? []).filter((n) => !done.has(n.id)), [namesQuery.data, done]);
  const brandRows = useMemo(() => (brandsQuery.data ?? []).filter((s) => !done.has(s.id)), [brandsQuery.data, done]);
  const activeQuery = {
    listings: listingsQuery,
    heldGold: heldGoldQuery,
    images: imagesQuery,
    categories: conflictsQuery,
    sizes: sizesQuery,
    names: productNamesQuery,
    englishNames: namesQuery,
    brands: brandsQuery,
  }[tab];
  const activeHint = QUEUE_TABS.find((t) => t.tab === tab)?.hint;
  const activeCount = {
    listings: listings.length,
    heldGold: heldGold.length,
    images: imageGroups.length,
    categories: conflicts.length,
    sizes: sizes.length,
    names: productNames.length,
    englishNames: names.length,
    brands: brandRows.length,
  }[tab];

  const settle = (id: string) => setDone((prev) => new Set(prev).add(id));
  const skipPage = () => setPage((prev) => ({ ...prev, [tab]: prev[tab] + 1 }));

  const pillClass = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition-colors ${
      active ? 'border-foreground bg-foreground text-background' : 'border-line text-foreground hover:border-ink-2/40'
    }`;

  return (
    <AdminShell title="To review" wide>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">To review</h1>
        <p className="mt-1 text-sm text-slate">
          Decisions the pipeline left for a person. Each item disappears once you settle it.
        </p>
      </div>

      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Queue">
          {QUEUE_TABS.map((t) => (
            <button key={t.tab} type="button" className={pillClass(tab === t.tab)} onClick={() => setTab(t.tab)}>
              {t.label}
              {counts ? ` · ${(counts[t.tab] ?? 0).toLocaleString()}` : ''}
            </button>
          ))}
          <span className="ml-auto flex gap-2">
            <ActionButton variant="neutral" onClick={() => activeQuery.refetch()} loading={activeQuery.isFetching}>
              Refresh
            </ActionButton>
            {tab !== 'brands' ? (
              <ActionButton variant="neutral" onClick={skipPage}>
                Skip page
              </ActionButton>
            ) : null}
          </span>
        </div>
        <p className="text-sm text-slate">
          {activeHint}
          {tab !== 'brands' && page[tab] > 0 ? (
            <button
              type="button"
              onClick={() => setPage((prev) => ({ ...prev, [tab]: 0 }))}
              className="ml-2 underline hover:text-foreground"
            >
              back to the first page
            </button>
          ) : null}
        </p>
      </div>

      {activeQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : activeCount === 0 ? (
        <p className="text-sm text-slate">Nothing left on this page — refresh or skip to the next.</p>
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
    </AdminShell>
  );
};

export default ToReviewPage;
