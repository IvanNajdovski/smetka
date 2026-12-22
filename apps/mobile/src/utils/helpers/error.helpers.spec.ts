import { ApiError } from '@smetka/api-client';
import { describe, expect, it } from 'vitest';

import { ErrorHelpers } from './error.helpers';

describe('ErrorHelpers.isMissing', () => {
  it('is only the API saying it does not exist, never a failure worth retrying', () => {
    expect(ErrorHelpers.isMissing(new ApiError(404, undefined))).toBe(true);
    expect(ErrorHelpers.isMissing(new ApiError(400, undefined))).toBe(true);
    expect(ErrorHelpers.isMissing(new ApiError(500, undefined))).toBe(false);
    expect(ErrorHelpers.isMissing(new ApiError(429, undefined))).toBe(false);
    expect(ErrorHelpers.isMissing(new TypeError('Network request failed'))).toBe(false);
    expect(ErrorHelpers.isMissing(null)).toBe(false);
  });
});
