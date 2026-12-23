'use client';

import { ArrowPathIcon, CheckCircleIcon, ExclamationTriangleIcon, SignalSlashIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useOnline } from '@/hooks/use-online/use-online.hook';

import type { ISaveStatusIconProps } from './save-status-icon.types';

// Whether the account's lists are saved, as one icon (signed in only):
// a tick when saved, turning arrows while saving, a warning that retries
// when saving failed, and offline a crossed-out signal: edits wait in this
// browser and are sent once it's back online. The name is in the tooltip and for screen readers.
export const SaveStatusIcon = ({ className = '', isProblemOnly = false }: ISaveStatusIconProps) => {
  const t = useTranslations('ShoppingList');
  const { isSaved, saveState, retrySave } = useShoppingList();
  const isOnline = useOnline();
  if (!isSaved) return null;
  const box = `flex size-10 shrink-0 items-center justify-center rounded-control ${className}`;
  if (!isOnline) {
    return (
      <span role="status" title={t('offline')} className={`${box} text-amber`}>
        <SignalSlashIcon aria-hidden className="size-5" />
        <span className="sr-only">{t('offline')}</span>
      </span>
    );
  }
  if (saveState === 'retry') {
    return (
      <button
        type="button"
        onClick={retrySave}
        title={`${t('saveFailed')} ${t('retrySave')}`}
        aria-label={`${t('saveFailed')} ${t('retrySave')}`}
        className={`${box} text-danger hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-teal`}
      >
        <ExclamationTriangleIcon aria-hidden className="size-5" />
      </button>
    );
  }
  const isSaving = saveState === 'saving' || saveState === 'memory';
  if (isProblemOnly && saveState !== 'memory') return null;
  const label = saveState === 'memory' ? t('memoryOnly') : isSaving ? t('saving') : t('saved');
  return (
    <span role="status" title={label} className={`${box} ${isSaving ? 'text-slate' : 'text-teal'}`}>
      {isSaving ? <ArrowPathIcon aria-hidden className="size-5 animate-spin motion-reduce:animate-none" /> : <CheckCircleIcon aria-hidden className="size-5" />}
      <span className="sr-only">{label}</span>
    </span>
  );
};
