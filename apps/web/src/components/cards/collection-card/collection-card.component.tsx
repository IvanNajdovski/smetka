'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { formatShortDay } from '@/utils/helpers/date.helpers';
import { formatCount, formatDenars } from '@/utils/helpers/price.helpers';

import { CollectionIcon } from '@/components/icons/collection-icon/collection-icon.component';

import type { ICollectionCardProps } from './collection-card.types';

// one seasonal collection as a tile: three of its products' photos, its icon,
// name and one line, then how many products, until when (or when it's back)
// and the lowest price today. The whole tile links to the collection
export const CollectionCard = ({ collection }: ICollectionCardProps) => {
  const t = useTranslations('Collections');
  const locale = useLocale();
  const localName = useLocalName();
  const name = localName(collection.name);
  const when = collection.active
    ? collection.endsOn
      ? t('until', { day: formatShortDay(collection.endsOn, locale) })
      : undefined
    : collection.startsOn
      ? t('backOn', { day: formatShortDay(collection.startsOn, locale) })
      : undefined;

  return (
    <Link
      href={`/collections/${collection.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface text-foreground transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      <div className="grid grid-cols-3 gap-1 bg-photo p-3 pb-0">
        {[0, 1, 2].map((i) => (
          <span key={i} className="aspect-square overflow-hidden">
            {collection.previewImages[i] ? (
              // eslint-disable-next-line @next/next/no-img-element -- R2 images, no next/image loader
              <img src={resolveThumbUrl(collection.previewImages[i])} alt="" loading="lazy" className="size-full object-contain mix-blend-multiply" />
            ) : null}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-1 flex-col border-t-4 border-teal p-4">
        <div className="flex items-center gap-2">
          <CollectionIcon slug={collection.slug} className="size-5 shrink-0 text-teal" />
          <h3 className="text-lg font-semibold leading-snug group-hover:underline">{name}</h3>
        </div>
        <p className="mt-1 text-sm text-slate">{localName(collection.tagline)}</p>
        <p className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-3 text-sm">
          <span className="text-slate">
            {t('products', { count: collection.total, countText: formatCount(collection.total, locale) })}
            {when ? ` · ${when}` : null}
          </span>
          {collection.minPrice !== undefined ? (
            <span className="font-semibold">{t('fromPrice', { price: formatDenars(collection.minPrice, locale) })}</span>
          ) : null}
        </p>
      </div>
    </Link>
  );
};
