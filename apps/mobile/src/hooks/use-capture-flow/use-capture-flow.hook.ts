import { ApiError } from '@smetka/api-client';
import { useCallback, useReducer } from 'react';

import { useUploadReceiptMutation } from '@/api/queries/receipts/receipts.queries';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { qrPayloadToBase64 } from '@/utils/helpers/qr-payload.helpers';
import { OcrServices } from '@/utils/services/ocr.services';

import { CAPTURE_OCR_FAILED_MESSAGE, CAPTURE_UPLOAD_FAILED_MESSAGE } from './use-capture-flow.constants';
import { captureReducer, INITIAL_CAPTURE_STATE } from './use-capture-flow.helpers';
import { CaptureStepEnum } from './use-capture-flow.types';

export const useCaptureFlow = () => {
  const uploadMutation = useUploadReceiptMutation();

  const [state, dispatch] = useReducer(captureReducer, INITIAL_CAPTURE_STATE);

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
      dispatch({ type: 'ocr-failed', error: CAPTURE_OCR_FAILED_MESSAGE });
    }
  }, []);

  const onUpload = useCallback(async () => {
    if (state.step !== CaptureStepEnum.Review) return;
    dispatch({ type: 'upload-started' });
    try {
      const receipt = await uploadMutation.mutateAsync({
        qrPayloadBase64: state.qrPayloadBase64,
        ocrLines: state.lines,
      });
      dispatch({ type: 'upload-succeeded', receipt });
    } catch (error) {
      const message = ErrorHelpers.getApiErrorMessage(error, CAPTURE_UPLOAD_FAILED_MESSAGE);
      // 422: the server couldn't parse the QR payload at all
      if (error instanceof ApiError && error.status === 422) {
        dispatch({ type: 'qr-rejected', error: message });
      } else {
        dispatch({ type: 'upload-failed', error: message });
      }
    }
  }, [state, uploadMutation]);

  const onRetakePhoto = useCallback(() => dispatch({ type: 'retake-photo' }), []);

  const onRestart = useCallback(() => dispatch({ type: 'restart' }), []);

  return { state, onQrScanned, onPhotoTaken, onUpload, onRetakePhoto, onRestart };
};
