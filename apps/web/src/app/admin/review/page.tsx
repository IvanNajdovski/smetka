'use client';

import { useMemo, useState } from 'react';

import {
  useCatalogCategoriesQuery,
  useGoldReviewSampleQuery,
  useReviewCountsQuery,
  useSilverReviewSampleQuery,
} from '@/api/queries/admin/admin.queries';

import { GoldReviewModeEnum, SilverReviewModeEnum } from '@smetka/shared-types';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { GoldReviewCard } from '@/components/cards/gold-review-card/gold-review-card.component';
import { SilverReviewCard } from '@/components/cards/silver-review-card/silver-review-card.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { AdminShell } from '@/components/layouts/admin-shell/admin-shell.component';

import { GOLD_MODE_HINTS, GOLD_MODE_LABELS, REVIEW_CHAINS, SILVER_MODE_LABELS } from './review.constants';

type TLayerTab = 'gold' | 'silver';

const GOLD_MODES = Object.values(GoldReviewModeEnum);
const SILVER_MODES = Object.values(SilverReviewModeEnum);

// Spot-check samples of gold and silver products, each with the chains' raw
// listing text. A sample is drawn once; reviewing or unlinking removes items
// from the page locally rather than re-drawing it, and "New sample" draws
// another. Reviewed products never come back (quality_reviews).
const ReviewPage = () => {
  const [tab, setTab] = useState<TLayerTab>('gold');
  const [goldMode, setGoldMode] = useState<GoldReviewModeEnum>(GoldReviewModeEnum.LowConfidence);
  const [silverMode, setSilverMode] = useState<SilverReviewModeEnum>(SilverReviewModeEnum.Random);
  const [chain, setChain] = useState<string>('');
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [unlinked, setUnlinked] = useState<Set<string>>(new Set());

  const goldQuery = useGoldReviewSampleQuery(goldMode, chain || undefined);
  const silverQuery = useSilverReviewSampleQuery(silverMode, chain || undefined);
  const { data: counts } = useReviewCountsQuery();
  const { data: categories } = useCatalogCategoriesQuery();

  const goldItems = useMemo(
    () =>
      (goldQuery.data ?? [])
        .filter((g) => !hidden.has(g.id))
        .map((g) => ({ ...g, members: g.members.filter((m) => !unlinked.has(m.memberId)) })),
    [goldQuery.data, hidden, unlinked],
  );
  const silverItems = useMemo(
    () => (silverQuery.data ?? []).filter((s) => !hidden.has(s.id)),
    [silverQuery.data, hidden],
  );
  const activeQuery = tab === 'gold' ? goldQuery : silverQuery;
  const reviewedTotal = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;

  const hide = (id: string) => setHidden((prev) => new Set(prev).add(id));
  const markUnlinked = (_productId: string, memberId: string) => setUnlinked((prev) => new Set(prev).add(memberId));

  const pillClass = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition-colors ${
      active ? 'border-foreground bg-foreground text-background' : 'border-ink-2/15 text-foreground hover:border-ink-2/40'
    }`;

  return (
    <AdminShell title="Quality review">
      <div className="mb-6">
        <h1 className="text-lg font-semibold text-foreground">Quality review</h1>
        <p className="mt-1 text-sm text-slate">
          Spot-check what the pipeline made of each chain&apos;s listings. Mark products that look right, flag wrong
          ones, and unlink a row that doesn&apos;t belong in its gold product.
          {counts ? (
            <span className="ml-1">
              Reviewed so far: {reviewedTotal} ({counts.gold_ok ?? 0} gold ok, {counts.gold_wrong ?? 0} gold wrong,{' '}
              {counts.silver_ok ?? 0} silver ok, {counts.silver_wrong ?? 0} silver wrong).
            </span>
          ) : null}
        </p>
      </div>

      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Layer">
          <button type="button" className={pillClass(tab === 'gold')} onClick={() => setTab('gold')}>
            Gold products
          </button>
          <button type="button" className={pillClass(tab === 'silver')} onClick={() => setTab('silver')}>
            Silver rows
          </button>
          <select
            value={chain}
            onChange={(e) => setChain(e.target.value)}
            className="ml-auto rounded-md border border-ink-2/15 bg-surface px-2 py-1 text-sm text-foreground"
            aria-label="Chain"
          >
            <option value="">All chains</option>
            {REVIEW_CHAINS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <ActionButton variant="neutral" onClick={() => activeQuery.refetch()} loading={activeQuery.isFetching}>
            New sample
          </ActionButton>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Sample">
          {tab === 'gold'
            ? GOLD_MODES.map((m) => (
                <button key={m} type="button" className={pillClass(goldMode === m)} onClick={() => setGoldMode(m)}>
                  {GOLD_MODE_LABELS[m]}
                </button>
              ))
            : SILVER_MODES.map((m) => (
                <button key={m} type="button" className={pillClass(silverMode === m)} onClick={() => setSilverMode(m)}>
                  {SILVER_MODE_LABELS[m]}
                </button>
              ))}
        </div>
        {tab === 'gold' ? <p className="text-sm text-slate">{GOLD_MODE_HINTS[goldMode]}</p> : null}
      </div>

      {activeQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : tab === 'gold' ? (
        goldItems.length > 0 ? (
          <div className="space-y-4">
            {goldItems.map((product) => (
              <GoldReviewCard key={product.id} product={product} onReviewed={hide} onMemberUnlinked={markUnlinked} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate">Nothing left in this sample — draw a new one.</p>
        )
      ) : silverItems.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {silverItems.map((product) => (
            <SilverReviewCard key={product.id} product={product} categories={categories ?? []} onReviewed={hide} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate">Nothing left in this sample — draw a new one.</p>
      )}
    </AdminShell>
  );
};

export default ReviewPage;
