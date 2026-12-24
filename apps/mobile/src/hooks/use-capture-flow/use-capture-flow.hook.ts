import { ApiError } from '@smetka/api-client';
import type { IReceipt, IReceiptWithLines } from '@smetka/shared-types';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useReducer, useRef } from 'react';

import {
  RECEIPTS_QUERY_KEY,
  useSaveReceiptMutation,
  useUploadReceiptMutation,
} from '@/api/queries/receipts/receipts.queries';
import * as receiptsService from '@/api/services/receipts/receipts.service';
import { qrPayloadToBase64 } from '@/utils/helpers/qr-payload.helpers';
import { OcrServices } from '@/utils/services/ocr.services';

import { captureReducer, DRAFT_LOAD_WAITS_MS, INITIAL_CAPTURE_STATE, retry } from './use-capture-flow.helpers';
import { CaptureErrorEnum, CaptureStepEnum } from './use-capture-flow.types';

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

  const [state, dispatch] = useReducer(captureReducer, INITIAL_CAPTURE_STATE);

  const discardDraft = useCallback(() => {
    runRef.current += 1;
    const draftId = draftIdRef.current;
    draftIdRef.current = undefined;
    if (draftId) void receiptsService.discardDraft(draftId).catch(() => undefined);
  }, []);

  /** `data` is expo-camera's decoded QR string — see qr-payload.helpers.ts for why it can't be raw bytes. */
  const onQrScanned = useCallback((data: string) => {
    dispatch({ type: 'qr-scanned', qrPayloadBase64: qrPayloadToBase64(data) });
  }, []);

  const onPhotoTaken = useCallback(async (photoUri: string) => {
    dispatch({ type: 'photo-taken' });
    try {
      const lines = await OcrServices.recognizeReceiptRows(photoUri);
      dispatch({ type: 'ocr-succeeded', lines });
    } catch {
      dispatch({ type: 'ocr-failed', error: CaptureErrorEnum.OcrFailed });
    }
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
        // without its lines nothing could be matched: back to Send, which
        // replaces this draft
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

  const onUpload = useCallback(async () => {
    if (state.step !== CaptureStepEnum.Review) return;
    dispatch({ type: 'upload-started' });
    const run = runRef.current;
    let uploaded: IReceipt;
    try {
      uploaded = await uploadMutation.mutateAsync({
        qrPayloadBase64: state.qrPayloadBase64,
        ocrLines: state.lines,
        draft: true,
      });
    } catch (error) {
      // 422: the server couldn't parse the QR payload at all
      if (error instanceof ApiError && error.status === 422) {
        dispatch({ type: 'qr-rejected', error: CaptureErrorEnum.QrRejected });
      } else {
        dispatch({ type: 'upload-failed', error: CaptureErrorEnum.UploadFailed });
      }
      return;
    }
    // left while it uploaded: throw the draft away
    if (runRef.current !== run) {
      if (!uploaded.saved) void receiptsService.discardDraft(uploaded.id).catch(() => undefined);
      return;
    }
    await matchLines(uploaded, run);
  }, [state, uploadMutation, matchLines]);

  /**
   * Save: the server keeps the receipt and follows its products but for the
   * unticked ones, both or neither. True when it went through and the user
   * is still here.
   */
  const onSave = useCallback(
    async (notFollowed: string[]) => {
      if (state.step !== CaptureStepEnum.Result) return false;
      const run = runRef.current;
      // from here on it's no longer a draft to throw away
      const draftId = draftIdRef.current;
      draftIdRef.current = undefined;
      try {
        await saveMutation.mutateAsync({ receiptId: state.receipt.id, notFollowed });
      } catch {
        if (runRef.current === run) draftIdRef.current = draftId;
        // left meanwhile: throw it away now (a Save that did land stays saved)
        else if (draftId) void receiptsService.discardDraft(draftId).catch(() => undefined);
        return false; // shown under the lines; Save can be pressed again
      }
      return runRef.current === run;
    },
    [state, saveMutation],
  );

  const onRetakePhoto = useCallback(() => {
    discardDraft();
    dispatch({ type: 'retake-photo' });
  }, [discardDraft]);

  const onRestart = useCallback(() => {
    discardDraft();
    dispatch({ type: 'restart' });
  }, [discardDraft]);

  // leaving the screen without Save
  useEffect(() => discardDraft, [discardDraft]);

  return {
    state,
    isSaving: saveMutation.isPending,
    saveError: saveMutation.error,
    onQrScanned,
    onPhotoTaken,
    onUpload,
    onSave,
    onRetakePhoto,
    onRestart,
  };
};
