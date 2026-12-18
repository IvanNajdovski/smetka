'use client';

import type { IListPreferences } from '@smetka/shared-types';
import { listAccent, listIcon } from '@smetka/api-client';
import { ListSettings } from '@/components/lists/list-book/list-book';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle, Field, Input, Label } from '@headlessui/react';

import type { IRenameListModalProps } from './rename-list-modal.types';

const LIST_NAME_MAX = 60;

// a shopping list's name, renaming one or naming a new one (`isNew`):
// the field opens filled and selected
export const RenameListModal = ({ config, onClose }: IRenameListModalProps) => {
  const t = useTranslations('ShoppingList');
  const [name, setName] = useState(config.name);
  const [customName, setCustomName] = useState(false);
  const labels = useTranslations('ListBook');
  const [prefs, setPrefs] = useState<IListPreferences>({
    icon: listIcon(config.preferences ?? {}),
    accent: config.preferences?.accent,
    budget: config.preferences?.budget,
    pinned: config.preferences?.pinned,
    archived: config.preferences?.archived,
    forKids: config.preferences?.forKids ?? false,
    preferredChainId: config.preferences?.preferredChainId ?? null,
  });
  const trimmed = name.trim();
  const canSave = !!trimmed && (!config.requireMarket || !!prefs.preferredChainId);

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0"
      />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="overflow-hidden w-full max-w-lg rounded-t-3xl border border-line bg-surface shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-3xl"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!canSave) return;
              config.onSave(trimmed, { ...prefs, icon: prefs.icon?.trim() || '🛒' });
              onClose();
            }}
            className="flex max-h-[92dvh] flex-col"
          >
            <DialogTitle className="border-b border-line px-5 py-4 text-lg font-semibold tracking-tight">
              {config.isNew ? t('newListTitle') : labels('edit')}
            </DialogTitle>
            <div className="space-y-5 overflow-y-auto p-5">
              <Field
                className="flex items-center gap-3 rounded-2xl border border-line p-3"
                style={{ backgroundColor: listAccent(prefs) + '0d', borderLeft: '4px solid ' + listAccent(prefs) }}
              >
                <span
                  aria-hidden
                  className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl text-3xl"
                  style={{ backgroundColor: listAccent(prefs) + '22' }}
                >
                  {listIcon(prefs)}
                </span>
                <div className="min-w-0 flex-1">
                  <Label className="text-sm font-medium text-foreground">{t('listName')}</Label>
                  <Input
                    autoFocus
                    value={name}
                    maxLength={LIST_NAME_MAX}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      setCustomName(true);
                      setName(e.target.value);
                    }}
                    className="block w-full border-b border-line bg-transparent py-1 text-lg font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-teal"
                  />
                </div>
              </Field>
              <ListSettings
                isTrip={!!config.preferences && 'tripSources' in config.preferences && !!config.preferences.tripSources}
                requireMarket={config.requireMarket}
                onTemplate={
                  config.isNew
                    ? (suggestion) => {
                        if (!customName || !name.trim()) setName(suggestion);
                      }
                    : undefined
                }
                value={prefs}
                onChange={(p, storeName) => {
                  if (config.requireMarket && !customName && storeName) setName(storeName.slice(0, LIST_NAME_MAX));
                  setPrefs(p);
                }}
              />
            </div>
            <div className="flex justify-end gap-3 border-t border-line px-5 py-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={!canSave}
                className="min-w-32 rounded-xl bg-teal px-5 py-3 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {config.isNew ? t('create') : t('save')}
              </button>
            </div>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  );
};
