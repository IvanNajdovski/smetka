import { describe, expect, it, vi } from 'vitest';

import { laterStamp, saveLatest, type ILatestEdit } from './ShoppingList.context.sync';

describe('laterStamp', () => {
  it('never goes back when answers arrive out of order', () => {
    expect(laterStamp(undefined, '2026-12-22T10:00:00.000Z')).toBe('2026-12-22T10:00:00.000Z');
    expect(laterStamp('2026-12-22T10:00:00.000Z', '2026-12-22T10:00:00.005Z')).toBe('2026-12-22T10:00:00.005Z');
    expect(laterStamp('2026-12-22T10:00:00.005Z', '2026-12-22T10:00:00.000Z')).toBe('2026-12-22T10:00:00.005Z');
  });
});

describe('saveLatest', () => {
  const setup = () => {
    const answers: { value: number; ok: () => void; fail: () => void }[] = [];
    const running = new Map<string, ILatestEdit<number>>();
    const onFailed = vi.fn();
    let active = true;
    const save = (value: number, confirmed: number) =>
      saveLatest({
        running,
        id: 'trip',
        value,
        confirmed,
        write: (v) => new Promise<void>((resolve, reject) => answers.push({ value: v, ok: resolve, fail: () => reject(new Error('offline')) })),
        onFailed,
        isActive: () => active,
      });
    return { answers, running, onFailed, save, signOut: () => (active = false) };
  };

  it('puts the confirmed value back when the only edit fails', async () => {
    const { answers, onFailed, save, running } = setup();
    const done = save(500, 300);
    answers[0].fail();
    await done;
    expect(onFailed).toHaveBeenCalledExactlyOnceWith(300);
    expect(running.size).toBe(0);
  });

  it('a late failure leaves a newer edit alone and sends it', async () => {
    const { answers, onFailed, save } = setup();
    const done = save(500, 300);
    void save(700, 500);
    expect(answers).toHaveLength(1);
    answers[0].fail();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    expect(answers[1].value).toBe(700);
    answers[1].ok();
    await done;
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('goes back to the last saved edit, not the first value', async () => {
    const { answers, onFailed, save } = setup();
    const done = save(500, 300);
    void save(700, 500);
    answers[0].ok();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1].fail();
    await done;
    expect(onFailed).toHaveBeenCalledExactlyOnceWith(500);
  });

  it('sends and reports nothing after a sign-out', async () => {
    const { answers, onFailed, save, signOut } = setup();
    const done = save(500, 300);
    void save(700, 500);
    signOut();
    answers[0].fail();
    await done;
    expect(answers).toHaveLength(1);
    expect(onFailed).not.toHaveBeenCalled();
  });
});
