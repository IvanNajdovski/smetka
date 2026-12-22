import { useState } from 'react';
import { prepareTrip } from '@smetka/api-client';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// shopping several lists together is /shop's first step, not a mode here
export const modes = ['merge', 'copy', 'move'] as const;
type Mode = (typeof modes)[number];
const flip = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
export function useCombine(initialName: string, onSaved: (id: string) => void) {
  const { lists, currentListId, organize } = useShoppingList();
  const available = lists.filter((l) => !l.archived && !l.tripSources);
  const [mode, setMode] = useState<Mode>('merge');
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
    reset();
    setIds(split ? [id] : flip(ids, id));
  };
  const highest = () =>
    setQuantities(
      Object.fromEntries(
        rows.map((row) => [
          row.id,
          Math.max(
            ...available
              .filter((l) => ids.includes(l.id))
              .flatMap((l) => l.items.filter((i) => !i.checked && i.id === row.id).map((i) => i.qty)),
          ),
        ]),
      ),
    );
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
    highest,
    sum: () => setQuantities({}),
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
