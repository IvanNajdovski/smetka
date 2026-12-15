'use client';

import Link from 'next/link';
import { useState } from 'react';

import {
  useAddGoldPackItemMutation,
  useDeleteGoldPackItemMutation,
  useGoldPageQuery,
  useUpdateGoldPackItemMutation,
} from '@/api/queries/admin/admin-data.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@smetka/ui';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IGoldPackItemListProps } from './gold-pack-item-list.types';

const INPUT =
  'min-w-0 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20';

// "Pack contents": each line as the seller printed it, linked to the product
// it is. "Link…" searches gold, starting from the line's own words.
export const GoldPackItemList = ({ goldId, items }: IGoldPackItemListProps) => {
  const [label, setLabel] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search.trim(), 300);
  const searchQuery = useGoldPageQuery({ search: debouncedSearch, limit: 10 }, Boolean(linkingId) && debouncedSearch.length >= 2);
  const addMutation = useAddGoldPackItemMutation();
  const updateMutation = useUpdateGoldPackItemMutation();
  const deleteMutation = useDeleteGoldPackItemMutation();
  const error = addMutation.error ?? updateMutation.error ?? deleteMutation.error;

  const startLinking = (itemId: string, itemLabel: string) => {
    setLinkingId(itemId);
    // the line's words minus its size, e.g. "Milka Alpine 80 г" -> "Milka Alpine"
    setSearch(itemLabel.replace(/\d+([.,]\d+)?\s*(g|г|гр|kg|кг|ml|мл|l|л)\b\.?/gi, '').replace(/\s+/g, ' ').trim());
  };
  const link = (itemId: string, itemGoldProductId: string | null) =>
    updateMutation.mutate({ goldId, itemId, body: { itemGoldProductId } }, { onSuccess: () => setLinkingId(null) });
  const add = () => {
    if (!label.trim()) return;
    addMutation.mutate(
      { goldId, body: { label: label.trim(), quantity } },
      {
        onSuccess: () => {
          setLabel('');
          setQuantity(1);
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {items.length ? (
        <ul className="divide-y divide-line rounded-lg border border-line text-sm">
          {items.map((it) => (
            <li key={it.id} className="flex flex-col gap-2 px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 text-foreground">
                  {it.quantity > 1 ? <span className="mr-1 text-slate">{it.quantity} ×</span> : null}
                  {it.label}
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  {it.item ? (
                    <span className="flex items-center gap-2">
                      {it.item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={resolveThumbUrl(it.item.imageUrl)} alt="" className="h-8 w-8 rounded object-contain" />
                      ) : null}
                      <Link href={`/gold/${it.item.id}`} className="max-w-64 truncate text-teal hover:underline">
                        {it.item.canonicalName}
                      </Link>
                      <button type="button" onClick={() => link(it.id, null)} className="text-xs text-slate hover:text-foreground">
                        Unlink
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => (linkingId === it.id ? setLinkingId(null) : startLinking(it.id, it.label))}
                      className="text-xs text-teal hover:underline"
                    >
                      {linkingId === it.id ? 'Cancel' : 'Link…'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate({ goldId, itemId: it.id })}
                    className="text-xs text-slate hover:text-danger"
                    aria-label={`Remove ${it.label}`}
                  >
                    Remove
                  </button>
                </span>
              </div>
              {linkingId === it.id ? (
                <div className="flex flex-col gap-2 pl-4">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search gold products…"
                    aria-label={`Find the product for ${it.label}`}
                    className={INPUT}
                    autoFocus
                  />
                  {(searchQuery.data?.items ?? [])
                    .filter((g) => g.id !== goldId)
                    .map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => link(it.id, g.id)}
                        className="flex items-center gap-2 rounded px-2 py-1 text-left hover:bg-teal/5"
                      >
                        {g.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={resolveThumbUrl(g.imageUrl)} alt="" className="h-8 w-8 rounded object-contain" />
                        ) : (
                          <span className="h-8 w-8" />
                        )}
                        <span className="min-w-0">
                          <span className="block text-foreground">{g.canonicalName}</span>
                          <span className="block text-xs text-slate">
                            {g.chainCount} chains · {g.listingCount} listings
                          </span>
                        </span>
                      </button>
                    ))}
                  {searchQuery.isFetching ? <span className="text-xs text-slate">Searching…</span> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate">No contents yet. Add each line the way the pack lists it.</p>
      )}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          type="number"
          min={1}
          max={99}
          value={quantity}
          onChange={(e) => setQuantity(Math.min(99, Math.max(1, Number(e.target.value) || 1)))}
          aria-label="Quantity"
          className={`${INPUT} w-16`}
        />
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="e.g. Milka Alpine Milk 80 g"
          aria-label="Contents line"
          maxLength={200}
          className={`${INPUT} flex-1`}
        />
        <ActionButton size="sm" variant="primary" disabled={!label.trim()} loading={addMutation.isPending} onClick={add}>
          Add line
        </ActionButton>
      </form>
      {error ? <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Could not save the pack contents.')}</FormBanner> : null}
    </div>
  );
};
