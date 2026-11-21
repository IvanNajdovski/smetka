'use client';

import { useState } from 'react';

import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';

import {
  useAssignCategoryMutation,
  useAttachAliasMutation,
  useCatalogCategoriesQuery,
  useMergeProductsMutation,
  useRemoveAliasMutation,
  useSearchUnmatchedQuery,
  useSimilarProductsQuery,
} from '@/api/queries/admin/admin.queries';

import type { ICategoryTreeNode } from '@smetka/shared-types';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BaseCombobox } from '@/components/inputs/base-combobox/base-combobox.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { GoldImageList } from '@/components/lists/gold-image-list/gold-image-list.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { ICatalogProductCardProps } from './catalog-product-card.types';

// "Main" or "Main / Sub" for every node in the tree -- used to build a
// flat, searchable category list for the change-category picker. The
// filter query search shares this file's BaseCombobox
// convention (server-search elsewhere in this file; here the whole tree
// is already loaded client-side by useCatalogCategoriesQuery, so filtering
// is just a local substring match instead of a network round trip).
const flattenCategories = (nodes: ICategoryTreeNode[]): { value: string; label: string }[] => {
  const flat: { value: string; label: string }[] = [];
  for (const main of nodes) {
    flat.push({ value: main.id, label: main.name });
    for (const sub of main.subcategories) {
      flat.push({ value: sub.id, label: `${main.name} / ${sub.name}` });
    }
  }
  return flat;
};

// one product in the catalog browser: its per-chain raw aliases (each
// removable -- splits into its own product, see
// CatalogAdminService.removeAlias), an inline "attach item" search against
// unmatched raw strings, and a lazy "similar products" panel (trigram
// nearest-neighbors, ACROSS categories -- the point is surfacing a
// cross-category duplicate that browsing by category alone would never put
// side by side, e.g. the "5+1"/"3+1"/"6/1" pack-notation duplicates this
// session found and merged by hand).
export const CatalogProductCard = ({ product, selected, onToggleSelect }: ICatalogProductCardProps) => {
  const [attaching, setAttaching] = useState(false);
  const [search, setSearch] = useState('');
  const [showSimilar, setShowSimilar] = useState(false);
  const [changingCategory, setChangingCategory] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState('');

  const debouncedSearch = useDebounce(search, 300);

  const removeMutation = useRemoveAliasMutation();
  const attachMutation = useAttachAliasMutation();
  const mergeMutation = useMergeProductsMutation();
  const assignCategoryMutation = useAssignCategoryMutation();
  const unmatchedQuery = useSearchUnmatchedQuery({ search: debouncedSearch });
  const similarQuery = useSimilarProductsQuery(product.id, showSimilar);
  const categoriesQuery = useCatalogCategoriesQuery();

  const error = removeMutation.error ?? attachMutation.error ?? mergeMutation.error ?? assignCategoryMutation.error;

  const chainSlugs = [...new Set(product.members.map((m) => m.chainSlug))].sort();

  const flatCategories = categoriesQuery.data ? flattenCategories(categoriesQuery.data) : [];
  const currentCategoryLabel = flatCategories.find((c) => c.value === product.categoryId)?.label;
  const categoryOptions = categoryQuery
    ? flatCategories.filter((c) => c.label.toLowerCase().includes(categoryQuery.toLowerCase()))
    : flatCategories;

  // BaseCombobox options are {value,label} strings (same shape preprop's
  // version uses) -- an unmatched item is a (chainId, rawString) pair, so
  // `value` is just an index into the current search results rather than
  // an encoding of the pair (a raw string can contain any character,
  // nothing is safe to split on).
  const unmatchedItems = unmatchedQuery.data ?? [];
  const unmatchedOptions = unmatchedItems.map((item, index) => ({
    value: String(index),
    label: `${item.chainSlug}: ${item.rawString}`,
  }));

  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          className="mt-1"
          aria-label="Select for merge"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium break-words text-foreground">{product.canonicalName}</span>
            {product.price != null ? (
              <span className="whitespace-nowrap text-sm font-medium text-teal">{product.price} ден</span>
            ) : null}
          </div>
          {product.canonicalNameEn ? <span className="block text-slate">{product.canonicalNameEn}</span> : null}
          {product.brand ? <span className="block text-xs text-slate">Brand: {product.brand}</span> : null}
          <span className="block text-xs text-slate">
            Category: {currentCategoryLabel ?? 'Uncategorized'}{' '}
            <button
              type="button"
              onClick={() => setChangingCategory((v) => !v)}
              className="text-teal hover:underline"
            >
              {changingCategory ? 'cancel' : 'change'}
            </button>
          </span>

          {changingCategory ? (
            <div className="mt-1.5">
              <BaseCombobox
                value=""
                query={categoryQuery}
                onQueryChange={setCategoryQuery}
                options={categoryOptions}
                placeholder="Search categories..."
                emptyText="No matching category"
                onChange={(categoryId) => {
                  assignCategoryMutation.mutate(
                    { productId: product.id, categoryId },
                    { onSuccess: () => setChangingCategory(false) },
                  );
                }}
              />
            </div>
          ) : null}

          <GoldImageList productId={product.id} images={product.images ?? []} />

          <Disclosure as="div" className="mt-2 border-t border-line pt-2">
            <DisclosureButton className="group flex w-full items-center justify-between gap-2 text-left text-xs">
              <span className="text-foreground">
                <span className="font-medium">
                  {chainSlugs.length} {chainSlugs.length === 1 ? 'chain' : 'chains'}
                </span>
                <span className="text-slate">
                  {' '}
                  · {product.members.length} {product.members.length === 1 ? 'listing' : 'listings'}
                </span>
                <span className="mt-0.5 block font-mono text-[11px] uppercase text-slate">{chainSlugs.join(' · ')}</span>
              </span>
              <span className="shrink-0 text-slate transition-transform group-data-open:rotate-180" aria-hidden>
                ▾
              </span>
            </DisclosureButton>
            <DisclosurePanel as="ul" className="mt-2 space-y-1">
            {product.members.map((member) => (
              <li key={member.id} className="flex items-center justify-between gap-2 text-xs text-slate">
                <span className="min-w-0 break-words">
                  <span className="font-mono uppercase">{member.chainSlug}</span>: {member.rawString}
                  {member.price != null ? <span className="ml-1.5 text-teal">{member.price} ден</span> : null}
                </span>
                <button
                  type="button"
                  onClick={() => removeMutation.mutate({ productId: product.id, aliasId: member.id })}
                  disabled={removeMutation.isPending}
                  className="shrink-0 text-danger hover:underline disabled:opacity-50"
                  aria-label={`Remove ${member.rawString}`}
                >
                  remove
                </button>
              </li>
            ))}
            </DisclosurePanel>
          </Disclosure>

          {attaching ? (
            <div className="mt-2 border-t border-line pt-2">
              <BaseCombobox
                value=""
                query={search}
                onQueryChange={setSearch}
                options={unmatchedOptions}
                loading={unmatchedQuery.isFetching}
                placeholder="Search unmatched raw strings (латиница or кирилица)..."
                emptyText="No unmatched strings found"
                onChange={(pickedValue) => {
                  const item = unmatchedItems[Number(pickedValue)];
                  if (!item) return;
                  attachMutation.mutate({
                    productId: product.id,
                    body: { chainId: item.chainId, rawString: item.rawString },
                  });
                }}
              />
            </div>
          ) : null}

          {showSimilar ? (
            <div className="mt-2 space-y-1.5 border-t border-line pt-2">
              {similarQuery.isLoading ? (
                <span className="text-xs text-slate">Searching…</span>
              ) : similarQuery.data && similarQuery.data.length > 0 ? (
                similarQuery.data.map((candidate) => (
                  <div
                    key={candidate.product.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-line px-2 py-1.5 text-xs"
                  >
                    <div>
                      <span className="text-foreground">{candidate.product.canonicalName}</span>
                      {candidate.product.price != null ? (
                        <span className="ml-1.5 font-medium text-teal">{candidate.product.price} ден</span>
                      ) : null}
                      <span className="ml-1.5 text-slate">{Math.round(candidate.score * 100)}% similar</span>
                      {candidate.product.members.length > 0 ? (
                        <span className="ml-1.5 text-slate">
                          ({candidate.product.members.map((m) => m.chainSlug).join(', ')})
                        </span>
                      ) : null}
                    </div>
                    <ActionButton
                      variant="approve"
                      loading={mergeMutation.isPending}
                      onClick={() =>
                        mergeMutation.mutate({
                          keeperProductId: product.id,
                          memberProductIds: [product.id, candidate.product.id],
                        })
                      }
                    >
                      Merge
                    </ActionButton>
                  </div>
                ))
              ) : (
                <span className="text-xs text-slate">No similar products found</span>
              )}
            </div>
          ) : null}

          {error ? (
            <div className="mt-2">
              <FormBanner tone="error">
                {ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}
              </FormBanner>
            </div>
          ) : null}

          <div className="mt-2 flex gap-3">
            <button
              type="button"
              onClick={() => setAttaching((v) => !v)}
              className="text-xs text-teal hover:underline"
            >
              {attaching ? 'Cancel' : '+ Attach item'}
            </button>
            <button
              type="button"
              onClick={() => setShowSimilar((v) => !v)}
              className="text-xs text-teal hover:underline"
            >
              {showSimilar ? 'Hide similar products' : 'Similar products'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
