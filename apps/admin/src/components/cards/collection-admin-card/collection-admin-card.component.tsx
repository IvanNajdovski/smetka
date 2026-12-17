import Link from 'next/link';

import { SITE_URL } from '@/utils/constants/site.constants';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';

import type { ICollectionAdminCardProps } from './collection-admin-card.types';

// One seasonal collection on Admin > Collections: its season, how many
// products it shows today, the corrections made by hand, and links to its
// products here and its page on the site.
export const CollectionAdminCard = ({ collection }: ICollectionAdminCardProps) => (
  <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 text-sm">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="font-medium text-foreground">{collection.name.en}</div>
        <div className="text-slate">{collection.name.mk}</div>
      </div>
      {collection.active ? (
        <span className="rounded-chip bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal">in season</span>
      ) : (
        <span className="rounded-chip bg-background px-2 py-0.5 text-xs text-slate">off season</span>
      )}
    </div>
    <div className="flex gap-1">
      {collection.previewImages.map((url) => (
        // eslint-disable-next-line @next/next/no-img-element -- R2 images
        <img key={url} src={resolveThumbUrl(url)} alt="" className="size-14 rounded-control bg-photo object-contain mix-blend-multiply" />
      ))}
    </div>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
      <dt className="text-slate">{collection.active ? 'Season' : 'Next season'}</dt>
      <dd>
        {collection.season ? `${collection.season.en}: ` : ''}
        {collection.startsOn} → {collection.endsOn}
      </dd>
      <dt className="text-slate">On the site today</dt>
      <dd>{collection.total} products</dd>
      <dt className="text-slate">Added / taken out</dt>
      <dd>
        {collection.added} / {collection.removed}
      </dd>
      <dt className="text-slate">Header link</dt>
      <dd>{collection.header ? 'yes, while in season' : 'no'}</dd>
    </dl>
    <div className="mt-auto flex gap-3">
      <Link href={`/collections/${collection.slug}`} className="font-medium text-teal hover:underline">
        Products
      </Link>
      <a href={`${SITE_URL}/collections/${collection.slug}`} target="_blank" rel="noreferrer" className="text-slate hover:text-foreground">
        Public page ↗
      </a>
    </div>
  </div>
);
