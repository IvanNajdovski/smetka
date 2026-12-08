'use client';

import { useTranslations } from 'next-intl';
import { Squares2X2Icon, QueueListIcon } from '@heroicons/react/20/solid';

import { PRODUCT_VIEW_MODES, ProductViewModeEnum } from './view-mode-toggle.constants';
import type { IViewModeToggleProps } from './view-mode-toggle.types';

// "By category | All" as two icon buttons (the name is the tooltip and the
// accessible name), pushed to the far right of its row: a row per category,
// or every product in one grid with the category chips as filters. Used by
// /products, My products and the brand page.
export const ViewModeToggle = ({ value, onChange, className = '' }: IViewModeToggleProps) => {
  const t = useTranslations('ViewModeToggle');

  return (
    <div role="radiogroup" aria-label={t('label')} className={`ml-auto inline-flex shrink-0 rounded-control border border-line bg-surface p-0.5 ${className}`}>
      {PRODUCT_VIEW_MODES.map((mode) => {
        const Icon = mode === ProductViewModeEnum.Categories ? QueueListIcon : Squares2X2Icon;
        const isOn = value === mode;
        const name = mode === ProductViewModeEnum.Categories ? t('byCategory') : t('all');
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={isOn}
            aria-label={name}
            title={name}
            onClick={() => onChange(mode)}
            className={`inline-flex size-8 items-center justify-center rounded-control transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
              isOn ? 'bg-teal text-paper' : 'text-ink-2 hover:text-teal'
            }`}
          >
            <Icon aria-hidden className="size-4" />
          </button>
        );
      })}
    </div>
  );
};
