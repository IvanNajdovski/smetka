'use client';

import Link from 'next/link';

import { blockerLabel, listingFacts } from '@/components/cards/listing-check-card/listing-check-card.helpers';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';

import type { IHeldGoldCardProps } from './held-gold-card.types';

// A new gold product release_gold.py is holding back, with the reasons and
// its listings. Nothing to settle here: fix the reasons (image, names,
// listings) on its Gold page (the name links there) or the Listings tab,
// and the next daily run releases it.
export const HeldGoldCard = ({ item }: IHeldGoldCardProps) => (
  <div className="rounded-lg border border-line bg-surface p-4 text-sm">
    <div className="flex gap-3">
      {item.imageUrl ? (
        <span className="h-14 w-14 shrink-0 rounded-control bg-photo">
          {/* eslint-disable-next-line @next/next/no-img-element -- external/uploaded URLs, not a static asset */}
          <img
            src={resolveThumbUrl(item.imageUrl)}
            alt={item.goldName}
            className="h-full w-full rounded-control object-contain mix-blend-multiply"
          />
        </span>
      ) : null}
      <div className="min-w-0">
        <Link href={`/gold/${item.goldProductId}`} className="font-medium text-foreground hover:text-teal hover:underline">
          {item.goldName}
        </Link>
        {item.goldNameEn ? <div className="text-xs text-slate">{item.goldNameEn}</div> : null}
        <p className="mt-1 text-xs text-amber">
          {item.blockers.length > 0 ? item.blockers.map(blockerLabel).join(' · ') : 'not checked yet'}
        </p>
      </div>
    </div>
    <ul className="mt-3 space-y-1 text-xs">
      {item.members.map((m) => (
        <li key={m.silverProductId} className="grid grid-cols-[4.5rem_1fr_auto] gap-2">
          <span className="font-mono uppercase text-slate">{m.chainSlug}</span>
          <span className="text-ink-2">{m.rawString}</span>
          <span className="text-right text-slate">{listingFacts(m)}</span>
        </li>
      ))}
    </ul>
  </div>
);
