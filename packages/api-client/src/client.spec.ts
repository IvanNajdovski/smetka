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

  it.each([true, false])('saves a favourite with notify=%s in one request', async (notify) => {
    await client.followProduct('gold-1', notify);
    expect(JSON.parse(lastCall().init.body as string)).toEqual({ notify });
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

  it('asks for one month of spending, its first days, and what is behind a category', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ items: [] }));
    await client.getSpendingBreakdown('2026-12');
    expect(lastCall().url).toBe(`${BASE_URL}/receipts/spending/breakdown?month=2026-12`);
    await client.getSpendingBreakdown('2026-11', 15);
    expect(lastCall().url).toBe(`${BASE_URL}/receipts/spending/breakdown?month=2026-11&days=15`);
    await client.getSpendingItems({ month: '2026-12' });
    expect(lastCall().url).toBe(`${BASE_URL}/receipts/spending/items?month=2026-12`);
    await client.getSpendingItems({ month: '2026-12', categoryId: 'c1' });
    expect(lastCall().url).toBe(`${BASE_URL}/receipts/spending/items?month=2026-12&categoryId=c1`);
    await client.listReceipts({ month: '2026-12' });
    expect(lastCall().url).toBe(`${BASE_URL}/receipts?month=2026-12`);
  });

  it('getInflationByChain hits /receipts/inflation-by-chain', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ products: 0, chains: [] }));
    await expect(client.getInflationByChain()).resolves.toEqual({ products: 0, chains: [] });
    expect(lastCall().url).toBe(`${BASE_URL}/receipts/inflation-by-chain`);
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

describe('ApiClient session refresh', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let tokens: { accessToken?: string; refreshToken?: string };
  let cleared: number;
  let client: ApiClient;

  beforeEach(() => {
    tokens = { accessToken: 'old-access', refreshToken: 'refresh-1' };
    cleared = 0;
    client = new ApiClient({
      baseUrl: BASE_URL,
      tokenStore: {
        getAccessToken: () => tokens.accessToken,
        getRefreshToken: async () => tokens.refreshToken,
        setTokens: (next) => {
          tokens = { ...next };
        },
        clear: () => {
          tokens = {};
          cleared += 1;
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stub = (handler: (url: string, init: RequestInit) => Response) => {
    fetchMock = vi.fn().mockImplementation(async (url: string, init: RequestInit) => handler(url, init));
    vi.stubGlobal('fetch', fetchMock);
  };
  const auth = (init: RequestInit) => (init.headers as Record<string, string> | undefined)?.Authorization;

  it('an expired access token is refreshed once and the request retried', async () => {
    stub((url, init) => {
      if (url.endsWith('/auth/refresh')) return jsonResponse({ accessToken: 'new-access', refreshToken: 'refresh-2' });
      return auth(init) === 'Bearer new-access' ? jsonResponse({ id: 'me' }) : jsonResponse({}, 401);
    });
    await expect(client.getMe()).resolves.toEqual({ id: 'me' });
    expect(tokens).toEqual({ accessToken: 'new-access', refreshToken: 'refresh-2' });
    const refreshCall = fetchMock.mock.calls.find(([url]) => (url as string).endsWith('/auth/refresh'));
    expect(JSON.parse((refreshCall?.[1] as RequestInit).body as string)).toEqual({ refreshToken: 'refresh-1' });
  });

  it('requests that fail together share one refresh', async () => {
    stub((url, init) => {
      if (url.endsWith('/auth/refresh')) return jsonResponse({ accessToken: 'new-access', refreshToken: 'refresh-2' });
      return auth(init) === 'Bearer new-access' ? jsonResponse({}) : jsonResponse({}, 401);
    });
    await Promise.all([client.getMe(), client.getMe(), client.getMe()]);
    expect(fetchMock.mock.calls.filter(([url]) => (url as string).endsWith('/auth/refresh'))).toHaveLength(1);
  });

  const accessOf = (sub: string, version = 1) =>
    `h.${Buffer.from(JSON.stringify({ sub, version })).toString('base64url')}.s`;

  it("a request refused after another account signed in isn't repeated as that account", async () => {
    tokens = { accessToken: accessOf('ana'), refreshToken: 'refresh-ana' };
    stub(() => {
      tokens = { accessToken: accessOf('bo'), refreshToken: 'refresh-bo' };
      return jsonResponse({}, 401);
    });
    await expect(client.updateUserSettings({ town: 'Битола' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(tokens.refreshToken).toBe('refresh-bo');
  });

  it('a request refused after another one refreshed the same account is repeated', async () => {
    tokens = { accessToken: accessOf('ana'), refreshToken: 'refresh-1' };
    stub((_url, init) => {
      if (auth(init) === `Bearer ${accessOf('ana', 2)}`) return jsonResponse({ id: 'ana' });
      tokens = { accessToken: accessOf('ana', 2), refreshToken: 'refresh-2' };
      return jsonResponse({}, 401);
    });
    await expect(client.getMe()).resolves.toEqual({ id: 'ana' });
  });

  it.each([
    ['another account signed in', { accessToken: accessOf('bo'), refreshToken: 'refresh-bo' }],
    ['a sign-out', {}],
  ])('a refresh answered after %s leaves that alone', async (_, next) => {
    tokens = { accessToken: accessOf('ana'), refreshToken: 'refresh-ana' };
    stub((url) => {
      if (!url.endsWith('/auth/refresh')) return jsonResponse({}, 401);
      tokens = next;
      return jsonResponse({ accessToken: accessOf('ana', 2), refreshToken: 'refresh-ana-2' });
    });
    await expect(client.getMe()).rejects.toMatchObject({ status: 401 });
    expect(tokens).toEqual(next);
    expect(cleared).toBe(0);
  });

  it('a refused refresh clears the tokens and the 401 reaches the caller', async () => {
    stub(() => jsonResponse({}, 401));
    await expect(client.getMe()).rejects.toMatchObject({ status: 401 });
    expect(cleared).toBe(1);
    expect(tokens).toEqual({});
  });

  it('a refresh that fails for another reason (offline, 500) keeps the session', async () => {
    stub((url) => (url.endsWith('/auth/refresh') ? jsonResponse({}, 503) : jsonResponse({}, 401)));
    await expect(client.getMe()).rejects.toMatchObject({ status: 401 });
    expect(cleared).toBe(0);
    expect(tokens.refreshToken).toBe('refresh-1');
  });

  it('a wrong password at login is not treated as an expired session', async () => {
    stub(() => jsonResponse({}, 401));
    await expect(client.login({ email: 'a@b.mk', password: 'x' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cleared).toBe(0);
  });

  it('signed out (no access token): a 401 is returned as is, no refresh', async () => {
    tokens = {};
    stub(() => jsonResponse({}, 401));
    await expect(client.getMe()).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('ApiClient readTimeoutMs', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up on a read with no answer, the shopping plan included, never on a write', async () => {
    vi.useFakeTimers();
    const signals: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      signals.push(init.signal);
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('gave up', 'AbortError')));
      });
    });
    const client = new ApiClient({ baseUrl: BASE_URL, readTimeoutMs: 1000 });
    const get = expect(client.get('/x')).rejects.toMatchObject({ name: 'AbortError' });
    const plan = expect(
      client.shopPlan({ town: 'Скопје', items: [{ id: 'milk', qty: 1 }] }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    void client.post('/x');
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.all([get, plan]);
    expect(signals.map(Boolean)).toEqual([true, true, false]);
  });
});
