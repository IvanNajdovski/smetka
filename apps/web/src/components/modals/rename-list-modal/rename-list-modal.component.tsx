'use client';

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
  const trimmed = name.trim();

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="w-full max-w-md rounded-t-card border border-line bg-surface p-5 shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card sm:p-6"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!trimmed) return;
              if (config.isNew || trimmed !== config.name) config.onSave(trimmed);
              onClose();
            }}
            className="flex flex-col gap-5"
          >
            <DialogTitle className="text-lg font-semibold tracking-tight">{config.isNew ? t('newListTitle') : t('renameTitle')}</DialogTitle>
            <Field>
              <Label className="text-sm font-medium text-foreground">{t('listName')}</Label>
              <Input
                autoFocus
                value={name}
                maxLength={LIST_NAME_MAX}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 block w-full rounded-control border border-line bg-surface px-3 py-2 text-base text-foreground sm:text-sm focus-visible:outline-2 focus-visible:outline-teal"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={!trimmed}
                className="rounded-control bg-teal px-4 py-2 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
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
