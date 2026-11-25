import sharp from 'sharp';

/** Logos drawn in light or white ink on a transparent background (Nescafé,
 *  Bacardi, Stokomak) vanish on the light plate every other logo sits on,
 *  so they get a dark one (`logo_on_dark`). Measured on a 96 px copy:
 *  - the border must be mostly transparent (a logo with its own background
 *    reads on any plate);
 *  - "ink on white" is the share of pixels a white plate would show
 *    (opaque and not near-white), "ink on dark" the share a dark plate
 *    would show (opaque and not near-black);
 *  - dark wins when it shows clearly more ink (1.6x) and white shows little
 *    (under 20%). Tuned by eye on all 1,822 logos (2026-11-24): 67 hits,
 *    every one of them reads well on dark. */
export const LOGO_TONE_SAMPLE_PX = 96;
const ALPHA_OPAQUE = 128;
const NEAR_WHITE = 0.8;
const NEAR_BLACK = 0.25;
const MIN_CLEAR_BORDER = 0.5;
const DARK_ADVANTAGE = 1.6;
const MAX_INK_ON_WHITE = 0.2;

/** `data` is raw RGBA, `width` x `height` */
export function logoNeedsDarkPlate(data: Uint8Array, width: number, height: number): boolean {
  let total = 0;
  let border = 0;
  let borderClear = 0;
  let inkOnWhite = 0;
  let inkOnDark = 0;
  for (let i = 0; i < data.length; i += 4) {
    total++;
    const px = (i / 4) % width;
    const py = Math.floor(i / 4 / width);
    const alpha = data[i + 3];
    if (px === 0 || py === 0 || px === width - 1 || py === height - 1) {
      border++;
      if (alpha < ALPHA_OPAQUE) borderClear++;
    }
    if (alpha < ALPHA_OPAQUE) continue;
    const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    if (lum <= NEAR_WHITE) inkOnWhite++;
    if (lum >= NEAR_BLACK) inkOnDark++;
  }
  if (!total || !border || borderClear / border <= MIN_CLEAR_BORDER) return false;
  const white = inkOnWhite / total;
  const dark = inkOnDark / total;
  return dark > DARK_ADVANTAGE * white && white < MAX_INK_ON_WHITE;
}

/** reads a stored logo (webp, png, svg...) and measures it; false when it
 *  can't be read, so a logo never loses its plate over a decoding error */
export async function logoFileNeedsDarkPlate(path: string): Promise<boolean> {
  try {
    const { data, info } = await sharp(path, { density: 72 })
      .resize(LOGO_TONE_SAMPLE_PX, LOGO_TONE_SAMPLE_PX, { fit: 'inside' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return logoNeedsDarkPlate(data, info.width, info.height);
  } catch {
    return false;
  }
}
