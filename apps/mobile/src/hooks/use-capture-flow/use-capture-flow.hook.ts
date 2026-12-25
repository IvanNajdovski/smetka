import type { IReceipt, IReceiptWithLines } from '@smetka/shared-types';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import {
  RECEIPTS_QUERY_KEY,
  useSaveReceiptMutation,
  useUploadReceiptMutation,
} from '@/api/queries/receipts/receipts.queries';
import * as receiptsService from '@/api/services/receipts/receipts.service';
import { looksLikeReceipt } from '@/utils/helpers/ocr-lines.helpers';
import { qrPayloadToBase64 } from '@/utils/helpers/qr-payload.helpers';
import { OcrServices } from '@/utils/services/ocr.services';

import {
  captureReducer,
  DRAFT_LOAD_WAITS_MS,
  INITIAL_CAPTURE_STATE,
  retry,
  toScanInput,
  uploadErrorToAction,
  withoutPhotos,
} from './use-capture-flow.helpers';
import { CaptureErrorEnum, CaptureStepEnum } from './use-capture-flow.types';
import type { IReceiptPage, IReceiptPhoto, TCaptureState } from './use-capture-flow.types';

// apps/web's receipt scan: the receipt goes up as a draft, its lines are
// matched one at a time (so the screen can say which), and only Save keeps
// it. Leaving any other way (close, start over, retake) deletes the draft;
// a receipt saved before stays.
export const useCaptureFlow = () => {
  const queryClient = useQueryClient();
  const uploadMutation = useUploadReceiptMutation();
  const saveMutation = useSaveReceiptMutation();

  // the unsaved draft's id, deleted if the user leaves without Save
  const draftIdRef = useRef<string>(undefined);
  // bumped when the user leaves the scan (close, start over, retake), so a
  // late upload or matching loop of the old one stops instead of acting on
  // the new one
  const runRef = useRef(0);
  // the code step already being sent, so one scan is one upload
  const sentStateRef = useRef<TCaptureState>(undefined);

  const [state, dispatch] = useReducer(captureReducer, INITIAL_CAPTURE_STATE);
  // a long receipt: the camera stays on photos until the user says that was the last
  const [isLong, setIsLong] = useState(false);

  const discardDraft = useCallback(() => {
    runRef.current += 1;
    const draftId = draftIdRef.current;
    draftIdRef.current = undefined;
    if (draftId) void receiptsService.discardDraft(draftId).catch(() => undefined);
  }, []);

  // a line that fails stays unmatched, for the suggestions
  const matchLines = useCallback(
    async (uploaded: IReceipt, run: number) => {
      if (uploaded.saved) return dispatch({ type: 'upload-succeeded', receipt: uploaded });
      draftIdRef.current = uploaded.id;
      let draft: IReceiptWithLines;
      try {
        draft = await retry(() => receiptsService.getReceipt(uploaded.id), DRAFT_LOAD_WAITS_MS);
      } catch {
        // without its lines nothing could be matched: Try again sends
        // it once more, replacing this draft
        if (runRef.current === run) dispatch({ type: 'upload-failed', error: CaptureErrorEnum.UploadFailed });
        return;
      }
      if (runRef.current !== run) return;
      const pending = draft.lines.filter((line) => !line.goldProductId);
      const lines = [...draft.lines];
      for (const [index, line] of pending.entries()) {
        if (runRef.current !== run) return;
        dispatch({ type: 'matching', receipt: uploaded, done: index, total: pending.length, current: line.rawString });
        try {
          const resolved = await receiptsService.resolveReceiptLine(uploaded.id, line.id);
          lines[lines.findIndex((l) => l.id === line.id)] = resolved;
        } catch {
          // left for the suggestions
        }
      }
      if (runRef.current !== run) return;
      queryClient.setQueryData<IReceiptWithLines>([...RECEIPTS_QUERY_KEY, uploaded.id], {
        ...draft,
        lines,
        matchedCount: lines.filter((line) => line.goldProductId).length,
      });
      dispatch({ type: 'upload-succeeded', receipt: uploaded });
    },
    [queryClient],
  );

  // with a photo the server has Gemini read it first, which takes several seconds
  const send = useCallback(
    async (qrPayloadBase64: string, pages: IReceiptPage[], run: number) => {
      let uploaded: IReceipt;
      try {
        uploaded = await uploadMutation.mutateAsync({ qrPayloadBase64, ...toScanInput(pages), draft: true });
      } catch (error) {
        if (runRef.current === run) dispatch(uploadErrorToAction(error));
        return;
      }
      // left while it uploaded: throw the draft away
      if (runRef.current !== run) {
        if (!uploaded.saved) void receiptsService.discardDraft(uploaded.id).catch(() => undefined);
        return;
      }
      await matchLines(uploaded, run);
    },
    [uploadMutation, matchLines],
  );

  /**
   * The phone reads every photo first: one that isn't a receipt is never sent,
   * not even to Gemini. `base64` only comes when the user allows Gemini;
   * without it that text is what goes up.
   */
  const onPhotoTaken = useCallback(
    async ({ uri, base64 }: IReceiptPhoto) => {
      if (state.step !== CaptureStepEnum.Photo) return;
      const run = runRef.current;
      dispatch({ type: 'recognizing' });
      let ocrLines: string[];
      try {
        ocrLines = await OcrServices.recognizeReceiptRows(uri);
      } catch {
        if (runRef.current === run) dispatch({ type: 'ocr-failed', error: CaptureErrorEnum.OcrFailed });
        return;
      }
      if (runRef.current !== run) return;
      if (ocrLines.length === 0) return dispatch({ type: 'ocr-failed', error: CaptureErrorEnum.NoText });
      if (!looksLikeReceipt(ocrLines, (state.retakeIndex ?? state.pages.length) > 0)) return dispatch({ type: 'ocr-failed', error: CaptureErrorEnum.NotAReceipt });
      dispatch({ type: 'read', page: { uri, ocrLines, photoJpegBase64: base64 }, isLong });
    },
    [state, isLong],
  );

  /** `data` is expo-camera's decoded QR string — see qr-payload.helpers.ts for why it can't be raw bytes. */
  const onQrScanned = useCallback(
    async (data: string) => {
      // the camera reports the code many times a second, also before the next render
      if (state.step !== CaptureStepEnum.ScanQr || sentStateRef.current === state) return;
      sentStateRef.current = state;
      const qrPayloadBase64 = qrPayloadToBase64(data);
      dispatch({ type: 'qr-scanned', qrPayloadBase64 });
      await send(qrPayloadBase64, state.pages, runRef.current);
    },
    [state, send],
  );

  const onSendAgain = useCallback(async () => {
    if (state.step !== CaptureStepEnum.SendFailed) return;
    dispatch({ type: 'upload-retried' });
    await send(state.qrPayloadBase64, state.pages, runRef.current);
  }, [state, send]);

  // the photos can't be read today: the phone read them too, less precisely
  const onReadOnPhone = useCallback(async () => {
    if (state.step !== CaptureStepEnum.SendFailed) return;
    dispatch({ type: 'upload-retried', onPhone: true });
    await send(state.qrPayloadBase64, withoutPhotos(state.pages), runRef.current);
  }, [state, send]);

  /**
   * Save: the server keeps the receipt and follows its products but for the
   * unticked ones, both or neither.
   */
  const onSave = useCallback(
    async (notFollowed: string[]) => {
      if (state.step !== CaptureStepEnum.Result) return;
      const run = runRef.current;
      // from here on it's no longer a draft to throw away
      const draftId = draftIdRef.current;
      draftIdRef.current = undefined;
      try {
        const { id, addedCount } = await saveMutation.mutateAsync({ receiptId: state.receipt.id, notFollowed });
        if (runRef.current === run) dispatch({ type: 'saved', receiptId: id, addedCount });
      } catch {
        if (runRef.current === run) draftIdRef.current = draftId;
        // left meanwhile: throw it away now (a Save that did land stays saved)
        else if (draftId) void receiptsService.discardDraft(draftId).catch(() => undefined);
        // the error is shown under the lines; Save can be pressed again
      }
    },
    [state, saveMutation],
  );

  // one photo wasn't enough: it's a long receipt after all
  const onAddPhoto = useCallback(() => {
    setIsLong(true);
    dispatch({ type: 'add-photo' });
  }, []);

  const onPhotosDone = useCallback(() => dispatch({ type: 'photos-done' }), []);

  const onRetake = useCallback((index: number) => dispatch({ type: 'retake', index }), []);

  const onKeepPhoto = useCallback(() => dispatch({ type: 'keep-photo', isLong }), [isLong]);

  const onRemovePhoto = useCallback((index: number) => dispatch({ type: 'remove', index }), []);

  const onRestart = useCallback(() => {
    discardDraft();
    setIsLong(false);
    dispatch({ type: 'restart' });
  }, [discardDraft]);

  // leaving the screen without Save
  useEffect(() => discardDraft, [discardDraft]);

  return {
    state,
    isLong,
    isSaving: saveMutation.isPending,
    saveError: saveMutation.error,
    onQrScanned,
    onPhotoTaken,
    onSendAgain,
    onReadOnPhone,
    onSave,
    onLongChange: setIsLong,
    onAddPhoto,
    onPhotosDone,
    onRetake,
    onKeepPhoto,
    onRemovePhoto,
    onRestart,
  };
};
