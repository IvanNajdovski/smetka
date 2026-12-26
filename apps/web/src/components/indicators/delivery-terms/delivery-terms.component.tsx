'use client';

import { useLocale, useTranslations } from 'next-intl';

import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IDeliveryTermsProps } from './delivery-terms.types';

// a web shop's delivery in one line ("Delivery 160 den, free over 1.500 den ·
// 1–3 working days"); says so when we don't know the price of it
export const DeliveryTerms = ({ shop }: IDeliveryTermsProps) => {
  const t = useTranslations('OnlineShop');
  const locale = useLocale();
  const { deliveryFee: fee, freeDeliveryFrom: free, deliveryDays: days, minOrder } = shop;
  const cost =
    fee !== undefined && free !== undefined
      ? t('feeAndFree', { fee: formatDenars(fee, locale), from: formatDenars(free, locale) })
      : free !== undefined
        ? t('free', { from: formatDenars(free, locale) })
        : fee !== undefined
          ? t('fee', { fee: formatDenars(fee, locale) })
          : t('unknown');
  const parts = [cost, days ? t('days', days) : '', minOrder ? t('minOrder', { min: formatDenars(minOrder, locale) }) : ''];
  return <>{parts.filter(Boolean).join(' · ')}</>;
};
