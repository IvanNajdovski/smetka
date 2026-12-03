import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClient, ApiError } from './client';

const BASE_URL = 'http://api.test';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('ApiClient receipt methods', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let client: ApiClient;

  beforeEach(() => {
    fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    client = new ApiClient({ baseUrl: BASE_URL, getAuthToken: async () => 'token-123' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const lastCall = () => {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    return { url, init, headers: init.headers as Record<string, string> };
  };

  it('uploadReceipt POSTs the JSON body with a bearer token', async () => {
    const input = { qrPayloadBase64: 'QUMxMjM=', ocrLines: ['line 1', 'line 2'] };
    await client.uploadReceipt(input);

    const { url, init, headers } = lastCall();
    expect(url).toBe(`${BASE_URL}/receipts`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(input);
    expect(headers.Authorization).toBe('Bearer token-123');
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('a POST with nothing to send still carries a JSON "{}" body (bodyless POSTs got 415 on smetka.mk)', async () => {
    await client.followProduct('gold-1');

    const { url, init, headers } = lastCall();
    expect(url).toBe(`${BASE_URL}/watchlist/gold-1`);
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{}');
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('listReceipts sends limit/offset only when given', async () => {
    await client.listReceipts();
    expect(lastCall().url).toBe(`${BASE_URL}/receipts`);

    await client.listReceipts({ limit: 20, offset: 40 });
    expect(lastCall().url).toBe(`${BASE_URL}/receipts?limit=20&offset=40`);

    await client.listReceipts({ offset: 0 });
    expect(lastCall().url).toBe(`${BASE_URL}/receipts?offset=0`);
  });

  it('listReceipts is a bodyless GET (no JSON Content-Type)', async () => {
    await client.listReceipts();
    const { init, headers } = lastCall();
    expect(init.method).toBe('GET');
    expect(headers['Content-Type']).toBeUndefined();
  });

  it('getReceipt encodes the id into the path', async () => {
    await client.getReceipt('abc/def');
    expect(lastCall().url).toBe(`${BASE_URL}/receipts/abc%2Fdef`);
  });

  it('getReceiptLineSuggestions hits the line suggestions path', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    await client.getReceiptLineSuggestions('r1', 'l1');
    expect(lastCall().url).toBe(`${BASE_URL}/receipts/r1/lines/l1/suggestions`);
  });

  it('matchReceiptLine posts the picked listing', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'l1' }));
    await client.matchReceiptLine('r1', 'l1', { silverProductId: 's1' });
    const { url, init } = lastCall();
    expect(url).toBe(`${BASE_URL}/receipts/r1/lines/l1/match`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ silverProductId: 's1' });
  });

  it('getSpendingSummary hits /receipts/spending', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ months: [], topProducts: [] }));
    await expect(client.getSpendingSummary()).resolves.toEqual({ months: [], topProducts: [] });
    expect(lastCall().url).toBe(`${BASE_URL}/receipts/spending`);
  });

  it('throws ApiError with status and body on a non-2xx response', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Receipt not found' }, 404));
    const error = await client.getReceipt('missing').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, body: { message: 'Receipt not found' } });
  });

  it('omits the Authorization header when there is no token', async () => {
    client = new ApiClient({ baseUrl: BASE_URL, getAuthToken: () => undefined });
    await client.getSpendingSummary();
    expect(lastCall().headers.Authorization).toBeUndefined();
  });
});
