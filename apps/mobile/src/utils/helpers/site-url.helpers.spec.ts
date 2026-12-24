import { describe, expect, it } from 'vitest';

import { LegalPageEnum, legalUrl } from './site-url.helpers';

describe('legalUrl', () => {
  it.each([
    ['mk', 'https://smetka.mk/privacy'],
    ['en', 'https://smetka.mk/en/privacy'],
    ['sq', 'https://smetka.mk/sq/privacy'],
  ])('opens the page in the app language (%s)', (locale, url) => {
    expect(legalUrl(LegalPageEnum.Privacy, locale)).toBe(url);
  });
});
