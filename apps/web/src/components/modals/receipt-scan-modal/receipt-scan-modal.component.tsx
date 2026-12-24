'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { CameraIcon, PhotoIcon, QrCodeIcon } from '@heroicons/react/24/outline';
import { FormBanner, Skeleton } from '@smetka/ui';
import { ReceiptTotalKindEnum, receiptTotalKind } from '@smetka/api-client';
import type { IReceipt } from '@smetka/shared-types';
import type { TUploadReceiptInput } from '@smetka/validation';

import { useRouter } from '@/i18n/navigation';
import {
  receiptKey,
  useReceiptQuery,
  useSaveReceiptMutation,
  useUploadReceiptMutation,
} from '@/api/queries/receipts/receipts.queries';
import * as receiptsService from '@/api/services/receipts/receipts.service';
import { RECEIPT_PHOTO_READ_ENABLED } from '@/utils/constants/features.constants';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { LocalStorageService } from '@/utils/services/local-storage.services';
import { ReceiptOcrServices, type ReceiptOcrStageEnum } from '@/utils/services/receipt-ocr.services';

import { ReceiptSummaryCard } from '@/components/cards/receipt-summary-card/receipt-summary-card.component';
import { ReceiptLineList } from '@/components/lists/receipt-line-list/receipt-line-list.component';

import {
  CLOSE_UP_FAILED_KEY,
  NO_TEXT_KEY,
  PHOTO_READ_CONSENT_STORAGE_KEY,
  READ_FAILED_KEY,
  SAVE_FAILED_KEY,
  STAGE_LABEL_KEYS,
  UPLOAD_FAILED_KEY,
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
// we matched and, for the rest, the products the line could be. It can be
// cancelled or closed at any point: nothing is kept without Save.
// Rendered by ModalRenderer only while open (openModal(ModalTypeEnum.ReceiptScan, {})).
export const ReceiptScanModal = ({ onClose }: IReceiptScanModalProps) => {
  const t = useTranslations('Receipts');
  const upload = useUploadReceiptMutation();
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const closeUpCameraInput = useRef<HTMLInputElement>(null);
  const closeUpFileInput = useRef<HTMLInputElement>(null);
  const [state, dispatch] = useReducer(receiptScanReducer, { step: ReceiptScanStepEnum.Pick });
  const [isDragging, setIsDragging] = useState(false);
  // the unsaved draft's id, deleted when the user leaves without Save
  const draftIdRef = useRef<string>(undefined);
  // bumped by every new scan and every cancel: a reading, upload or matching
  // of an older one then stops instead of acting on this one
  const runRef = useRef(0);
  const isStale = (run: number) => runRef.current !== run;
  // "Let Gemini read the photo": the photo goes to the server (and Google)
  // instead of being read in the browser; remembered between scans
  const [photoConsent, setPhotoConsent] = useState(
    () => RECEIPT_PHOTO_READ_ENABLED && LocalStorageService.get(PHOTO_READ_CONSENT_STORAGE_KEY) === 'true',
  );
  // the last scan's photo and code, for "Read the photo with Gemini instead"
  const [lastScan, setLastScan] = useState<{ receiptPhoto: File; qrPayloadBase64: string; viaPhoto: boolean } | null>(null);
  const changePhotoConsent = (value: boolean) => {
    setPhotoConsent(value);
    LocalStorageService.set(PHOTO_READ_CONSENT_STORAGE_KEY, String(value));
  };
  // matched products start ticked; Save follows the ticked ones
  const [unticked, setUnticked] = useState<string[]>([]);
  const saveReceipt = useSaveReceiptMutation();
  const queryClient = useQueryClient();
  const router = useRouter();

  const uploadedReceipt = state.step === ReceiptScanStepEnum.Result ? state.receipt : undefined;
  const receiptId = uploadedReceipt?.id;
  const isLoadFailed = state.step === ReceiptScanStepEnum.Result && Boolean(state.isLoadFailed);
  const { data: receipt, isError: isReceiptError, refetch: refetchReceipt } = useReceiptQuery(receiptId, !isLoadFailed);
  // the total the lines add up to, within the server's 0.50 tolerance
  // (with no printed total read, `total` is their own sum: nothing to check)
  const totalKind = receipt && receiptTotalKind(receipt);
  const isTotalUnread = totalKind === ReceiptTotalKindEnum.Estimated || totalKind === ReceiptTotalKindEnum.Unknown;
  const addsUp =
    !receipt || Math.abs(receipt.lines.reduce((acc, l) => acc + l.lineTotal, 0) - receipt.total) <= 0.5;
  const tickedIds = [
    ...new Set((receipt?.lines ?? []).map((l) => l.goldProductId).filter((id): id is string => Boolean(id))),
  ].filter((id) => !unticked.includes(id));
  const selection = {
    isSelected: (id: string) => !unticked.includes(id),
    onToggle: (id: string) => setUnticked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])),
  };
  const isSaving = saveReceipt.isPending;
  const saveError = saveReceipt.error;
  // Save: the server stores the receipt and follows the ticked products, both or neither
  const save = async () => {
    if (!receiptId) return;
    const run = runRef.current;
    // from here on it's no longer a draft to throw away
    const draftId = draftIdRef.current;
    draftIdRef.current = undefined;
    try {
      await saveReceipt.mutateAsync({ receiptId, notFollowed: unticked });
    } catch {
      // closed meanwhile: throw it away now (a Save that did land stays saved)
      if (isStale(run)) {
        if (draftId) void receiptsService.discardDraft(draftId).catch(() => undefined);
      } else {
        draftIdRef.current = draftId;
      }
      return; // shown under the lines; Save can be pressed again
    }
    if (isStale(run)) return; // closed meanwhile: saved, but don't navigate
    onClose();
    router.push(tickedIds.length > 0 ? '/my-products' : `/receipts/${receiptId}`);
  };

  // leaving without Save (cancel, close, another page) stops the scan and
  // throws its draft away; a receipt saved before stays
  const discard = useCallback(() => {
    runRef.current += 1;
    const draftId = draftIdRef.current;
    draftIdRef.current = undefined;
    if (draftId) void receiptsService.discardDraft(draftId).catch(() => undefined);
  }, []);
  useEffect(() => discard, [discard]);

  const close = () => {
    discard();
    onClose();
  };
  const cancel = () => {
    discard();
    dispatch({ type: 'reset' });
  };

  const isBusy =
    state.step === ReceiptScanStepEnum.Reading ||
    state.step === ReceiptScanStepEnum.Uploading ||
    state.step === ReceiptScanStepEnum.Matching;

  // the draft's lines, matched one at a time so the modal can say which
  // product it's on; a line that fails stays unmatched
  const matchLines = async (uploaded: IReceipt, run: number) => {
    if (uploaded.saved) return dispatch({ type: 'uploaded', receipt: uploaded });
    draftIdRef.current = uploaded.id;
    let draft;
    try {
      draft = await receiptsService.getReceipt(uploaded.id);
    } catch {
      if (!isStale(run)) dispatch({ type: 'loadFailed', receipt: uploaded });
      return;
    }
    const pending = draft.lines.filter((l) => !l.goldProductId);
    const lines = [...draft.lines];
    for (const [index, line] of pending.entries()) {
      if (isStale(run)) return;
      dispatch({ type: 'matching', receipt: uploaded, done: index, total: pending.length, current: line.rawString });
      try {
        const resolved = await receiptsService.resolveLine(uploaded.id, line.id);
        lines[lines.findIndex((l) => l.id === line.id)] = resolved;
      } catch {
        // left for the suggestions
      }
    }
    if (isStale(run)) return;
    queryClient.setQueryData(receiptKey(uploaded.id), {
      ...draft,
      lines,
      matchedCount: lines.filter((l) => l.goldProductId).length,
    });
    dispatch({ type: 'uploaded', receipt: uploaded });
  };

  const uploadDraft = async (input: TUploadReceiptInput, run: number) => {
    let uploaded;
    try {
      uploaded = await upload.mutateAsync(input);
    } catch (error) {
      if (!isStale(run)) {
        dispatch({ type: 'failed', error: ErrorHelpers.getApiErrorMessage(error, t(UPLOAD_FAILED_KEY)) });
      }
      return;
    }
    // cancelled while it uploaded: the draft goes too
    if (isStale(run)) {
      if (!uploaded.saved) void receiptsService.discardDraft(uploaded.id).catch(() => undefined);
      return;
    }
    await matchLines(uploaded, run);
  };

  // the stored receipt didn't load: a draft is loaded and matched again
  const retryLoad = () => {
    if (!uploadedReceipt) return;
    if (!isLoadFailed) return void refetchReceipt();
    dispatch({ type: 'read' });
    void matchLines(uploadedReceipt, runRef.current);
  };

  const startRun = () => {
    dispatch({ type: 'start' });
    runRef.current += 1;
    return runRef.current;
  };
  const progressOf = (run: number) => (stage: ReceiptOcrStageEnum, share: number) => {
    if (!isStale(run)) dispatch({ type: 'progress', stage, share });
  };

  // the photo itself to the server, which has Gemini read it
  const uploadPhoto = async (receiptPhoto: File, qrPayloadBase64: string, run: number) => {
    setLastScan({ receiptPhoto, qrPayloadBase64, viaPhoto: true });
    let photoJpegBase64;
    try {
      photoJpegBase64 = await ReceiptOcrServices.toJpegBase64(receiptPhoto);
    } catch {
      if (!isStale(run)) dispatch({ type: 'failed', error: t(READ_FAILED_KEY) });
      return;
    }
    if (isStale(run)) return;
    dispatch({ type: 'read', viaPhoto: true });
    await uploadDraft({ qrPayloadBase64, photoJpegBase64, draft: true }, run);
  };

  const readTextAndUpload = async (receiptPhoto: File, qrPayloadBase64: string, run: number) => {
    if (photoConsent) return uploadPhoto(receiptPhoto, qrPayloadBase64, run);
    setLastScan({ receiptPhoto, qrPayloadBase64, viaPhoto: false });
    let lines;
    try {
      lines = await ReceiptOcrServices.readText(receiptPhoto, progressOf(run));
    } catch {
      if (!isStale(run)) dispatch({ type: 'failed', error: t(READ_FAILED_KEY) });
      return;
    }
    if (isStale(run)) return;
    if (lines.length === 0) return dispatch({ type: 'failed', error: t(NO_TEXT_KEY) });
    dispatch({ type: 'read' });
    await uploadDraft({ qrPayloadBase64, ocrLines: lines, draft: true }, run);
  };

  // the whole receipt: its code, then its text
  const scan = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const run = startRun();
    let code;
    try {
      code = await ReceiptOcrServices.readCode(file, progressOf(run));
    } catch {
      if (!isStale(run)) dispatch({ type: 'failed', error: t(READ_FAILED_KEY) });
      return;
    }
    if (isStale(run)) return;
    // a whole-receipt photo often has too few pixels on the code: keep the
    // photo for its text and ask for the code alone
    if (!code) return dispatch({ type: 'needCloseUp', receiptPhoto: file });
    await readTextAndUpload(file, code, run);
  };

  // a close-up of the code; the text still comes from the receipt photo
  const scanCloseUp = async (closeUp: File | undefined, receiptPhoto: File) => {
    if (!closeUp || !closeUp.type.startsWith('image/')) return;
    const run = startRun();
    let code;
    try {
      code = await ReceiptOcrServices.readCode(closeUp, progressOf(run));
    } catch {
      if (!isStale(run)) dispatch({ type: 'needCloseUp', receiptPhoto, error: t(READ_FAILED_KEY) });
      return;
    }
    if (isStale(run)) return;
    if (!code) return dispatch({ type: 'needCloseUp', receiptPhoto, error: t(CLOSE_UP_FAILED_KEY) });
    await readTextAndUpload(receiptPhoto, code, run);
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
    // a stray click or Escape doesn't stop a scan; Cancel and the X do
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
            disabled={isSaving}
            aria-label={t('close')}
            className="absolute top-3 right-3 rounded-control p-1.5 text-slate hover:bg-background hover:text-foreground disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-teal"
          >
            <XMarkIcon aria-hidden className="size-5" />
          </button>
          <DialogTitle className="pr-8 text-lg font-semibold tracking-tight">{t('scanTitle')}</DialogTitle>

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
                  {photoConsent ? t('scanHintPhoto') : t('scanHint')}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => cameraInput.current?.click()} className={`${PRIMARY_BUTTON} sm:hidden`}>
                    <CameraIcon aria-hidden className="size-5" />
                    {t('takePhoto')}
                  </button>
                  <button type="button" onClick={() => fileInput.current?.click()} className={SECONDARY_BUTTON}>
                    <PhotoIcon aria-hidden className="size-5" />
                    {t('choosePhoto')}
                  </button>
                </div>
                <p className="hidden text-xs text-slate sm:block">{t('dropPhoto')}</p>
              </div>
              {RECEIPT_PHOTO_READ_ENABLED ? (
                <label className="flex items-start gap-2.5 text-sm text-ink-2">
                  <input
                    type="checkbox"
                    checked={photoConsent}
                    onChange={(e) => changePhotoConsent(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-teal"
                  />
                  <span>{t('photoReadConsent')}</span>
                </label>
              ) : null}
              <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onPicked} />
              <input ref={fileInput} type="file" accept="image/*" hidden onChange={onPicked} />
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.CloseUp ? (
            <div className="mt-4 flex flex-col gap-4">
              {state.error ? <FormBanner tone="error">{state.error}</FormBanner> : null}
              <div className="flex flex-col items-center gap-3 rounded-card border-2 border-dashed border-line px-4 py-8 text-center">
                <QrCodeIcon aria-hidden className="size-10 text-slate" />
                <p className="font-medium">{t('closeUpTitle')}</p>
                <p className="max-w-sm text-sm text-ink-2">
                  {t('closeUpHint')}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => closeUpCameraInput.current?.click()} className={`${PRIMARY_BUTTON} sm:hidden`}>
                    <CameraIcon aria-hidden className="size-5" />
                    {t('photographCode')}
                  </button>
                  <button type="button" onClick={() => closeUpFileInput.current?.click()} className={SECONDARY_BUTTON}>
                    <PhotoIcon aria-hidden className="size-5" />
                    {t('choosePhoto')}
                  </button>
                </div>
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={() => dispatch({ type: 'reset' })} className={SECONDARY_BUTTON}>
                  {t('startOver')}
                </button>
              </div>
              <input ref={closeUpCameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onCloseUpPicked} />
              <input ref={closeUpFileInput} type="file" accept="image/*" hidden onChange={onCloseUpPicked} />
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.Reading || state.step === ReceiptScanStepEnum.Uploading ? (
            <div className="mt-6 flex flex-col gap-3 py-6" role="status" aria-live="polite">
              <p className="text-sm text-ink-2">
                {state.step === ReceiptScanStepEnum.Reading
                  ? t(STAGE_LABEL_KEYS[state.stage])
                  : state.viaPhoto
                    ? t('readingPhoto')
                    : t('matching')}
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
                <p className="text-ink-2">{t('matching')}</p>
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

          {isBusy ? (
            <div className="flex justify-end">
              <button type="button" onClick={cancel} className={SECONDARY_BUTTON}>
                {t('cancelScan')}
              </button>
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.Result ? (
            <div className="mt-4 flex flex-col gap-5">
              {!receipt && (isLoadFailed || isReceiptError) ? (
                <div className="flex flex-col items-start gap-3">
                  <FormBanner tone="error">{t('scanLoadFailed')}</FormBanner>
                  <button type="button" onClick={retryLoad} className={SECONDARY_BUTTON}>
                    {t('tryAgain')}
                  </button>
                </div>
              ) : !receipt ? (
                <Skeleton className="h-48 rounded-card" />
              ) : (
                <>
                  <ReceiptSummaryCard receipt={receipt} />
                  {receipt.saved ? (
                    <FormBanner tone="success">{t('savedBefore')}</FormBanner>
                  ) : isTotalUnread ? (
                    <FormBanner tone="error">{t('scanNoTotal')}</FormBanner>
                  ) : !addsUp ? (
                    <FormBanner tone="error">
                      {t('scanMismatch')}
                    </FormBanner>
                  ) : null}
                  {!receipt.saved && (isTotalUnread || !addsUp) && RECEIPT_PHOTO_READ_ENABLED && lastScan && !lastScan.viaPhoto ? (
                    <div className="flex flex-col items-start gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const scanned = lastScan;
                          if (!scanned) return;
                          changePhotoConsent(true);
                          void uploadPhoto(scanned.receiptPhoto, scanned.qrPayloadBase64, startRun());
                        }}
                        className={SECONDARY_BUTTON}
                      >
                        {t('readWithGemini')}
                      </button>
                      <p className="text-xs text-slate">{t('readWithGeminiHint')}</p>
                    </div>
                  ) : null}
                  <ReceiptLineList receipt={receipt} openUnmatched selection={selection} />
                </>
              )}
              {saveError ? (
                <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(saveError, t(SAVE_FAILED_KEY))}</FormBanner>
              ) : null}
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={!receipt || isSaving}
                  className={`${PRIMARY_BUTTON} disabled:opacity-60`}
                >
                  {isSaving
                    ? t('saving')
                    : tickedIds.length > 0
                      ? t('saveFollow', { count: tickedIds.length })
                      : t('save')}
                </button>
              </div>
            </div>
          ) : null}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
