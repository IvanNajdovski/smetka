'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { CameraIcon, PhotoIcon, QrCodeIcon } from '@heroicons/react/24/outline';
import { FormBanner, Skeleton } from '@smetka/ui';
import { FOLLOW_ALL, isPicked, receiptGap, scanReview, togglePicked } from '@smetka/api-client';
import { ReceiptParseStatusEnum, ReceiptUploadErrorCodeEnum } from '@smetka/shared-types';
import type { IReceipt } from '@smetka/shared-types';
import { MAX_RECEIPT_PHOTOS } from '@smetka/validation';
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
import { formatDenars } from '@/utils/helpers/price.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { LocalStorageService } from '@/utils/services/local-storage.services';
import { ReceiptOcrServices, type ReceiptOcrStageEnum } from '@/utils/services/receipt-ocr.services';

import { ScanSavedCard } from '@/components/cards/scan-saved-card/scan-saved-card.component';
import { ScanSummaryCard } from '@/components/cards/scan-summary-card/scan-summary-card.component';
import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { MyProductsSwitch } from '@/components/inputs/my-products-switch/my-products-switch.component';
import { StepProgress } from '@/components/indicators/step-progress/step-progress.component';
import { ReceiptLineList } from '@/components/lists/receipt-line-list/receipt-line-list.component';
import { ReceiptPhotoList } from '@/components/lists/receipt-photo-list/receipt-photo-list.component';
import type { IReceiptPhotoItem } from '@/components/lists/receipt-photo-list/receipt-photo-list.types';
import { ReceiptPhotoModal } from '@/components/modals/receipt-photo-modal/receipt-photo-modal.component';

import {
  CLOSE_UP_FAILED_KEY,
  NO_TEXT_KEY,
  PHOTO_READ_CONSENT_STORAGE_KEY,
  READ_FAILED_KEY,
  SAVE_FAILED_KEY,
  STAGE_LABEL_KEYS,
  UPLOAD_FAILED_KEY,
} from './receipt-scan-modal.constants';
import { progressStep, receiptScanReducer } from './receipt-scan-modal.helpers';
import { ReceiptScanModeEnum, ReceiptScanStepEnum } from './receipt-scan-modal.types';
import type { IReceiptScanModalProps } from './receipt-scan-modal.types';

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const SECONDARY_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-control border border-line px-4 py-2.5 text-sm font-medium text-foreground hover:bg-ink-2/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

// "Scan receipt": the photos of a fiscal receipt (several for a long one, top
// to bottom) are read in the browser (code + text), sent as text like the phone app does, and the result lists what
// we matched and, for the rest, the products the line could be. It can be
// cancelled or closed at any point: nothing is kept without Save.
// Rendered by ModalRenderer only while open (openModal(ModalTypeEnum.ReceiptScan, {})).
export const ReceiptScanModal = ({ onClose }: IReceiptScanModalProps) => {
  const t = useTranslations('Receipts');
  const locale = useLocale();
  const upload = useUploadReceiptMutation();
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const closeUpCameraInput = useRef<HTMLInputElement>(null);
  const closeUpFileInput = useRef<HTMLInputElement>(null);
  const [state, dispatch] = useReducer(receiptScanReducer, { step: ReceiptScanStepEnum.Pick });
  const [isDragging, setIsDragging] = useState(false);
  const [photos, setPhotos] = useState<IReceiptPhotoItem[]>([]);
  // a long receipt: photos are added until the user says that was the last
  const [isLong, setIsLong] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number>();
  // the photo the next picked file replaces
  const replaceIndexRef = useRef<number>(undefined);
  // the thumbnails' object URLs, freed when the modal closes
  const photoUrlsRef = useRef<string[]>([]);
  // the unsaved draft's id, deleted when the user leaves without Save
  const draftIdRef = useRef<string>(undefined);
  // bumped by every new scan and every cancel: a reading, upload or matching
  // of an older one then stops instead of acting on this one
  const runRef = useRef(0);
  const isStale = (run: number) => runRef.current !== run;
  // "Always let Gemini read my photos": the photo goes to the server (and Google)
  // instead of being read in the browser; remembered between scans
  const [photoConsent, setPhotoConsent] = useState(
    () => RECEIPT_PHOTO_READ_ENABLED && LocalStorageService.get(PHOTO_READ_CONSENT_STORAGE_KEY) === 'true',
  );
  // the last scan's photos and code, for "Read the photo with Gemini instead"
  const [lastScan, setLastScan] = useState<{ files: File[]; qrPayloadBase64: string; viaPhoto: boolean; lines?: string[] } | null>(null);
  const changePhotoConsent = (value: boolean) => {
    setPhotoConsent(value);
    LocalStorageService.set(PHOTO_READ_CONSENT_STORAGE_KEY, String(value));
  };
  // matched products start picked; Save puts the picked ones on My products
  const [pick, setPick] = useState(FOLLOW_ALL);
  const saveReceipt = useSaveReceiptMutation();
  const queryClient = useQueryClient();
  const router = useRouter();

  const uploadedReceipt = state.step === ReceiptScanStepEnum.Result ? state.receipt : undefined;
  const receiptId = state.step === ReceiptScanStepEnum.Saved ? state.receiptId : uploadedReceipt?.id;
  const isLoadFailed = state.step === ReceiptScanStepEnum.Result && Boolean(state.isLoadFailed);
  const { data: receipt, isError: isReceiptError, refetch: refetchReceipt } = useReceiptQuery(receiptId, !isLoadFailed);
  const { notFollowed, pickedCount, productCount } = scanReview(receipt, pick);
  // a total that wasn't read, or that the lines don't come to: a new photo
  // is then the main button
  const problemOf = () => {
    if (!receipt || receipt.saved || receipt.parseStatus === ReceiptParseStatusEnum.Ok) return undefined;
    if (receipt.parseStatus === ReceiptParseStatusEnum.Manual) return t('scanNoTotal');
    const { linesTotal, gap } = receiptGap(receipt);
    return t(gap > 0 ? 'gapMissing' : 'gapExtra', {
      gap: formatDenars(Math.abs(gap), locale),
      lines: formatDenars(linesTotal, locale),
      total: formatDenars(receipt.total, locale),
    });
  };
  const problem = problemOf();
  const selection = {
    isSelected: (id: string) => isPicked(pick, id),
    onToggle: (id: string) => setPick((p) => togglePicked(p, id)),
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
    let saved;
    try {
      saved = await saveReceipt.mutateAsync({ receiptId, notFollowed });
    } catch {
      // closed meanwhile: throw it away now (a Save that did land stays saved)
      if (isStale(run)) {
        if (draftId) void receiptsService.discardDraft(draftId).catch(() => undefined);
      } else {
        draftIdRef.current = draftId;
      }
      return; // shown under the lines; Save can be pressed again
    }
    if (!isStale(run)) dispatch({ type: 'saved', receiptId, addedCount: saved.addedCount });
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
  useEffect(
    () => () => {
      for (const url of photoUrlsRef.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const close = () => {
    discard();
    onClose();
  };
  // back to the photos taken: a scan stopped or failed midway keeps them
  const cancel = () => {
    discard();
    dispatch({ type: 'reset' });
  };
  // a new receipt, or this one photographed again
  const startOver = () => {
    cancel();
    setPhotos([]);
    setIsLong(false);
  };

  const toPhotoItem = (file: File): IReceiptPhotoItem => {
    const url = URL.createObjectURL(file);
    photoUrlsRef.current.push(url);
    return { id: crypto.randomUUID(), file, url };
  };

  const addPhotos = (files: FileList | null) => {
    const images = [...(files ?? [])].filter((file) => file.type.startsWith('image/'));
    // several picked at once come in the picker's order: use the one they were taken in
    if (images.length > 1) images.sort((a, b) => a.lastModified - b.lastModified);
    const added = images.slice(0, MAX_RECEIPT_PHOTOS - photos.length).map(toPhotoItem);
    if (added.length === 0) return;
    const all = [...photos, ...added];
    setPhotos(all);
    // several photos are a long receipt, whatever was chosen
    if (isLong || all.length > 1) {
      setIsLong(true);
      dispatch({ type: 'reset' });
    } else {
      void scan(all);
    }
  };
  const replacePhoto = (file: File | undefined) => {
    const index = replaceIndexRef.current;
    if (!file?.type.startsWith('image/') || index === undefined) return;
    const item = toPhotoItem(file);
    setPhotos(photos.map((photo, i) => (i === index ? item : photo)));
    setPreviewIndex(undefined);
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
      if (isStale(run)) return;
      if (ErrorHelpers.getApiErrorCode(error) === ReceiptUploadErrorCodeEnum.PhotoReadsSpent) {
        return dispatch({ type: 'failed', error: t('photoReadsSpent'), canReadHere: true });
      }
      dispatch({ type: 'failed', error: ErrorHelpers.getApiErrorMessage(error, t(UPLOAD_FAILED_KEY)) });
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
    setPick(FOLLOW_ALL);
    saveReceipt.reset();
    runRef.current += 1;
    return runRef.current;
  };
  const progressOf = (run: number) => (stage: ReceiptOcrStageEnum, share: number) => {
    if (!isStale(run)) dispatch({ type: 'progress', stage, share });
  };

  // the photos themselves to the server, which has Gemini read them
  const uploadPhotos = async (files: File[], qrPayloadBase64: string, run: number) => {
    setLastScan({ files, qrPayloadBase64, viaPhoto: true });
    let photosJpegBase64;
    try {
      photosJpegBase64 = await Promise.all(files.map((file) => ReceiptOcrServices.toJpegBase64(file)));
    } catch {
      if (!isStale(run)) dispatch({ type: 'failed', error: t(READ_FAILED_KEY) });
      return;
    }
    if (isStale(run)) return;
    dispatch({ type: 'read', viaPhoto: true });
    await uploadDraft({ qrPayloadBase64, photosJpegBase64, draft: true }, run);
  };

  const readTextAndUpload = async (files: File[], qrPayloadBase64: string, run: number) => {
    if (photoConsent) return uploadPhotos(files, qrPayloadBase64, run);
    await readHereAndUpload(files, qrPayloadBase64, run);
  };

  // the browser reads the photos; only their text is sent
  const readHereAndUpload = async (files: File[], qrPayloadBase64: string, run: number) => {
    setLastScan({ files, qrPayloadBase64, viaPhoto: false });
    const ocrPages: string[][] = [];
    try {
      for (const [index, file] of files.entries()) {
        const progress = progressOf(run);
        ocrPages.push(await ReceiptOcrServices.readText(file, (stage, share) => progress(stage, (index + share) / files.length)));
        if (isStale(run)) return;
      }
    } catch {
      if (!isStale(run)) dispatch({ type: 'failed', error: t(READ_FAILED_KEY) });
      return;
    }
    setLastScan({ files, qrPayloadBase64, viaPhoto: false, lines: ocrPages.flat() });
    if (ocrPages.some((page) => page.length === 0)) return dispatch({ type: 'failed', error: t(NO_TEXT_KEY) });
    dispatch({ type: 'read' });
    await uploadDraft({ qrPayloadBase64, ocrPages, draft: true }, run);
  };

  // the receipt's code, then its text
  const scan = async (scanned: IReceiptPhotoItem[]) => {
    const files = scanned.map((photo) => photo.file);
    if (files.length === 0) return;
    const run = startRun();
    let code: string | null = null;
    try {
      // printed at the bottom, so most likely on the last photo
      for (const file of files.toReversed()) {
        code = await ReceiptOcrServices.readCode(file, progressOf(run));
        if (isStale(run)) return;
        if (code) break;
      }
    } catch {
      if (!isStale(run)) dispatch({ type: 'failed', error: t(READ_FAILED_KEY) });
      return;
    }
    // a whole-receipt photo often has too few pixels on the code: keep the
    // photos for their text and ask for the code alone
    if (!code) return dispatch({ type: 'needCloseUp' });
    await readTextAndUpload(files, code, run);
  };

  // a close-up of the code; the text still comes from the receipt's photos
  const scanCloseUp = async (closeUp: File | undefined) => {
    if (!closeUp || !closeUp.type.startsWith('image/')) return;
    const run = startRun();
    let code;
    try {
      code = await ReceiptOcrServices.readCode(closeUp, progressOf(run));
    } catch {
      if (!isStale(run)) dispatch({ type: 'needCloseUp', error: t(READ_FAILED_KEY) });
      return;
    }
    if (isStale(run)) return;
    if (!code) return dispatch({ type: 'needCloseUp', error: t(CLOSE_UP_FAILED_KEY) });
    await readTextAndUpload(photos.map((photo) => photo.file), code, run);
  };

  const onPicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    addPhotos(event.target.files);
    event.target.value = '';
  };

  const canChangePhotos = state.step === ReceiptScanStepEnum.Pick || state.step === ReceiptScanStepEnum.CloseUp;
  const openReplace = (index: number) => {
    replaceIndexRef.current = index;
    replaceInput.current?.click();
  };
  const removePhoto = (index: number) => {
    const left = photos.filter((_, i) => i !== index);
    setPhotos(left);
    setPreviewIndex(undefined);
    // no photos left to add the code to
    if (left.length === 0) dispatch({ type: 'reset' });
  };
  const onReplacePicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    replacePhoto(event.target.files?.[0]);
    event.target.value = '';
  };

  const onCloseUpPicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (state.step === ReceiptScanStepEnum.CloseUp) void scanCloseUp(event.target.files?.[0]);
    event.target.value = '';
  };

  return (
    // a stray click or Escape doesn't stop a scan; Cancel and the X do
    <Dialog open onClose={isBusy || isSaving ? () => undefined : close} className="relative z-50">
      <DialogBackdrop transition className="fixed inset-0 bg-ink/50 transition-opacity duration-200 data-closed:opacity-0" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel
          transition
          className="relative flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-card border border-line bg-surface shadow-xl transition duration-200 data-closed:translate-y-4 data-closed:opacity-0 sm:rounded-card"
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
          <div className="flex shrink-0 flex-col gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
            <DialogTitle className="pr-8 text-lg font-semibold tracking-tight">{t('scanTitle')}</DialogTitle>
            {state.step === ReceiptScanStepEnum.Saved ? null : (
              <StepProgress steps={[t('stepPhotos'), t('stepCode'), t('stepReview')]} current={progressStep(state)} />
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6 sm:pb-6">

          {photos.length > 0 && !isBusy && state.step !== ReceiptScanStepEnum.Saved ? (
            <div className="mt-4">
              <ReceiptPhotoList photos={photos} onOpen={setPreviewIndex} />
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.Pick ? (
            <div className="mt-4 flex flex-col gap-4">
              {state.error ? <FormBanner tone="error">{state.error}</FormBanner> : null}
              {state.canReadHere && lastScan ? (
                <button
                  type="button"
                  onClick={() => void readHereAndUpload(lastScan.files, lastScan.qrPayloadBase64, startRun())}
                  className={`${SECONDARY_BUTTON} self-start`}
                >
                  {t('readHere')}
                </button>
              ) : null}
              {photos.length < 2 ? (
                <SegmentedControl
                  label={t('modeLabel')}
                  options={[
                    { value: ReceiptScanModeEnum.One, label: t('modeOne') },
                    { value: ReceiptScanModeEnum.Long, label: t('modeLong') },
                  ]}
                  value={isLong ? ReceiptScanModeEnum.Long : ReceiptScanModeEnum.One}
                  onChange={(mode) => setIsLong(mode === ReceiptScanModeEnum.Long)}
                />
              ) : null}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  addPhotos(e.dataTransfer.files);
                }}
                className={`flex flex-col items-center gap-3 rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors ${
                  isDragging ? 'border-teal bg-teal-soft' : 'border-line'
                }`}
              >
                {photos.length > 0 ? null : <PhotoIcon aria-hidden className="size-10 text-slate" />}
                <p className="max-w-sm text-sm text-ink-2">
                  {isLong
                    ? photoConsent
                      ? t('longReceiptHint')
                      : `${t('longReceiptHint')} ${t('photoStaysHint')}`
                    : photoConsent
                      ? t('scanHintPhoto')
                      : t('scanHint')}
                </p>
                {!isLong && photos.length > 0 ? (
                  <button type="button" onClick={() => setIsLong(true)} className={SECONDARY_BUTTON}>
                    {t('addPhotoLong')}
                  </button>
                ) : photos.length < MAX_RECEIPT_PHOTOS ? (
                  <>
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => cameraInput.current?.click()}
                        className={`${photos.length > 0 ? SECONDARY_BUTTON : PRIMARY_BUTTON} sm:hidden`}
                      >
                        <CameraIcon aria-hidden className="size-5" />
                        {photos.length > 0 ? t('addPhoto') : t('takePhoto')}
                      </button>
                      <button type="button" onClick={() => fileInput.current?.click()} className={SECONDARY_BUTTON}>
                        <PhotoIcon aria-hidden className="size-5" />
                        {t('choosePhoto')}
                      </button>
                    </div>
                    <p className="hidden text-xs text-slate sm:block">{t('dropPhoto')}</p>
                  </>
                ) : null}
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
              {photos.length > 0 ? (
                <button type="button" onClick={() => void scan(photos)} className={PRIMARY_BUTTON}>
                  {isLong ? <QrCodeIcon aria-hidden className="size-5" /> : null}
                  {isLong ? t('photosDone') : t('readReceipt')}
                </button>
              ) : null}
              <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onPicked} />
              <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={onPicked} />
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.CloseUp ? (
            <div className="mt-4 flex flex-col gap-4">
              {state.error ? <FormBanner tone="error">{state.error}</FormBanner> : null}
              <div className="flex flex-col items-center gap-3 rounded-card border-2 border-teal bg-teal-soft px-4 py-8 text-center">
                <span className="rounded-card bg-teal p-3 text-paper">
                  <QrCodeIcon aria-hidden className="size-12" />
                </span>
                <p className="text-xl font-semibold tracking-tight">{t('closeUpTitle')}</p>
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
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={startOver} className={SECONDARY_BUTTON}>
                  {t('startOver')}
                </button>
                <button type="button" onClick={cancel} className={SECONDARY_BUTTON}>
                  {t('changePhotos')}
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
                  <ScanSummaryCard receipt={receipt} />
                  {productCount > 0 ? (
                    <MyProductsSwitch
                      pickedCount={pickedCount}
                      productCount={productCount}
                      onToggleAll={(isAll) => setPick({ isAll, except: [] })}
                    />
                  ) : null}
                  {receipt.saved ? (
                    <FormBanner tone="success">{t('savedBefore')}</FormBanner>
                  ) : problem ? (
                    <FormBanner tone="error">
                      {problem} {t('notCounted')}
                    </FormBanner>
                  ) : null}
                  {problem && RECEIPT_PHOTO_READ_ENABLED && lastScan && !lastScan.viaPhoto ? (
                    <div className="flex flex-col items-start gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const scanned = lastScan;
                          if (!scanned) return;
                          // this receipt only: the "always" tick stays as it is
                          void uploadPhotos(scanned.files, scanned.qrPayloadBase64, startRun());
                        }}
                        className={SECONDARY_BUTTON}
                      >
                        {t('readWithGemini')}
                      </button>
                      <p className="text-xs text-slate">{t('readWithGeminiHint')}</p>
                    </div>
                  ) : null}
                  <ReceiptLineList receipt={receipt} selection={selection} />
                  {lastScan?.lines?.length && !lastScan.viaPhoto ? (
                    <details className="text-sm">
                      <summary className="cursor-pointer rounded-control py-1 text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal">
                        {t('scannedText', { count: lastScan.lines.length })}
                      </summary>
                      <p className="mt-2 rounded-card border border-line p-3 font-mono text-xs break-words whitespace-pre-line text-foreground">
                        {lastScan.lines.join('\n')}
                      </p>
                    </details>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          {state.step === ReceiptScanStepEnum.Saved ? (
            <ScanSavedCard receipt={receipt} addedCount={state.addedCount} onOpenMine={onClose} />
          ) : null}
          </div>

          {/* under the scrolling part, so Save is always in reach */}
          {state.step === ReceiptScanStepEnum.Result && receipt ? (
            <div className="flex shrink-0 flex-col gap-3 border-t border-line px-5 py-4 sm:px-6">
              {saveError ? (
                <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(saveError, t(SAVE_FAILED_KEY))}</FormBanner>
              ) : null}
              <div className="flex flex-col gap-2 sm:flex-row-reverse">
                {problem ? (
                  <button type="button" onClick={startOver} disabled={isSaving} className={`${PRIMARY_BUTTON} disabled:opacity-60`}>
                    <CameraIcon aria-hidden className="size-5" />
                    {t('retake')}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={isSaving}
                  className={`${problem ? SECONDARY_BUTTON : PRIMARY_BUTTON} disabled:opacity-60`}
                >
                  {isSaving ? t('saving') : problem ? t('saveAnyway') : t('save')}
                </button>
              </div>
            </div>
          ) : null}
          {state.step === ReceiptScanStepEnum.Saved ? (
            <div className="flex shrink-0 flex-col gap-2 border-t border-line px-5 py-4 sm:flex-row-reverse sm:px-6">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push(`/receipts/${state.receiptId}`);
                }}
                className={PRIMARY_BUTTON}
              >
                {t('viewReceipt')}
              </button>
              <button type="button" onClick={startOver} className={SECONDARY_BUTTON}>
                {t('scanAnother')}
              </button>
            </div>
          ) : null}
          {previewIndex !== undefined && photos[previewIndex] ? (
            <ReceiptPhotoModal
              photos={photos}
              index={previewIndex}
              onClose={() => setPreviewIndex(undefined)}
              onReplace={canChangePhotos ? openReplace : undefined}
              onRemove={canChangePhotos ? removePhoto : undefined}
            />
          ) : null}
          <input ref={replaceInput} type="file" accept="image/*" hidden onChange={onReplacePicked} />
        </DialogPanel>
      </div>
    </Dialog>
  );
};
