import { useState } from 'react';
import { prepareTrip } from '@smetka/api-client';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

export const modes = ['trip', 'merge', 'copy', 'move'] as const;
type Mode = (typeof modes)[number];
// Shopping several lists is its own entry point with no choices to make
// (docs/shopping-flow.md, section 1); merge, copy and move are list
// management. Quantities are always summed and edited on the line.
export type TCombineKind = 'shop' | 'manage';
export const modesFor = (kind: TCombineKind): readonly Mode[] =>
  kind === 'shop' ? ['trip'] : ['merge', 'copy', 'move'];
const flip = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
export function useCombine(initialName: string, onSaved: (id: string) => void, kind: TCombineKind = 'shop') {
  const { lists, currentListId, organize } = useShoppingList();
  const available = lists.filter((l) => !l.archived && !l.tripSources);
  const [mode, setMode] = useState<Mode>(modesFor(kind)[0]);
  const [ids, setIds] = useState<string[]>([
    available.find((l) => l.id === currentListId)?.id ?? available[0]?.id ?? '',
  ]);
  const [name, setName] = useState(initialName);
  const [selected, setSelected] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [destination, setDestination] = useState<string>();
  const [archive, setArchive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const split = mode === 'move' || mode === 'copy';
  const source = available.find((l) => l.id === ids[0]);
  const destinations = available.filter((l) => l.id !== source?.id);
  const { rows, input, invalid } = prepareTrip(available, ids, mode, selected, name, quantities, destination, archive);
  const disabled = busy || invalid || (!split && input.sources.length < 2);
  const reset = () => {
    setQuantities({});
    setDestination(undefined);
    setSelected([]);
    setArchive(false);
    setFailed(false);
  };
  const changeMode = (next: Mode) => {
    reset();
    setMode(next);
    setIds([source?.id ?? available[0]?.id ?? '']);
  };
  const toggleSource = (id: string) => {
    // combining: a list taken out takes only its own lines; quantities
    // edited on the lines that stay are kept
    if (split) reset();
    else setFailed(false);
    setIds(split ? [id] : flip(ids, id));
  };
  const save = async () => {
    if (disabled) return;
    setBusy(true);
    setFailed(false);
    try {
      onSaved(await organize(input));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return {
    mode,
    changeMode,
    ids,
    available,
    toggleSource,
    split,
    source,
    destinations,
    destination,
    setDestination,
    name,
    setName,
    selected,
    toggleLine: (id: string) => setSelected(flip(selected, id)),
    rows,
    quantities,
    quantity: (id: string, n: number) => setQuantities({ ...quantities, [id]: n }),
    archive,
    setArchive,
    disabled,
    busy,
    save,
    failed,
    invalid,
  };
}
