'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

interface IProps {
  onEnd: () => Promise<void>;
  onKeep: () => void;
}
// "End this shopping?": what the banner's ✕ and Shopping's Cancel ask, in
// place (no system dialogs). `onEnd` rejects when it couldn't be ended.
export const EndShoppingCard = ({ onEnd, onKeep }: IProps) => {
  const t = useTranslations('Shop');
  const [isEnding, setIsEnding] = useState(false);
  const [isFailed, setIsFailed] = useState(false);

  const end = async () => {
    setIsEnding(true);
    setIsFailed(false);
    try {
      await onEnd();
    } catch {
      setIsFailed(true);
      setIsEnding(false);
    }
  };

  return (
    <div role="alertdialog" aria-label={t('endQuestion')} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <div>
        <p className="font-semibold text-foreground">{t('endQuestion')}</p>
        <p className="mt-0.5 text-sm text-slate">{t('endHint')}</p>
        {isFailed ? (
          <p role="alert" className="mt-1 text-sm text-danger">
            {t('cancelFailed')}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          autoFocus
          disabled={isEnding}
          onClick={onKeep}
          className="rounded-control border border-line px-4 py-2.5 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal disabled:opacity-50"
        >
          {t('endNo')}
        </button>
        <button
          type="button"
          disabled={isEnding}
          onClick={() => void end()}
          className="rounded-control border border-danger px-4 py-2.5 text-sm font-medium text-danger hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-danger disabled:opacity-50"
        >
          {t('endYes')}
        </button>
      </div>
    </div>
  );
};
