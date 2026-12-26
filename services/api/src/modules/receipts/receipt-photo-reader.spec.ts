import { describe, expect, it, vi } from 'vitest';

import {
  isReceiptPhotoReadEnabled,
  parseModelLines,
  readReceiptPhoto,
  ReceiptPhotoReadError,
  receiptPhotoKey,
  receiptPhotoModels,
} from './receipt-photo-reader.helpers.js';

const answer = (lines: string[]) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lines }) }] } }] }), {
    status: 200,
  });
const env = { RECEIPT_PHOTO_READ_ENABLED: 'true', RECEIPT_GEMINI_API_KEY: 'test-key' } as NodeJS.ProcessEnv;

describe('receipt photo reader', () => {
  it('is on only with the flag and a key', () => {
    expect(isReceiptPhotoReadEnabled(env)).toBe(true);
    expect(isReceiptPhotoReadEnabled({ RECEIPT_GEMINI_API_KEY: 'k' } as NodeJS.ProcessEnv)).toBe(false);
    expect(isReceiptPhotoReadEnabled({ RECEIPT_PHOTO_READ_ENABLED: 'true' } as NodeJS.ProcessEnv)).toBe(false);
  });

  it('uses the free key in development only, and the paid one first', () => {
    const free = { RECEIPT_PHOTO_READ_ENABLED: 'true', GEMINI_API_KEY: 'free' } as NodeJS.ProcessEnv;
    expect(receiptPhotoKey(free)).toBe('free');
    expect(receiptPhotoKey({ ...free, RECEIPT_GEMINI_API_KEY: 'paid' })).toBe('paid');
    expect(receiptPhotoKey({ ...free, NODE_ENV: 'production' })).toBe('');
    expect(isReceiptPhotoReadEnabled({ ...free, NODE_ENV: 'production' })).toBe(false);
  });

  it('fails when the prepaid credit is spent', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 402 }));
    await expect(readReceiptPhoto('x', { env, fetchImpl: fetchImpl as unknown as typeof fetch, retryDelayMs: 0 })).rejects.toThrow(
      ReceiptPhotoReadError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2); // once a model, no retry
  });

  it('takes models from RECEIPT_PHOTO_MODELS, else the defaults', () => {
    expect(receiptPhotoModels({ RECEIPT_PHOTO_MODELS: ' a , b ' } as NodeJS.ProcessEnv)).toEqual(['a', 'b']);
    expect(receiptPhotoModels({} as NodeJS.ProcessEnv)[0]).toBe('gemini-3.5-flash-lite');
  });

  it('reads lines out of a JSON answer, dropping blanks', () => {
    expect(parseModelLines('```json\n{"lines": ["ВКУПЕН ПРОМЕТ   1077,00", " ", 5]}\n```')).toEqual(['ВКУПЕН ПРОМЕТ   1077,00']);
    expect(() => parseModelLines('no json')).toThrow(ReceiptPhotoReadError);
  });

  it('retries an overloaded model, then moves to the next', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(answer(['КАМ ДОО', 'ВКУПЕН ПРОМЕТ   179,00']));
    const lines = await readReceiptPhoto('aGk=', { env, fetchImpl, retryDelayMs: 0 });
    expect(lines).toEqual(['КАМ ДОО', 'ВКУПЕН ПРОМЕТ   179,00']);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(String(fetchImpl.mock.calls[2][0])).toContain('gemini-3.1-flash-lite');
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body as string);
    expect(body.contents[0].parts[1].inline_data).toEqual({ mime_type: 'image/jpeg', data: 'aGk=' });
  });

  it('gives up with ReceiptPhotoReadError when every model fails', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('', { status: 400 }));
    await expect(readReceiptPhoto('aGk=', { env, fetchImpl, retryDelayMs: 0 })).rejects.toThrow('HTTP 400');
    expect(fetchImpl).toHaveBeenCalledTimes(2); // one try per model: a 400 isn't retried
  });
});
