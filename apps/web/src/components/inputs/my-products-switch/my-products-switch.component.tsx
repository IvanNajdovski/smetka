'use client';

import { useTranslations } from 'next-intl';

import { AlertSwitch } from '@/components/inputs/alert-switch/alert-switch.component';

import type { IMyProductsSwitchProps } from './my-products-switch.types';

// a scan's one switch for My products: all of its matched products or none
export const MyProductsSwitch = ({ pickedCount, productCount, onToggleAll }: IMyProductsSwitchProps) => {
  const t = useTranslations('Receipts');

  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-foreground">{t('addToMine')}</p>
        <p className="mt-0.5 text-xs text-slate">
          {pickedCount > 0 && pickedCount < productCount ? `${t('addToMineSome', { picked: pickedCount, count: productCount })} ` : ''}
          {t('addToMineHint')}
        </p>
      </div>
      <AlertSwitch label={t('addToMine')} checked={pickedCount > 0} onChange={onToggleAll} />
    </div>
  );
};
