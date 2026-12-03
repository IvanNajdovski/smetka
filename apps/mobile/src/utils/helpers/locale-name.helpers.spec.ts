import { describe, expect, it } from 'vitest';

import { localName } from './locale-name.helpers';

describe('localName', () => {
  const names = { mk: 'Млеко', en: 'Milk' };

  it('falls back like the site: sq -> en -> mk, en -> mk', () => {
    expect(localName('mk', names)).toBe('Млеко');
    expect(localName('en', names)).toBe('Milk');
    expect(localName('sq', names)).toBe('Milk');
    expect(localName('sq', { ...names, sq: 'Qumësht' })).toBe('Qumësht');
    expect(localName('en', { mk: 'Млеко' })).toBe('Млеко');
  });
});
