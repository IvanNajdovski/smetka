'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';

import type { IPackContentsListProps } from './pack-contents-list.types';

// the product page's "What's in the pack" (a gift or New Year pack's lines,
// each linked to its own product page when it has one) and "Also in these
// packs" (the packs holding this product)
export const PackContentsList = ({ items, inPacks, sectionClassName, labelClassName }: IPackContentsListProps) => {
  const t = useTranslations('ProductPage');
  const localName = useLocalName();

  const count = (items ?? []).reduce((n, it) => n + it.quantity, 0);

  return (
    <>
      {items?.length ? (
        <div className={sectionClassName}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={labelClassName}>{t('packContents')}</h2>
            <span className="text-xs text-slate">{t('packCount', { count })}</span>
          </div>
          <ul className="divide-y divide-line">
            {items.map((it, i) => {
              const name = it.product ? localName({ mk: it.product.name, en: it.product.nameEn }) : it.label;
              return (
                <li key={`${i}-${it.label}`} className="flex items-center gap-3 py-2">
                  <ProductPhotoButton imageUrl={it.product?.imageUrl} name={name} productId={it.product?.id} className="size-12" />
                  <span className="min-w-0 flex-1 text-sm">
                    {it.product ? (
                      <Link href={`/products/${it.product.id}`} className="-my-1 block py-1 text-foreground hover:text-teal hover:underline">
                        {name}
                      </Link>
                    ) : (
                      <span className="text-ink-2">{it.label}</span>
                    )}
                  </span>
                  {it.quantity > 1 ? <span className="shrink-0 text-sm text-slate tabular-nums">{it.quantity} ×</span> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {inPacks?.length ? (
        <div className={sectionClassName}>
          <h2 className={labelClassName}>{t('inPacks')}</h2>
          <ul className="divide-y divide-line">
            {inPacks.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <ProductPhotoButton imageUrl={p.imageUrl} name={localName({ mk: p.name, en: p.nameEn })} productId={p.id} className="size-12" />
                <Link href={`/products/${p.id}`} className="-my-1 min-w-0 flex-1 py-1 text-sm text-foreground hover:text-teal hover:underline">
                  {localName({ mk: p.name, en: p.nameEn })}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
};
