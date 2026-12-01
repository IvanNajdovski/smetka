'use client';

import { useReducer, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { CameraIcon, PhotoIcon, QrCodeIcon } from '@heroicons/react/24/outline';
import { FormBanner, Skeleton } from '@smetka/ui';
import type { IReceipt } from '@smetka/shared-types';

import { useRouter } from '@/i18n/navigation';
import {
  receiptKey,
  useReceiptQuery,
  useSaveReceiptMutation,
  useUploadReceiptMutation,
} from '@/api/queries/receipts/receipts.queries';
import * as receiptsService from '@/api/services/receipts/receipts.service';
import { useFollowManyMutation } from '@/api/queries/watchlist/watchlist.queries';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { ReceiptOcrServices } from '@/utils/services/receipt-ocr.services';

import { ReceiptSummaryCard } from '@/components/cards/receipt-summary-card/receipt-summary-card.component';
import { ReceiptLineList } from '@/components/lists/receipt-line-list/receipt-line-list.component';

import {
  CLOSE_UP_FAILED_MESSAGE,
  SAVE_FAILED_MESSAGE,
  NO_TEXT_MESSAGE,
  READ_FAILED_MESSAGE,
  STAGE_LABELS,
  UPLOAD_FAILED_MESSAGE,
} from './receipt-scan-modal.constants';
import { receiptScanReducer } from './receipt-scan-modal.helpers';
import { ReceiptScanStepEnum } from './receipt-scan-modal.types';
import type { IReceiptScanModalProps } from './receipt-scan-modal.types';

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const SECONDARY_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-control border border-line px-4 py-2.5 text-sm font-medium text-foreground hover:bg-ink-2/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

// "Scan receipt": a photo of a fiscal receipt is read in the browser (code +
// text), sent as text like the phone app does, and the result lists what
// we matched and, for the rest, the products the line could be.
// Rendered by ModalRenderer only while open (openModal(ModalTypeEnum.ReceiptScan, {})).
export const ReceiptScanModal = ({ onClose }: IReceiptScanModalProps) => {
  const upload = useUploadReceiptMutation();
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const closeUpCameraInput = useRef<HTMLInputElement>(null);
  const closeUpFileInput = useRef<HTMLInputElement>(null);
  const [state, dispatch] = useReducer(receiptScanReducer, { step: ReceiptScanStepEnum.Pick });
  const [isDragging, setIsDragging] = useState(false);
  // matched products start ticked; Save follows the ticked ones
  const [unticked, setUnticked] = useState<string[]>([]);
  const followMany = useFollowManyMutation();
  const saveReceipt = useSaveReceiptMutation();
  const queryClient = useQueryClient();
  const router = useRouter();

  const receiptId = state.step === ReceiptScanStepEnum.Result ? state.receipt.id : undefined;
  const { data: receipt, isLoading: isReceiptLoading } = useReceiptQuery(receiptId);
  // the total the lines add up to, within the server's 0.50 tolerance
  const addsUp =
    !receipt || Math.abs(receipt.lines.reduce((acc, l) => acc + l.lineTotal, 0) - receipt.total) <= 0.5;
  const tickedIds = [
    ...new Set((receipt?.lines ?? []).map((l) => l.goldProductId).filter((id): id is string => Boolean(id))),
  ].filter((id) => !unticked.includes(id));
  const selection = {
    isSelected: (id: string) => !unticked.includes(id),
    onToggle: (id: string) => setUnticked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])),
  };
  const isSaving = saveReceipt.isPending || followMany.isPending;
  const saveError = saveReceipt.error ?? followMany.error;
  // Save: the receipt is stored, then the ticked products are followed
  const save = async () => {
    if (!receiptId) return;
    try {
      await saveReceipt.mutateAsync(receiptId);
      await followMany.mutateAsync(tickedIds);
    } catch {
      return; // shown under the lines; Save can be pressed again
    }
    onClose();
    router.push(tickedIds.length > 0 ? '/my-products' : `/receipts/${receiptId}`);
  };

  // closing without Save throws the draft away (a receipt saved before stays)
  const close = () => {
    if (receipt && !receipt.saved && !saveReceipt.isSuccess) {
      void receiptsService.deleteReceipt(receipt.id).catch(() => undefined);
    }
    onClose();
  };

  const isBusy =
    state.step === ReceiptScanStepEnum.Reading ||
    state.step === ReceiptScanStepEnum.Uploading ||
    state.step === ReceiptScanStepEnum.Matching;

  // the draft's lines, matched one at a time so the modal can say which
  // product it's on; a line that fails stays unmatched
  const matchLines = async (uploaded: IReceipt) => {
    if (uploaded.saved) return dispatch({ type: 'uploaded', receipt: uploaded });
    let draft;
    try {
      draft = await receiptsService.getReceipt(uploaded.id);
    } catch {
      return dispatch({ type: 'uploaded', receipt: uploaded });
    }
    const pending = draft.lines.filter((l) => !l.goldProductId);
    const lines = [...draft.lines];
    for (const [index, line] of pending.entries()) {
      dispatch({ type: 'matching', receipt: uploaded, done: index, total: pending.length, current: line.rawString });
      try {
        const resolved = await receiptsService.resolveLine(uploaded.id, line.id);
        lines[lines.findIndex((l) => l.id === line.id)] = resolved;
      } catch {
        // left for the suggestions
      }
    }
    queryClient.setQueryData(receiptKey(uploaded.id), {
      ...draft,
      lines,
      matchedCount: lines.filter((l) => l.goldProductId).length,
    });
    dispatch({ type: 'uploaded', receipt: uploaded });
  };

  const readTextAndUpload = async (receiptPhoto: File, qrPayloadBase64: string) => {
    let lines;
    try {
      lines = await ReceiptOcrServices.readText(receiptPhoto, (stage, share) => dispatch({ type: 'progress', stage, share }));
    } catch {
      return dispatch({ type: 'failed', error: READ_FAILED_MESSAGE });
    }
    if (lines.length === 0) return dispatch({ type: 'failed', error: NO_TEXT_MESSAGE });
    dispatch({ type: 'read' });
    upload.mutate(
      { qrPayloadBase64, ocrLines: lines, draft: true },
      {
        onSuccess: (uploaded) => void matchLines(uploaded),
        onError: (error) =>
          dispatch({ type: 'failed', error: ErrorHelpers.getApiErrorMessage(error, UPLOAD_FAILED_MESSAGE) }),
      },
    );
  };

  // the whole receipt: its code, then its text
  const scan = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    dispatch({ type: 'start' });
    let code;
    try {
      code = await ReceiptOcrServices.readCode(file, (stage, share) => dispatch({ type: 'progress', stage, share }));
    } catch {
      return dispatch({ type: 'failed', error: READ_FAILED_MESSAGE });
    }
    // a whole-receipt photo often has too few pixels on the code: keep the
    // photo for its text and ask for the code alone
    if (!code) return dispatch({ type: 'needCloseUp', receiptPhoto: file });
    await readTextAndUpload(file, code);
  };

  // a close-up of the code; the text still comes from the receipt photo
  const scanCloseUp = async (closeUp: File | undefined, receiptPhoto: File) => {
    if (!closeUp || !closeUp.type.startsWith('image/')) return;
    dispatch({ type: 'start' });
    let code;
    try {
      code = await ReceiptOcrServices.readCode(closeUp, (stage, share) => dispatch({ type: 'progress', stage, share }));
    } catch {
      return dispatch({ type: 'needCloseUp', receiptPhoto, error: READ_FAILED_MESSAGE });
    }
    if (!code) return dispatch({ type: 'needCloseUp', receiptPhoto, error: CLOSE_UP_FAILED_MESSAGE });
    await readTextAndUpload(receiptPhoto, code);
  };

  const onPicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    void scan(event.target.files?.[0]);
    event.target.value = '';
  };

  const onCloseUpPicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (state.step === ReceiptScanStepEnum.CloseUp) void scanCloseUp(event.target.files?.[0], state.receiptPhoto);
    event.target.value = '';
  };

  return (
    <Dialog open onClose={isBusy || isSaving ? () => undefined : close} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-card border border-line bg-surface p-5 shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card sm:p-6"
        >
          <button
            type="button"
            onClick={close}
            disabled={isBusy || isSaving}
            aria-label="Close"
            className="absolute top-3 right-3 rounded-control p-1.5 text-slate hover:bg-background hover:text-foreground disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-teal"
          >
            <XMarkIcon aria-hidden className="size-5" />
          </button>
          <DialogTitle className="pr-8 text-lg font-semibold tracking-tight">Scan a receipt</DialogTitle>

          {state.step === ReceiptScanStepEnum.Pick ? (
            <div className="mt-4 flex flex-col gap-4">
              {state.error ? <FormBanner tone="error">{state.error}</FormBanner> : null}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void scan(e.dataTransfer.files?.[0]);
                }}
                className={`flex flex-col items-center gap-3 rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors ${
                  isDragging ? 'border-teal bg-teal-soft' : 'border-line'
                }`}
              >
                <PhotoIcon aria-hidden className="size-10 text-slate" />
                <p className="max-w-sm text-sm text-ink-2">
                  Photograph the whole receipt, flat and in good light, with the square code at the bottom in view. The photo stays on your
                  device: only the text is sent.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => cameraInput.current?.click()} className={`${PRIMARY_BUTTON} sm:hidden`}>
                    <CameraIcon aria-hidden className="size-5" />
                    Take a photo
                  </button>
                  <button type="button" onClick={() => fileInput.current?.click()} className={SECONDARY_BUTTON}>
                    <PhotoIcon aria-hidden className="size-5" />
                    Choose a photo
                  </button>
                </div>
                <p className="hidden text-xs text-slate sm:block">or drop a photo here</p>
              </div>
              <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onPicked} />
              <input ref={fileInput} type="file" accept="image/*" hidden onChange={onPicked} />
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.CloseUp ? (
            <div className="mt-4 flex flex-col gap-4">
              {state.error ? <FormBanner tone="error">{state.error}</FormBanner> : null}
              <div className="flex flex-col items-center gap-3 rounded-card border-2 border-dashed border-line px-4 py-8 text-center">
                <QrCodeIcon aria-hidden className="size-10 text-slate" />
                <p className="font-medium">Now a close-up of the code</p>
                <p className="max-w-sm text-sm text-ink-2">
                  The square code at the bottom of the receipt was too small to read in that photo. Photograph just the code,
                  filling most of the picture, flat and sharp. The text is read from the first photo.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => closeUpCameraInput.current?.click()} className={`${PRIMARY_BUTTON} sm:hidden`}>
                    <CameraIcon aria-hidden className="size-5" />
                    Photograph the code
                  </button>
                  <button type="button" onClick={() => closeUpFileInput.current?.click()} className={SECONDARY_BUTTON}>
                    <PhotoIcon aria-hidden className="size-5" />
                    Choose a photo
                  </button>
                </div>
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={() => dispatch({ type: 'reset' })} className={SECONDARY_BUTTON}>
                  Start over
                </button>
              </div>
              <input ref={closeUpCameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onCloseUpPicked} />
              <input ref={closeUpFileInput} type="file" accept="image/*" hidden onChange={onCloseUpPicked} />
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.Reading || state.step === ReceiptScanStepEnum.Uploading ? (
            <div className="mt-6 flex flex-col gap-3 py-6" role="status" aria-live="polite">
              <p className="text-sm text-ink-2">
                {state.step === ReceiptScanStepEnum.Reading ? STAGE_LABELS[state.stage] : 'Matching the products…'}
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                <div
                  className="h-full bg-teal transition-[width] duration-300"
                  style={{
                    width: `${Math.round((state.step === ReceiptScanStepEnum.Reading ? state.share : 1) * 100)}%`,
                  }}
                />
              </div>
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.Matching ? (
            <div className="mt-6 flex flex-col gap-3 py-6" role="status" aria-live="polite">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <p className="text-ink-2">Matching the products…</p>
                <p className="shrink-0 font-medium tabular-nums text-foreground">
                  {state.done + 1} / {state.total}
                </p>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                <div
                  className="h-full bg-teal transition-[width] duration-300"
                  style={{ width: `${Math.round((state.done / Math.max(state.total, 1)) * 100)}%` }}
                />
              </div>
              {state.current ? (
                <p className="truncate font-mono text-sm text-foreground" title={state.current}>
                  {state.current}
                </p>
              ) : null}
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.Result ? (
            <div className="mt-4 flex flex-col gap-5">
              {isReceiptLoading || !receipt ? (
                <Skeleton className="h-48 rounded-card" />
              ) : (
                <>
                  <ReceiptSummaryCard receipt={receipt} />
                  {receipt.saved ? (
                    <FormBanner tone="success">You saved this receipt before; Save just updates My products.</FormBanner>
                  ) : !addsUp ? (
                    <FormBanner tone="error">
                      The lines don&apos;t add up to the receipt&apos;s total. You can still save it, but it won&apos;t count in
                      your spending; scanning it again with a sharper photo replaces it.
                    </FormBanner>
                  ) : null}
                  <ReceiptLineList receipt={receipt} openUnmatched selection={selection} />
                </>
              )}
              {saveError ? (
                <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(saveError, SAVE_FAILED_MESSAGE)}</FormBanner>
              ) : null}
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={!receipt || isSaving}
                  className={`${PRIMARY_BUTTON} disabled:opacity-60`}
                >
                  {isSaving
                    ? 'Saving…'
                    : tickedIds.length > 0
                      ? `Save · ${tickedIds.length} to My products`
                      : 'Save'}
                </button>
              </div>
            </div>
          ) : null}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
