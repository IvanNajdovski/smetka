import type { ISavedShoppingList as List } from '@smetka/shared-types';
import { apiClient } from '@/api/api-client';
import { followListMerges } from './list-merges';
import { ApiError } from '@smetka/api-client';
import { getShoppingLists, updateShoppingList } from '@/api/services/shopping-lists/shopping-lists.service';
import { LocalStorageService as storage } from '@/utils/services/local-storage.services';
import { SHOPPING_LIST_MAX_ITEMS, SHOPPING_LIST_SAVE_DELAY_MS } from './ShoppingList.context.constants';
import { mergeEdit, type Edit, type ListContent } from './list-merge';

export type SaveState = 'saved' | 'saving' | 'retry' | 'conflict' | 'full' | 'memory';
type Job = Edit & { key: string };
const content = ({ name, items, forKids, preferredChainId, icon, accent, budget, pinned, archived }: ListContent) => ({ name, items, forKids, preferredChainId, icon, accent, budget, pinned, archived });

// One immutable storage key per outstanding write. Tabs never replace each other's
// drafts. Stored data excludes share links and is scoped to the signed-in user.
export class ListSync {
  private readonly prefix: string;
  private readonly signal: string;
  private readonly jobs: Job[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private busy = false;
  private active = true;
  private sending?: Job;
  // Only coalesce writes created in this tab against the same server snapshot.
  private coalescible?: Job;
  private sequence = 0;
  private failures = 0;
  private blocked?: Job;
  private revision = 0;
  private refreshAgain = false;
  private visible: List[];

  constructor(
    userId: string,
    private server: List[],
    private publish: (lists: List[], state: SaveState, issue?: string) => void,
  ) {
    this.signal = 'smetka.lists.changed.' + userId;
    this.prefix = 'smetka.lists.pending.v1.' + userId + '.';
    this.visible = server;
    try {
      for (const key of Object.keys(window.localStorage)
        .filter((k) => k.startsWith(this.prefix))
        .sort()) {
        let job: Job | null;
        try {
          job = JSON.parse(storage.get(key) ?? 'null') as Job | null;
        } catch {
          continue;
        }
        if (job?.key === key && Array.isArray(job.before?.items) && Array.isArray(job.after?.items)) this.jobs.push(job);
      }
    } catch {
      /* storage may be unavailable */
    }
    this.render();
    if (this.jobs.length) this.schedule(0);
    window.addEventListener('online', this.flush);
    window.addEventListener('focus', this.refresh);
    window.addEventListener('storage', this.onStorage);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  dispose() {
    this.active = false;
    clearTimeout(this.timer);
    window.removeEventListener('online', this.flush);
    window.removeEventListener('focus', this.refresh);
    window.removeEventListener('storage', this.onStorage);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private onVisibility = () => (document.hidden ? this.flush() : void this.refresh());
  private onStorage = (e: StorageEvent) => {
    if (e.key === this.signal) void this.refresh();
    if (e.key?.startsWith(this.prefix) && e.newValue === null) {
      const job = this.jobs.find((j) => j.key === e.key);
      if (job && job !== this.sending) {
        this.drop(job);
        void this.refresh();
        this.flush();
      }
    }
  };
  private notify() {
    storage.set(this.signal, crypto.randomUUID());
  }

  private render() {
    if (!this.active) return;
    this.visible = this.server.map((list) => {
      let current = list;
      for (const job of this.jobs) {
        if (job.id !== list.id) continue;
        current = { ...current, ...content(mergeEdit(current, job)) };
      }
      return current;
    });
    const pending = this.jobs[0];
    const issue = this.blocked?.id;
    let state: SaveState = 'saved';
    if (issue) state = (this.visible.find((l) => l.id === issue)?.items.length ?? 0) > SHOPPING_LIST_MAX_ITEMS ? 'full' : 'conflict';
    else if (pending) state = this.failures ? 'retry' : storage.get(pending.key) ? 'saving' : 'memory';
    this.publish(this.visible, state, issue);
  }

  get(id: string) {
    return this.visible.find((l) => l.id === id);
  }

  edit(id: string, change: Partial<ListContent>) {
    const list = this.get(id);
    if (!list || !this.active) return;
    const last = this.jobs.at(-1);
    const replace = last?.id === id && last === this.coalescible && last !== this.sending;
    // If the two tabs added 61 different products, let a removal bring the
    // combined draft below the limit before asking the user to confirm it.
    if (this.blocked?.id === id && list.items.length > SHOPPING_LIST_MAX_ITEMS && change.items) {
      const base = this.server.find((row) => row.id === id);
      if (!base) return;
      const job = this.blocked;
      job.before = content(base);
      job.after = { ...content(list), ...change };
      storage.set(job.key, JSON.stringify(job));
      this.render();
      return;
    }
    const job: Job = {
      id,
      key: this.prefix + Date.now() + '.' + String(++this.sequence).padStart(8, '0') + '.' + crypto.randomUUID(),
      before: replace ? last.before : content(list),
      after: { ...content(list), ...change },
    };
    storage.set(job.key, JSON.stringify(job));
    if (replace && storage.get(job.key)) {
      this.jobs.pop();
      storage.delete(last.key);
    }
    this.coalescible = job;
    this.jobs.push(job);
    this.render();
    this.schedule(SHOPPING_LIST_SAVE_DELAY_MS);
  }

  applyOrganizer(rows: List[]) {
    this.server=[...rows,...this.server.filter(l=>!rows.some(row=>row.id===l.id))];
    this.revision++;
    this.render();
    this.notify();
  }

  upsert(list: List) {
    const existing = this.server.find((l) => l.id === list.id);
    if (existing) this.server = this.server.map((row) => (row.id === list.id ? { ...row, shareToken: list.shareToken } : row));
    else this.server = [list, ...this.server];
    this.revision++;
    this.render();
    this.notify();
  }

  remove(id: string) {
    this.server = this.server.filter((l) => l.id !== id);
    for (const job of [...this.jobs]) if (job.id === id) this.drop(job);
    this.revision++;
    this.render();
    this.notify();
    this.flush();
    return this.visible;
  }

  private drop(job: Job) {
    const index = this.jobs.indexOf(job);
    if (index !== -1) this.jobs.splice(index, 1);
    storage.delete(job.key);
    if (this.blocked === job) this.blocked = undefined;
  }

  resolve(mine: boolean) {
    const job = this.blocked;
    if (!job) return;
    const remote = this.server.find((l) => l.id === job.id);
    if (mine && remote) {
      const merged = mergeEdit(remote, job);
      if (merged.items.length > SHOPPING_LIST_MAX_ITEMS) return;
      job.before = content(remote);
      job.after = content(merged);
      storage.set(job.key, JSON.stringify(job));
    } else this.drop(job);
    this.blocked = undefined;
    this.render();
    this.flush();
  }

  private refresh = async () => {
    if (this.busy) {
      this.refreshAgain = true;
      return;
    }
    const version = ++this.revision;
    try {
      const lists = await getShoppingLists();
      if (!this.active || version !== this.revision) return;
      this.coalescible = undefined;
      this.server = lists;
      if (this.blocked && !lists.some((list) => list.id === this.blocked?.id)) {
        this.drop(this.blocked);
        this.flush();
      }
      this.render();
    } catch {
      /* Keep the current view. Saves also check the server version. */
    }
  };

  private schedule(ms: number) {
    clearTimeout(this.timer);
    if (this.active && !this.blocked) this.timer = setTimeout(this.flush, ms);
  }

  flush = () => {
    void this.drain();
  };

  private async drain() {
    if (!this.active || this.busy || this.blocked || !this.jobs.length) return;
    clearTimeout(this.timer);
    this.busy = true;
    this.revision++;
    try {
      while (this.active && this.jobs.length) {
        const job = this.jobs[0];
        this.sending = job;
        if (this.coalescible === job) this.coalescible = undefined;
        const remote = this.server.find((l) => l.id === job.id);
        if (!remote) {
          this.drop(job);
          continue;
        }
        // A catalogue merge can look like a concurrent deletion. Rebase both
        // sides before comparing edits so replay cannot add the old qty twice.
        const missing = job.before.items.filter((row) => !remote.items.some((r) => r.id === row.id));
        if (missing.length) {
          const moves = await apiClient.listProducts(missing.map((row) => row.id));
          if (!this.active) return;
          if (this.jobs[0] !== job) continue;
          if (moves.length) {
            job.before.items = followListMerges(job.before.items, moves);
            job.after.items = followListMerges(job.after.items, moves);
            storage.set(job.key, JSON.stringify(job));
          }
        }
        const merged = mergeEdit(remote, job);
        if (merged.conflict) {
          this.blocked = job;
          break;
        }
        try {
          const saved = await updateShoppingList(job.id, { ...content(merged), expectedUpdatedAt: remote.updatedAt });
          if (!this.active) return;
          this.server = this.server.map((l) => (l.id === job.id ? { ...saved, shareToken: l.shareToken } : l));
          this.drop(job);
          this.failures = 0;
          this.notify();
        } catch (error) {
          if (!this.active) return;
          if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
            const lists = await getShoppingLists();
            if (!this.active) return;
            // A repeated failure with the same version must back off instead
            // of producing a tight GET/PATCH loop.
            if (lists.some((l) => l.id === job.id && l.updatedAt === remote.updatedAt)) throw error;
            this.coalescible = undefined;
            this.server = lists;
            continue;
          }
          throw error;
        }
      }
    } catch {
      this.failures++;
      this.schedule(Math.min(30000, 1500 * 2 ** Math.min(this.failures - 1, 5)));
    } finally {
      this.busy = false;
      this.sending = undefined;
      this.render();
      if (this.active && this.refreshAgain) {
        this.refreshAgain = false;
        void this.refresh();
      }
    }
  }
}
