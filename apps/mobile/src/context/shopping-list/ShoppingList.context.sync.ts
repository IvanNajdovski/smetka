// Writing to the account without losing or undoing a newer edit (unit-tested)

/** the later of two server `updatedAt`s: answers can arrive out of order */
export const laterStamp = (current: string | undefined, next: string): string =>
  current && current > next ? current : next;

export interface ILatestEdit<TValue> {
  wanted: TValue;
  /** what the server last said yes to */
  confirmed: TValue;
}

interface ISaveLatestOptions<TValue> {
  /** edits being written, per list */
  running: Map<string, ILatestEdit<TValue>>;
  id: string;
  value: TValue;
  /** the value before this edit, used only when none is being written */
  confirmed: TValue;
  write: (value: TValue) => Promise<void>;
  /** the last edit didn't get through: show `confirmed` again and say so */
  onFailed: (confirmed: TValue) => void;
  /** false once another account (or none) is signed in */
  isActive: () => boolean;
}

/** Writes one value at a time, always ending on the newest: an edit made
 *  while one is being written follows it, and an older one's failure never
 *  touches it. */
export const saveLatest = async <TValue>(options: ISaveLatestOptions<TValue>): Promise<void> => {
  const { running, id, value, write, onFailed, isActive } = options;
  const current = running.get(id);
  if (current) {
    current.wanted = value;
    return;
  }
  const edit: ILatestEdit<TValue> = { wanted: value, confirmed: options.confirmed };
  running.set(id, edit);
  let sent: TValue;
  let isSaved: boolean;
  do {
    sent = edit.wanted;
    isSaved = await write(sent).then(
      () => true,
      () => false,
    );
    if (isSaved) edit.confirmed = sent;
  } while (isActive() && edit.wanted !== sent);
  // after a sign-out the map may already hold another account's edit
  if (running.get(id) === edit) running.delete(id);
  if (!isSaved && isActive()) onFailed(edit.confirmed);
};
