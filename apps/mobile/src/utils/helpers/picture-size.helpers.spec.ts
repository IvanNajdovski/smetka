import { describe, expect, it } from 'vitest';

import { pickReceiptPictureSize } from './picture-size.helpers';

describe('pickReceiptPictureSize', () => {
  it('takes the size closest to 2000 px on the long side', () => {
    expect(pickReceiptPictureSize(['4000x3000', '2048x1536', '1920x1080', '640x480'])).toBe('2048x1536');
  });

  it('takes the larger picture when long sides tie', () => {
    expect(pickReceiptPictureSize(['1920x1080', '1920x1440'])).toBe('1920x1440');
  });

  it('skips iOS presets', () => {
    expect(pickReceiptPictureSize(['3840x2160', '1920x1080', '1280x720', 'Photo', 'High'])).toBe('1920x1080');
  });

  it('is undefined when nothing fits', () => {
    expect(pickReceiptPictureSize(['4000x3000', '640x480', 'Photo'])).toBeUndefined();
  });
});
