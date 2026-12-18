'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useLocale, useTranslations } from 'next-intl';

import type { IProductPackRef } from '@smetka/shared-types';

import { Link } from '@/i18n/navigation';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IPackContentsListProps } from './pack-contents-list.types';

// the product page's "What's in the pack/set" (each line linked to its own
// product page, with its brand, when it has one) and "Also in these packs"
// (the packs and sets holding this product)
export const PackContentsList = ({ items, setKind, inPacks, sectionClassName, labelClassName }: IPackContentsListProps) => {
  const t = useTranslations('ProductPage');
  const localName = useLocalName();

  const locale = useLocale();
  const lines = (items ?? []).map((it) => ({
    ...it,
    cents: it.unitPrice == null ? undefined : Math.round(it.unitPrice * 100) * it.quantity,
  }));
  const count = lines.reduce((n, it) => n + it.quantity, 0);
  const priced = lines.reduce((n, it) => n + (it.cents === undefined ? 0 : it.quantity), 0);
  const totalCents = lines.reduce((n, it) => n + (it.cents ?? 0), 0);
  const isSet = Boolean(setKind);

  const nameOf = (p: IProductPackRef) => localName({ mk: p.name, en: p.nameEn });
  const productRow = (p: IProductPackRef) => (
    <>
      <ProductPhotoButton imageUrl={p.imageUrl} name={nameOf(p)} productId={p.id} className="size-12" />
      <span className="min-w-0 flex-1">
        {p.brand ? (
          <Link
            href={`/brands/${p.brand.id}`}
            className="-my-1 flex items-center gap-1.5 py-1 text-xs text-slate hover:text-teal"
          >
            {p.brand.logoUrl ? (
              <span className={`flex size-5 shrink-0 items-center justify-center rounded-chip p-0.5 ${logoPlateClass(p.brand.logoOnDark)}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- API-served logos, no next/image loader */}
                <img src={resolveAssetUrl(p.brand.logoUrl)} alt="" className="max-h-full max-w-full object-contain" />
              </span>
            ) : null}
            <span className="truncate">{localName({ mk: p.brand.name, en: p.brand.nameEn })}</span>
          </Link>
        ) : null}
        <Link href={`/products/${p.id}`} className="-my-1 block py-1 text-sm text-foreground hover:text-teal hover:underline">
          {nameOf(p)}
        </Link>
      </span>
      <ProductActions details={p} goldProductId={p.id} name={nameOf(p)} />
    </>
  );

  return (
    <>
      {lines.length ? (
        <div id="pack-contents" className={`${sectionClassName} scroll-mt-24`}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={labelClassName}>{isSet ? t('setContents') : t('packContents')}</h2>
            <span className="text-xs text-slate">{isSet ? t('setCount', { count }) : t('packCount', { count })}</span>
          </div>
          <ul className="divide-y divide-line">
            {lines.map((it, i) => (
              <li key={`${i}-${it.label}`} className="flex items-center gap-3 py-2">
                {it.product ? (
                  productRow(it.product)
                ) : (
                  <>
                    <ProductPhotoButton name={it.label} className="size-12" />
                    <span className="min-w-0 flex-1 text-sm text-ink-2">{it.label}</span>
                  </>
                )}
                <span className="shrink-0 text-right text-sm tabular-nums">
                  {it.cents === undefined ? (
                    <span className="text-slate">
                      {it.quantity > 1 ? `${it.quantity} × ` : null}
                      <span aria-hidden>—</span>
                      <span className="sr-only">{t('packNoPrice')}</span>
                    </span>
                  ) : (
                    <>
                      <span className="block font-semibold text-foreground">{formatDenars(it.cents / 100, locale)}</span>
                      {it.quantity > 1 && it.unitPrice !== undefined ? (
                        <span className="block text-xs text-slate">
                          {it.quantity} × {formatDenars(it.unitPrice, locale)}
                        </span>
                      ) : null}
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <div className="border-t border-line pt-3">
            {priced > 0 ? (
              <>
                <div className="flex items-baseline justify-between gap-3 font-semibold text-foreground">
                  <span>{priced === count ? t('packTotal') : t('packSubtotal', { priced, count })}</span>
                  <span className="shrink-0 text-lg text-teal tabular-nums">{formatDenars(totalCents / 100, locale)}</span>
                </div>
                <p className="mt-1 text-xs text-slate">{t('packPriceBasis')}</p>
              </>
            ) : (
              <p className="text-sm text-slate">{t('packNoPrices')}</p>
            )}
          </div>
        </div>
      ) : null}
      {inPacks?.length ? (
        <div className={sectionClassName}>
          <h2 className={labelClassName}>{t('inPacks')}</h2>
          <ul className="divide-y divide-line">
            {inPacks.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                {productRow(p)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
};
