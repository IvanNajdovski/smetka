import { describe, expect, it } from 'vitest';

import { corsOrigins, DEFAULT_CORS_ORIGINS } from './cors.helpers.js';

describe('corsOrigins', () => {
  it('defaults to the site when unset or blank', () => {
    expect(corsOrigins(undefined)).toEqual(DEFAULT_CORS_ORIGINS);
    expect(corsOrigins(' , ')).toEqual(DEFAULT_CORS_ORIGINS);
  });

  it('reads a comma-separated list, trimmed, without trailing slashes', () => {
    expect(corsOrigins(' https://smetka.mk/ ,http://localhost:3000')).toEqual([
      'https://smetka.mk',
      'http://localhost:3000',
    ]);
  });
});
