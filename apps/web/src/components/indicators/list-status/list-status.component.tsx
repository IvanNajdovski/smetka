'use client';

import { useTranslations } from 'next-intl';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

export const ListStatus = () => {
  const t = useTranslations('ShoppingList');
  const { isSaved, saveState, retrySave, undoRemoval, lists, conflictId, resolveConflict } = useShoppingList();
  const conflict = lists.find((list) => list.id === conflictId);
  const action = 'rounded-control px-2 py-1 font-semibold text-teal underline underline-offset-2';
  if (!isSaved && !undoRemoval) return null;
  return (
    <div role="status" className="my-2 flex flex-wrap items-center gap-1 text-sm text-slate">
      {isSaved && saveState === 'saved' && <span>{t('saved')}</span>}
      {saveState === 'saving' && <span>{t('saving')}</span>}
      {saveState === 'memory' && <span>{t('memoryOnly')}</span>}
      {saveState === 'retry' && (
        <>
          <span className="text-danger">{t('saveFailed')}</span>
          <button type="button" className={action} onClick={retrySave}>
            {t('retrySave')}
          </button>
        </>
      )}
      {conflict && (
        <>
          <span className="text-foreground">{t(saveState === 'full' ? 'mergeFull' : 'conflict', { name: conflict.name })}</span>
          {saveState !== 'full' && (
            <button type="button" className={action} onClick={() => resolveConflict(true)}>
              {t('keepMine')}
            </button>
          )}
          <button type="button" className={action} onClick={() => resolveConflict(false)}>
            {t('useServer')}
          </button>
        </>
      )}
      {undoRemoval && (
        <button type="button" className={action} onClick={undoRemoval}>
          {t('undoRemoval')}
        </button>
      )}
    </div>
  );
};
