import { ApiError } from '@smetka/api-client';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IShoppingListContextValue, IShoppingListItem } from './ShoppingList.context.types';
import { ShoppingListProvider } from './ShoppingList.context.provider';
import { useShoppingList } from './useShoppingList.hook';

// The real provider against a fake account server and phone storage: what
// happens to edits when answers are late, lost or for another account.

interface IServerList {
  id: string;
  name: string;
  items: IShoppingListItem[];
  updatedAt: string;
  budget?: number | null;
  tripSources?: unknown[];
}

const phone = vi.hoisted(() => ({
  userId: undefined as string | undefined,
  store: new Map<string, string>(),
  alerts: [] as string[],
}));

const server = vi.hoisted(() => {
  const state = {
    lists: {} as Record<string, IServerList[]>,
    isOffline: false,
    /** calls that fail, by name */
    failing: new Set<string>(),
    log: [] as string[],
    /** holds back the answer of the next call with this name (the server has done it) */
    held: undefined as { name: string; answer: Promise<void> } | undefined,
    clock: 0,
    created: 0,
  };
  /** throws the API's own error */
  const refuse = { with: (_status: number): never => { throw new Error(); } };
  const call = async <T,>(name: string, run: (lists: IServerList[]) => T): Promise<T> => {
    const user = phone.userId as string;
    state.log.push(`${user}:${name}`);
    await Promise.resolve();
    if (state.isOffline || state.failing.has(name)) throw new Error(`offline: ${name}`);
    const row = structuredClone(run((state.lists[user] ??= [])));
    if (state.held?.name === name) {
      const { answer } = state.held;
      state.held = undefined;
      await answer;
    }
    return row;
  };
  const now = () => new Date(Date.UTC(2026, 0, 1) + ++state.clock).toISOString();
  const update = (id: string, { expectedUpdatedAt, ...patch }: Partial<IServerList> & { expectedUpdatedAt?: string }) =>
    call('budget' in patch ? 'budget' : 'name' in patch ? 'rename' : 'save', (lists) => {
      const row = lists.find((l) => l.id === id) as IServerList;
      if (expectedUpdatedAt && expectedUpdatedAt !== row.updatedAt) refuse.with(409);
      return Object.assign(row, patch, { updatedAt: now() });
    });
  return { state, call, now, update, refuse };
});

vi.mock('react-native', () => ({
  Alert: { alert: (message: string) => phone.alerts.push(message) },
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock('use-intl', () => {
  const t = (key: string) => key;
  return { useTranslations: () => t };
});
vi.mock('@tanstack/react-query', () => {
  const client = { invalidateQueries: async () => undefined };
  return { useQueryClient: () => client };
});
vi.mock('@/context/auth/useAuth.hook', () => ({
  useAuth: () => ({ isAuthenticated: Boolean(phone.userId), user: phone.userId ? { id: phone.userId } : undefined }),
}));
vi.mock('@/context/locale/useLocale.hook', () => ({ useLocale: () => ({ locale: 'en' }) }));
vi.mock('@/utils/services/storage.services', () => ({
  StorageServices: {
    get: async (key: string) => (phone.store.has(key) ? JSON.parse(phone.store.get(key) as string) : undefined),
    set: async (key: string, value: unknown) => {
      phone.store.set(key, JSON.stringify(value));
      return true;
    },
    delete: async (key: string) => void phone.store.delete(key),
  },
}));
vi.mock('@/api/api-client', () => ({ apiClient: { followProduct: async () => undefined } }));
vi.mock('@/api/services/shopping-lists/shopping-lists.service', () => ({
  getShoppingLists: () => server.call('get', (lists) => lists),
  createShoppingList: (input: { name: string; items?: IShoppingListItem[] }) =>
    server.call('create', (lists) => {
      const list = { id: `new${++server.state.created}`, name: input.name, items: input.items ?? [], updatedAt: server.now() };
      lists.unshift(list);
      return list;
    }),
  updateShoppingList: server.update,
  deleteShoppingList: (id: string) =>
    server.call('delete', (lists) => void lists.splice(lists.findIndex((l) => l.id === id), 1)),
  shareShoppingList: async () => ({}),
}));

server.refuse.with = (status) => {
  throw new ApiError(status, 'List changed');
};

const line = (id: string): IShoppingListItem => ({ id, name: id, qty: 1, checked: false, addedAt: 1 });
const list = (id: string, items: string[] = [], extra: Partial<IServerList> = {}): IServerList => ({
  id,
  name: id,
  items: items.map(line),
  updatedAt: '2025-01-01T00:00:00.000Z',
  ...extra,
});

/** the next `name` call reaches the server, but its answer waits for the returned function */
const hold = (name: string) => {
  let release = () => undefined as void;
  server.state.held = { name, answer: new Promise<void>((resolve) => (release = resolve)) };
  return async () => {
    release();
    await wait();
  };
};

describe('ShoppingListProvider', () => {
  let app: ReactTestRenderer;
  let value: IShoppingListContextValue;

  const Probe = () => {
    value = useShoppingList();
    return null;
  };
  const tree = () => (
    <ShoppingListProvider>
      <Probe />
    </ShoppingListProvider>
  );
  const open = async () => {
    await act(async () => {
      app = create(tree());
    });
    await wait();
  };
  const restart = async () => {
    await act(async () => app.unmount());
    await open();
  };
  const signIn = async (userId?: string) => {
    phone.userId = userId;
    await act(async () => app.update(tree()));
    await wait();
  };
  const edit = (id: string) => act(async () => value.add({ id, name: id }));
  const shown = () => value.items.map((item) => item.id);
  /** another device saves these lines */
  const onWeb = async (id: string, items: string[]) => {
    const row = server.state.lists.ana.find((l) => l.id === id) as IServerList;
    Object.assign(row, { items: items.map(line), updatedAt: server.now() });
  };
  const onServer = (user: string, id: string) =>
    server.state.lists[user].find((l) => l.id === id)?.items.map((item) => item.id);

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    phone.store.clear();
    phone.alerts.length = 0;
    phone.userId = 'ana';
    Object.assign(server.state, { lists: { ana: [list('A', ['milk'])], bo: [list('B')] }, isOffline: false, log: [], held: undefined, created: 0 });
    server.state.failing.clear();
  });
  afterEach(async () => {
    await act(async () => app.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("a sign-in still loading at sign-out doesn't move the phone's list into the next account", async () => {
    phone.userId = undefined;
    phone.store.set('smetka.list.v1', JSON.stringify([line('guest')]));
    await open();
    const answer = hold('get');
    await signIn('ana');
    await signIn(undefined);
    server.state.log = [];
    await answer();
    expect(server.state.log).toEqual([]);
    await signIn('bo');
    expect(server.state.lists.ana).toHaveLength(1);
    expect(shown()).toEqual(['guest']);
    expect(value.isLoadFailed).toBe(false);
  });

  it('an offline edit after a rename survives a restart', async () => {
    await open();
    await act(() => value.renameList('Weekly'));
    server.state.isOffline = true;
    await edit('bread');
    await wait(700);
    expect(value.saveState).toBe('failed');
    server.state.isOffline = false;
    await restart();
    expect(shown()).toEqual(['milk', 'bread']);
    expect(onServer('ana', 'A')).toEqual(['milk', 'bread']);
  });

  describe('opened without a connection', () => {
    const openedOnce = async () => {
      await open();
      await wait(1000);
      server.state.isOffline = true;
      await restart();
    };

    it('shows the lists it had, and they load once there is one', async () => {
      await openedOnce();
      expect(shown()).toEqual(['milk']);
      expect(value.isLoadFailed).toBe(false);
      await onWeb('A', ['milk', 'eggs']);
      server.state.lists.ana.push(list('A2', ['tea']));
      server.state.isOffline = false;
      await wait(16_000);
      expect(shown()).toEqual(['milk', 'eggs']);
      expect(value.lists.map((l) => l.id)).toEqual(['A', 'A2']);
    });

    it('keeps edits through another restart and merges them with the web', async () => {
      await openedOnce();
      await edit('bread');
      await wait(700);
      await restart();
      expect(shown()).toEqual(['milk', 'bread']);
      await onWeb('A', ['milk', 'eggs']);
      server.state.isOffline = false;
      await wait(32_000);
      expect(onServer('ana', 'A')).toEqual(['milk', 'eggs', 'bread']);
      expect(shown()).toEqual(['milk', 'eggs', 'bread']);
      expect(value.saveState).toBe('saved');
    });

    it('drops a list deleted elsewhere, and opens another', async () => {
      server.state.lists.ana.push(list('A2', ['tea']));
      await openedOnce();
      server.state.lists.ana.shift();
      server.state.isOffline = false;
      await wait(16_000);
      expect(value.lists.map((l) => l.id)).toEqual(['A2']);
      expect(shown()).toEqual(['tea']);
    });

    it("never shows another account's lists", async () => {
      await openedOnce();
      await signIn('bo');
      expect(value.lists).toEqual([]);
      expect(value.isLoadFailed).toBe(true);
    });
  });

  it('a list made while the account answers stays', async () => {
    await open();
    await wait(1000);
    const answer = hold('get');
    await restart();
    expect(shown()).toEqual(['milk']);
    await act(() => value.createList('Party', false));
    await answer();
    expect(value.lists.map((l) => l.id)).toEqual(['new1', 'A']);
    expect(value.currentListId).toBe('new1');
  });

  it("another device's edit and an unsaved one both survive a restart", async () => {
    await open();
    server.state.isOffline = true;
    await edit('bread');
    await wait(700);
    server.state.isOffline = false;
    await onWeb('A', ['milk', 'eggs']);
    await restart();
    await wait(700);
    expect(onServer('ana', 'A')).toEqual(['milk', 'eggs', 'bread']);
    expect(shown()).toEqual(['milk', 'eggs', 'bread']);
  });

  it("a save on top of another device's edit merges with it", async () => {
    await open();
    await onWeb('A', ['milk', 'eggs']);
    await edit('bread');
    await wait(1500);
    expect(onServer('ana', 'A')).toEqual(['milk', 'eggs', 'bread']);
    expect(shown()).toEqual(['milk', 'eggs', 'bread']);
    expect(value.saveState).toBe('saved');
  });

  it.each(['at once', 'after a restart'])(
    "a rename doesn't pass unsent lines off as based on another device's edit (saved %s)",
    async (when) => {
      await open();
      server.state.failing.add('save');
      await edit('bread');
      await wait(700);
      await onWeb('A', ['milk', 'eggs']);
      await act(() => value.renameList('Weekly'));
      server.state.failing.delete('save');
      if (when === 'after a restart') await restart();
      await wait(1500);
      expect(onServer('ana', 'A')).toEqual(['milk', 'eggs', 'bread']);
      expect(value.saveState).toBe('saved');
    },
  );

  it.each(['createList', 'importList'] as const)("%s answered after a switch stays out of the next account", async (name) => {
    await open();
    const answer = hold('create');
    let done: Promise<unknown> | undefined;
    await act(async () => {
      done = name === 'createList' ? value.createList('Party', false) : value.importList('Party', [line('cake')]);
      done.catch(() => undefined);
    });
    await signIn(undefined);
    await signIn('bo');
    await answer();
    await expect(done).rejects.toThrow('Account changed');
    expect(value.lists.map((l) => l.id)).toEqual(['B']);
    expect(value.currentListId).toBe('B');
    expect(phone.store.get('smetka.list.current')).not.toBe('"new1"');
  });

  it("a failed delete keeps the list's unsent edits", async () => {
    server.state.lists.ana.push(list('A2'));
    await open();
    server.state.isOffline = true;
    await edit('bread');
    await wait(700);
    await act(async () => expect(value.deleteList()).rejects.toThrow());
    server.state.isOffline = false;
    await wait(16_000);
    expect(onServer('ana', 'A')).toEqual(['milk', 'bread']);
    expect(value.saveState).toBe('saved');
  });

  it.each(['saving another list', 'switching lists'])("%s doesn't stop a failed save's retry", async (action) => {
    server.state.lists.ana.push(list('A2'));
    await open();
    server.state.failing.add('save');
    await edit('bread');
    await wait(700);
    expect(value.saveState).toBe('failed');
    server.state.failing.delete('save');
    if (action === 'switching lists') await act(async () => value.switchList('A2'));
    else {
      await act(async () => value.editList('A2', { items: [line('tea')] }));
      await wait(700);
      expect(onServer('ana', 'A2')).toEqual(['tea']);
    }
    expect(onServer('ana', 'A')).toEqual(['milk']);
    await wait(16_000);
    expect(onServer('ana', 'A')).toEqual(['milk', 'bread']);
    expect(value.saveState).toBe('saved');
  });

  it('says of the open list alone whether it is saved, from the first tap', async () => {
    server.state.lists.ana.push(list('A2'));
    await open();
    expect(value.openSaveState).toBe('saved');
    server.state.failing.add('save');
    await edit('bread');
    expect(value.openSaveState).toBe('saving');
    await wait(700);
    expect(value.openSaveState).toBe('failed');
    await act(async () => value.switchList('A2'));
    expect(value.openSaveState).toBe('saved');
    expect(value.saveState).toBe('failed');
    await act(async () => value.switchList('A'));
    expect(value.openSaveState).toBe('failed');
    server.state.failing.delete('save');
    await wait(16_000);
    expect(value.openSaveState).toBe('saved');
  });

  it("the last list stays when its replacement can't be created", async () => {
    await open();
    server.state.failing.add('create');
    await act(async () => expect(value.deleteList()).rejects.toThrow());
    expect(value.currentListId).toBe('A');
    server.state.failing.clear();
    await act(() => value.deleteList());
    expect(value.lists.map((l) => l.id)).toEqual(['new1']);
    expect(value.currentListId).toBe('new1');
  });

  it("a trip budget that can't be saved goes back, and says so", async () => {
    server.state.lists.ana.push(list('T', [], { tripSources: [], budget: 300 }));
    await open();
    server.state.failing.add('budget');
    await act(async () => value.editList('T', { budget: 500 }));
    await wait();
    expect(value.trip?.budget).toBe(300);
    expect(phone.alerts).toEqual(['budgetNotSaved']);
  });

  it("a budget answer overtaken by a newer save doesn't bring the old lines back", async () => {
    server.state.lists.ana.push(list('T', ['milk'], { tripSources: [], budget: 300 }));
    await open();
    const answer = hold('budget');
    await act(async () => value.editList('T', { budget: 500 }));
    await act(async () => value.editList('T', { items: [{ ...line('milk'), qty: 4 }] }));
    await wait(1500);
    expect(server.state.lists.ana[1].items[0].qty).toBe(4);
    await answer();
    expect(value.trip?.items[0].qty).toBe(4);
    expect(value.trip?.budget).toBe(500);
  });

  describe('signed out while a save is unanswered', () => {
    // 'bread' is being saved, 'eggs' is added on top of it
    const saveThenEdit = async () => {
      await open();
      const answer = hold('save');
      await edit('bread');
      await wait(700);
      await edit('eggs');
      return answer;
    };

    it('keeps the next edit when the answer comes before signing in again', async () => {
      const answer = await saveThenEdit();
      await signIn(undefined);
      await answer();
      await signIn('ana');
      await wait(700);
      expect(shown()).toEqual(['milk', 'bread', 'eggs']);
      expect(onServer('ana', 'A')).toEqual(['milk', 'bread', 'eggs']);
    });

    it('keeps it when the answer comes after signing in again', async () => {
      const answer = await saveThenEdit();
      await signIn(undefined);
      await signIn('ana');
      await answer();
      await wait(700);
      expect(onServer('ana', 'A')).toEqual(['milk', 'bread', 'eggs']);
    });

    it("keeps it out of the next account, and another device's later edit too", async () => {
      const answer = await saveThenEdit();
      await signIn('bo');
      await answer();
      expect(shown()).toEqual([]);
      expect(onServer('bo', 'B')).toEqual([]);
      await onWeb('A', ['milk', 'bread', 'tea']);
      await signIn('ana');
      await wait(700);
      expect(shown()).toEqual(['milk', 'bread', 'tea', 'eggs']);
      expect(onServer('ana', 'A')).toEqual(['milk', 'bread', 'tea', 'eggs']);
    });

    it('keeps it when the answer never comes', async () => {
      await saveThenEdit();
      await restart();
      await wait(700);
      expect(onServer('ana', 'A')).toEqual(['milk', 'bread', 'eggs']);
    });

    it('keeps an edit made during a rename', async () => {
      await open();
      const answer = hold('rename');
      let renamed: Promise<void> | undefined;
      await act(async () => {
        renamed = value.renameList('Weekly');
      });
      await edit('bread');
      await signIn(undefined);
      await answer();
      await renamed;
      await signIn('ana');
      await wait(700);
      expect(onServer('ana', 'A')).toEqual(['milk', 'bread']);
    });
  });
});

async function wait(ms = 5) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
