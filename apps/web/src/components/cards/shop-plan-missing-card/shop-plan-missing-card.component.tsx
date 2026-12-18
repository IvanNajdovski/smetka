'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ChevronDownIcon } from '@heroicons/react/20/solid';
import { PhotoIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';

import type { IShopPlanMissingCardProps } from './shop-plan-missing-card.types';

// the shopping list: the products the trip's stores don't list, an accordion
// (closed at first) with each product's photo and name, like the store cards
export const ShopPlanMissingCard = ({ items, storeCount }: IShopPlanMissingCardProps) => {
  const t = useTranslations('ShopPlan');
  const localName = useLocalName();

  return (
    <Disclosure as="div" className="rounded-card border border-amber">
      <DisclosureButton className="group flex w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-teal">
        <span className="text-sm font-medium text-foreground">
          {t('notAt', { stores: storeCount, count: items.length })}
        </span>
        <ChevronDownIcon
          aria-hidden
          className="size-5 shrink-0 text-slate transition-transform group-data-open:rotate-180"
        />
      </DisclosureButton>
      <DisclosurePanel as="ul" className="divide-y divide-line border-t border-line">
        {items.map((item) => (
          <li key={item.goldProductId} className="flex items-center gap-3 px-4 py-2">
            <span className="size-9 shrink-0 overflow-hidden rounded-control bg-photo">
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
            </span>
            <span className="line-clamp-2 min-w-0 flex-1 text-sm text-foreground">
              {localName({ mk: item.name, en: item.nameEn })}
            </span>
            <ProductActions details={item} goldProductId={item.goldProductId} name={localName({ mk: item.name, en: item.nameEn })} />
          </li>
        ))}
      </DisclosurePanel>
    </Disclosure>
  );
};
