import { requireNativeModule } from 'expo';

import { groupOcrLinesIntoRows, type IOcrLine } from '@/utils/helpers/ocr-lines.helpers';

interface IVisionTextModule {
  recognizeLines: (photoUri: string) => Promise<IOcrLine[]>;
}

const VisionText = requireNativeModule<IVisionTextModule>('VisionText');

/**
 * The iPhone's side of ocr.services.ts: Apple Vision through the local module
 * modules/vision-text. ML Kit stays out of the iOS app, because Google ships
 * no arm64 simulator build of it (see apps/mobile/CLAUDE.md, OCR).
 */
export class OcrServices {
  /** `photoUri` is the `file://` URI expo-camera's takePictureAsync returns. */
  static async recognizeReceiptRows(photoUri: string): Promise<string[]> {
    return groupOcrLinesIntoRows(await VisionText.recognizeLines(photoUri));
  }
}
