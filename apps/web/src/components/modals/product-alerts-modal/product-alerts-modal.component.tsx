'use client';

import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { BellIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';

import { useProductAlertRulesQuery } from '@/api/queries/savings/savings.queries';
import { ProductAlertsForm } from '@/components/forms/product-alerts-form/product-alerts-form.component';

import type { IProductAlertsModalProps } from './product-alerts-modal.types';

// My products' "Alert": the product's alert settings, a bottom sheet on phones
export const ProductAlertsModal = ({ config, onClose }: IProductAlertsModalProps) => {
  const t = useTranslations('Savings');
  const settings = useProductAlertRulesQuery();
  const rule = settings.data?.rules.find((r) => r.id === config.goldProductId);

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-card border border-line bg-background text-foreground shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card"
        >
          <header className="flex shrink-0 items-center gap-3 bg-surface p-4 sm:px-6">
            <span className="rounded-card bg-teal-soft p-2 text-teal">
              <BellIcon aria-hidden className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="mb-1 text-xs text-slate">{t('alerts')}</p>
              <DialogTitle className="text-base font-semibold">{config.name}</DialogTitle>
            </div>
            <button type="button" aria-label={t('cancel')} onClick={onClose} className="rounded-full p-1 text-slate hover:bg-teal-soft">
              <XMarkIcon aria-hidden className="size-5" />
            </button>
          </header>
          {settings.isError ? (
            <p role="alert" className="px-4 py-2 text-danger sm:px-6">
              {t('error')}
            </p>
          ) : null}
          {settings.data ? (
            <ProductAlertsForm
              goldProductId={config.goldProductId}
              rule={rule}
              chains={settings.data.chains}
              onSaved={onClose}
              onCancel={onClose}
            />
          ) : null}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
