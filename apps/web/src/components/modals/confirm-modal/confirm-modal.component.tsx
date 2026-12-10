'use client';

import { useState } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';

import type { IConfirmModalProps } from './confirm-modal.types';

// the site's own confirmation (browser confirm() dialogs aren't used)
export const ConfirmModal = ({ config, onClose }: IConfirmModalProps) => {
  const [isBusy, setIsBusy] = useState(false);
  const confirm = async () => {
    setIsBusy(true);
    try {
      await config.onConfirm();
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Dialog open role="alertdialog" onClose={() => !isBusy && onClose()} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="w-full max-w-md rounded-t-card border border-line bg-surface p-5 shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card sm:p-6"
        >
          <div className="flex gap-4">
            {config.isDanger ? (
              <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-danger-soft">
                <ExclamationTriangleIcon aria-hidden className="size-5 text-danger" />
              </span>
            ) : null}
            <div className="min-w-0">
              <DialogTitle className="text-lg font-semibold tracking-tight">{config.title}</DialogTitle>
              <p className="mt-1 text-sm text-slate">{config.text}</p>
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              disabled={isBusy}
              onClick={onClose}
              className="rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-teal"
            >
              {config.cancelLabel}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void confirm()}
              className={`rounded-control px-4 py-2 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                config.isDanger ? 'bg-danger focus-visible:outline-danger' : 'bg-teal focus-visible:outline-teal'
              }`}
            >
              {config.confirmLabel}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};
