'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useLocale, useTranslations } from 'next-intl';
import { isWeighed, kgUnit, quantityLabel } from '@smetka/api-client';
import type { IShopPlanItem } from '@smetka/shared-types';
import { Disclosure, DisclosureButton, DisclosurePanel, Field, Label, Switch } from '@headlessui/react';
import { ArrowTopRightOnSquareIcon, ChevronDownIcon, MapPinIcon } from '@heroicons/react/20/solid';
import { PhotoIcon } from '@heroicons/react/24/outline';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { directionsUrl } from './shop-plan-store-card.helpers';
import type { IShopPlanStoreCardProps } from './shop-plan-store-card.types';

// one stop of the shopping list's plan as an accordion, closed at first: number,
// chain, address, items and subtotal; open, how far, directions and what
// to buy there at what price
export const ShopPlanStoreCard = ({
  store,
  planStore,
  position,
  productCount,
  isClosest,
  closestNote,
  onToggleClosest,
}: IShopPlanStoreCardProps) => {
  const locale = useLocale();
  const t = useTranslations('ShopPlan');
  const localName = useLocalName();

  // "2 ×" before a piece's price, "300 g ×" before a price per kg
  const quantityOf = (item: IShopPlanItem) => {
    const line = { qty: item.quantity ?? 1, byWeight: item.byWeight };
    return isWeighed(line) ? `${quantityLabel(line, locale)} ×` : quantityLabel(line, locale);
  };
  const priceOf = (item: IShopPlanItem) =>
    item.price === undefined ? '—' : `${formatDenars(item.price, locale)}${item.byWeight ? `/${kgUnit(locale)}` : ''}`;

  const closest = planStore.closest;
  const closestKm = closest?.distanceKm;
  const address = [store.address ?? store.name, store.town].filter(Boolean).join(', ');
  const hasPin = store.lat !== undefined && store.lng !== undefined;
  const where =
    store.distanceKm !== undefined
      ? t('kmAway', { km: store.distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })
      : store.town
        ? t('inTownNoSpot', { town: store.town })
        : t('noSpot');

  return (
    <Disclosure
      as="article"
      id={`shop-stop-${store.storeId}`}
      className="scroll-mt-4 rounded-card border border-line bg-surface"
    >
      <DisclosureButton className="group flex w-full items-center gap-3 rounded-card p-3 text-left hover:bg-background focus-visible:outline-2 focus-visible:outline-teal">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-chip bg-teal text-xs font-semibold text-paper">
          {position}
        </span>
        <span
          className={`flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-control ${logoPlateClass(store.chain.logoOnDark)}`}
        >
          {store.chain.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={resolveThumbUrl(store.chain.logoUrl)} alt={store.chain.name} className="max-h-7 max-w-8 object-contain" />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          {/* the logo says which chain; the name only when it adds to it */}
          {!store.chain.logoUrl || store.name !== store.chain.name ? (
            <span className="block truncate text-sm font-semibold text-foreground">{store.name}</span>
          ) : null}
          <span className="block truncate text-xs text-slate">{address}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm font-semibold tabular-nums text-foreground">
            {formatDenars(store.subtotal, locale)}
          </span>
          <span className="block text-xs text-slate">{t('items', { count: store.items.length })}</span>
        </span>
        <ChevronDownIcon
          aria-hidden
          className="size-5 shrink-0 text-slate transition-transform group-data-open:rotate-180"
        />
      </DisclosureButton>
      {/* the chain's nearest store instead, with what it costs */}
      <Field className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-2 text-xs">
        {closest ? (
          <>
            <Switch
              checked={isClosest}
              onChange={onToggleClosest}
              className="group relative inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-line transition-colors focus-visible:outline-2 focus-visible:outline-teal data-checked:bg-teal"
            >
              <span className="size-4 translate-x-0.5 rounded-full bg-surface shadow transition-transform group-data-checked:translate-x-[18px]" />
            </Switch>
            <Label className="cursor-pointer font-medium text-foreground">{t('closestStore')}</Label>
            {isClosest ? <span className="text-slate">{t('insteadOf')}</span> : null}
            <span className="text-slate">
              {isClosest ? planStore.name : closest.name}
              {closestKm !== undefined && !isClosest
                ? ` · ${closestKm.toLocaleString(locale, { maximumFractionDigits: 1 })} km`
                : ''}
              {closestNote ? ` · ${closestNote}` : ''}
            </span>
          </>
        ) : (
          <span className="text-slate">{t('alreadyClosest', { chain: planStore.chain.name })}</span>
        )}
      </Field>
      <DisclosurePanel className="border-t border-line">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pt-2 text-xs text-ink-2">
          <span className="inline-flex items-center gap-1">
            <MapPinIcon aria-hidden className="size-3.5 text-slate" />
            {where}
          </span>
          {hasPin ? (
            <a
              href={directionsUrl(store.lat as number, store.lng as number)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-teal hover:underline"
            >
              {t('directions')}
              <ArrowTopRightOnSquareIcon aria-hidden className="size-3" />
            </a>
          ) : null}
          <span className="text-slate">
            {t('hasOf', { found: String(store.foundCount), total: String(productCount) })}
          </span>
        </p>
        <ul className="divide-y divide-line">
          {store.items.map((item) => (
            <li key={item.goldProductId} className="flex items-center">
              <div className="min-w-0 flex-1">
                {item.released === false ? (
                  // not on the site yet: no product page to open
                  <div className="flex items-center gap-3 px-3 py-2">
                    <div className="size-9 shrink-0 overflow-hidden rounded-control bg-photo">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolveThumbUrl(item.imageUrl)}
                          alt=""
                          className="size-full object-contain mix-blend-multiply"
                        />
                      ) : (
                        <PhotoIcon aria-hidden className="size-full p-2 text-slate" />
                      )}
                    </div>
                    <p className="line-clamp-2 min-w-0 flex-1 text-sm text-foreground">
                      {localName({ mk: item.name, en: item.nameEn })}
                    </p>
                    <div className="shrink-0 text-right text-sm">
                      {item.regularPrice ? (
                        <span className="mr-1.5 text-xs text-slate line-through">
                          {formatDenars(item.regularPrice, locale)}
                        </span>
                      ) : null}
                      {quantityOf(item) ? (
                        <span className="mr-1 text-xs text-slate tabular-nums">{quantityOf(item)}</span>
                      ) : null}
                      <span className={item.regularPrice ? 'font-medium text-teal' : 'text-foreground'}>
                        {priceOf(item)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <Link
                    href={`/products/${item.goldProductId}`}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-background focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal"
                  >
                    <div className="size-9 shrink-0 overflow-hidden rounded-control bg-photo">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolveThumbUrl(item.imageUrl)}
                          alt=""
                          className="size-full object-contain mix-blend-multiply"
                        />
                      ) : (
                        <PhotoIcon aria-hidden className="size-full p-2 text-slate" />
                      )}
                    </div>
                    <p className="line-clamp-2 min-w-0 flex-1 text-sm text-foreground">
                      {localName({ mk: item.name, en: item.nameEn })}
                    </p>
                    <div className="shrink-0 text-right text-sm">
                      {item.regularPrice ? (
                        <span className="mr-1.5 text-xs text-slate line-through">
                          {formatDenars(item.regularPrice, locale)}
                        </span>
                      ) : null}
                      {quantityOf(item) ? (
                        <span className="mr-1 text-xs text-slate tabular-nums">{quantityOf(item)}</span>
                      ) : null}
                      <span className={item.regularPrice ? 'font-medium text-teal' : 'text-foreground'}>
                        {priceOf(item)}
                      </span>
                    </div>
                  </Link>
                )}
              </div>
              <ProductActions details={item} goldProductId={item.goldProductId} name={localName({ mk: item.name, en: item.nameEn })} />
            </li>
          ))}
        </ul>
      </DisclosurePanel>
    </Disclosure>
  );
};
