import { recognizeText } from '@infinitered/react-native-mlkit-text-recognition';

import { ocrResultToRows } from '@/utils/helpers/ocr-lines.helpers';

/**
 * On-device OCR via Google ML Kit (Infinite Red's Expo module), no network
 * call. Needs a development build — the native module isn't in Expo Go.
 * See apps/mobile/CLAUDE.md for the library choice and its one big caveat:
 * ML Kit's on-device recognizer is Latin-script only, so Cyrillic text on
 * the receipt (ВКУПЕН ПРОМЕТ, ДАТУМ, VAT letters Б/В/Г) may come back as
 * Latin look-alikes or be dropped.
 */
export class OcrServices {
  /** `photoUri` is the `file://` URI expo-camera's takePictureAsync returns. */
  static async recognizeReceiptRows(photoUri: string): Promise<string[]> {
    const result = await recognizeText(photoUri);
    return ocrResultToRows(result);
  }
}
