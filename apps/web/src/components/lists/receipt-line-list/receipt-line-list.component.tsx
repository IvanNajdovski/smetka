'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowTrendingDownIcon, CheckCircleIcon, ExclamationTriangleIcon, QuestionMarkCircleIcon } from '@heroicons/react/20/solid';
import { ChevronDownIcon } from '@heroicons/react/20/solid';
import { MATCHED_OPEN_MAX } from '@smetka/api-client';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { UnavailableBadge } from '@/components/indicators/unavailable-badge/unavailable-badge.component';
import { AlertSwitch } from '@/components/inputs/alert-switch/alert-switch.component';
import { ReceiptLineSuggestions } from '@/components/lists/receipt-line-suggestions/receipt-line-suggestions.component';

import type { IReceiptLineWithProduct } from '@smetka/shared-types';

import type { IReceiptLineListProps } from './receipt-line-list.types';

// one row per product: the same product printed on several lines (bought
// twice, or scanned at two prices) is summed; unitPrice null when they differ
const collapseByProduct = (lines: IReceiptLineWithProduct[]) => {
  const rows = new Map<
    string,
    IReceiptLineWithProduct & { unitPriceOrNull: number | null; printed: IReceiptLineWithProduct[] }
  >();
  for (const line of lines) {
    const key = line.goldProductId as string;
    const row = rows.get(key);
    if (!row) {
      rows.set(key, { ...line, unitPriceOrNull: line.unitPrice, printed: [line] });
      continue;
    }
    row.printed.push(line);
    row.qty = Math.round((row.qty + line.qty) * 1000) / 1000;
    row.lineTotal = Math.round((row.lineTotal + line.lineTotal) * 100) / 100;
    if (row.unitPriceOrNull !== line.unitPrice) row.unitPriceOrNull = null;
  }
  return [...rows.values()];
};

// weighed goods keep their grams (1,086), counted goods print whole
const formatQty = (qty: number) => (Number.isInteger(qty) ? String(qty) : qty.toLocaleString('mk-MK', { maximumFractionDigits: 3 }));

// a receipt's lines in two groups: the ones we know (photo opening at full
// size, name linking to the product, what was paid, the follow heart, and
// "Change product" for a wrong match) and the ones we couldn't tell, each with "Find the product" opening its suggestions
export const ReceiptLineList = ({ receipt, openUnmatched = false, selection }: IReceiptLineListProps) => {
  const locale = useLocale();
  const tAccount = useTranslations('Account');
  const tr = useTranslations('Receipts');
  const localName = useLocalName();

  const [openLines, setOpenLines] = useState<string[]>(() =>
    openUnmatched ? receipt.lines.filter((l) => !l.goldProductId).map((l) => l.id) : [],
  );

  // a scan folds a longer receipt's matched lines: the ones to review matter
  const [isMatchedOpen, setIsMatchedOpen] = useState(!selection || receipt.lines.length <= MATCHED_OPEN_MAX);

  // the matched product whose printed lines are being given another one
  const [changing, setChanging] = useState<string>();

  // the ones another chain usually sells cheaper first
  const matched = collapseByProduct(receipt.lines.filter((l) => l.goldProductId)).sort(
    (a, b) => Number(Boolean(b.cheaperAt?.length)) - Number(Boolean(a.cheaperAt?.length)),
  );
  // today's prices for the matched products (the shopping list's query): one
  // with none is marked before it goes on the list
  const today = useListProductsQuery(selection ? [] : matched.map((l) => l.goldProductId as string));
  const pricedToday = new Set((today.data?.items ?? []).map((p) => p.goldProductId));
  const isUnavailable = (goldProductId: string | undefined) =>
    Boolean(today.data) && Boolean(goldProductId) && !pricedToday.has(goldProductId as string);
  const unmatched = receipt.lines.filter((l) => !l.goldProductId);

  const toggle = (lineId: string) =>
    setOpenLines((ids) => (ids.includes(lineId) ? ids.filter((id) => id !== lineId) : [...ids, lineId]));

  const paid = (qty: number, unitPrice: number | null, lineTotal: number) =>
    qty === 1
      ? formatDenars(lineTotal, locale)
      : unitPrice === null
        ? `${formatQty(qty)} × · ${formatDenars(lineTotal, locale)}`
        : `${formatQty(qty)} × ${formatDenars(unitPrice, locale)} = ${formatDenars(lineTotal, locale)}`;

  return (
    <div className="flex flex-col gap-6">
      {unmatched.length > 0 ? (
        <section aria-labelledby="unmatched-heading">
          <h3 id="unmatched-heading" className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <QuestionMarkCircleIcon aria-hidden className="size-4 text-amber" />
            {tr('notMatched', { count: unmatched.length })}
          </h3>
          <p className="mt-0.5 text-xs text-slate">{tr('notMatchedHint')}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {unmatched.map((line) => {
              const isOpen = openLines.includes(line.id);
              return (
                <li key={line.id} className="rounded-card border border-amber/40 p-3">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-sm break-words text-foreground">{line.rawString}</p>
                      <p className="mt-0.5 text-xs text-slate">{paid(line.qty, line.unitPrice, line.lineTotal)}</p>
                    </div>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggle(line.id)}
                      className="shrink-0 rounded-control px-2.5 py-1.5 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                    >
                      {isOpen ? tr('hide') : tr('findProduct')}
                    </button>
                  </div>
                  {isOpen ? (
                    <div className="mt-3">
                      <ReceiptLineSuggestions receiptId={receipt.id} line={line} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="matched-heading">
        {selection && matched.length > 0 ? (
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">{tr('addToMine')}</p>
              <p className="mt-0.5 text-xs text-slate">
                {selection.pickedCount > 0 && selection.pickedCount < matched.length
                  ? `${tr('addToMineSome', { picked: selection.pickedCount, count: matched.length })} `
                  : ''}
                {tr('addToMineHint')}
              </p>
            </div>
            <AlertSwitch label={tr('addToMine')} checked={selection.pickedCount > 0} onChange={selection.onToggleAll} />
          </div>
        ) : null}
        <h3 id="matched-heading" className="text-sm font-semibold text-foreground">
          {selection && matched.length > 0 ? (
            <button
              type="button"
              aria-expanded={isMatchedOpen}
              onClick={() => setIsMatchedOpen((open) => !open)}
              className="flex w-full items-center gap-1.5 rounded-control py-1.5 text-left focus-visible:outline-2 focus-visible:outline-teal"
            >
              <CheckCircleIcon aria-hidden className="size-4 text-teal" />
              {tr('matched', { count: matched.length })}
              <ChevronDownIcon aria-hidden className={`ml-auto size-5 text-slate transition-transform ${isMatchedOpen ? 'rotate-180' : ''}`} />
            </button>
          ) : (
            <span className="flex items-center gap-1.5">
              <CheckCircleIcon aria-hidden className="size-4 text-teal" />
              {tr('matched', { count: matched.length })}
            </span>
          )}
        </h3>
        {matched.length === 0 ? (
          <p className="mt-1 text-sm text-slate">{tr('noneMatched')}</p>
        ) : !isMatchedOpen ? null : (
          <ul className="mt-2 flex flex-col divide-y divide-line rounded-card border border-line">
            {matched.map((line) => {
              const name = line.productName
                ? localName({ mk: line.productName, en: line.productNameEn })
                : line.rawString;
              return (
                <li key={line.id} className="p-2.5">
                  <div className="flex items-center gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <ProductPhotoButton imageUrl={line.productImageUrl} name={name} productId={line.goldProductId} />
                      <div className="min-w-0">
                        {/* a product with no photo has no public page yet: plain text; so in a scan, which a link would leave */}
                        {line.productImageUrl && !selection ? (
                          <Link
                            href={`/products/${line.goldProductId}`}
                            className="line-clamp-2 rounded-control text-sm text-foreground hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                          >
                            {name}
                          </Link>
                        ) : (
                          <p className="line-clamp-2 text-sm text-foreground">{name}</p>
                        )}
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate">
                          <span>{paid(line.qty, line.unitPriceOrNull, line.lineTotal)}</span>
                          <button
                            type="button"
                            aria-expanded={changing === line.goldProductId}
                            aria-label={tr('changeProductOf', { name })}
                            onClick={() => setChanging((id) => (id === line.goldProductId ? undefined : line.goldProductId))}
                            className="rounded-control py-1 font-medium text-slate underline decoration-line underline-offset-2 hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
                          >
                            {changing === line.goldProductId ? tr('hide') : tr('changeProduct')}
                          </button>
                        </p>
                        {line.cheaperAt?.length ? (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-teal">
                              <ArrowTrendingDownIcon aria-hidden className="size-3.5 shrink-0" />
                              {tAccount('lineUsuallyCheaperAt')}
                            </span>
                            {line.cheaperAt.map((at) => (
                              <span
                                key={at.chainId}
                                className="inline-flex items-center gap-1 rounded-chip bg-teal-soft py-0.5 pr-1.5 pl-0.5 text-xs text-foreground"
                                title={tAccount('lineUsuallyCheaperHint', {
                                  weeks: at.weeks,
                                  total: at.ofWeeks,
                                  amount: formatDenars(at.saving, locale),
                                })}
                              >
                                <ChainMark logoUrl={at.logoUrl} logoOnDark={at.logoOnDark} name={at.name} size="xs" />
                                <span className="font-medium">{at.name}</span>
                                <span className="text-teal tabular-nums">−{formatDenars(at.saving, locale)}</span>
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {isUnavailable(line.goldProductId) ? <UnavailableBadge className="mt-1 mr-1" /> : null}
                        {line.unitPriceOrNull !== null &&
                        line.listedPrice !== undefined &&
                        Math.abs(line.listedPrice - line.unitPriceOrNull) >= 0.01 ? (
                          <p
                            className="mt-1 inline-flex items-center gap-1 rounded-chip bg-amber-soft px-1.5 py-0.5 text-xs text-foreground"
                            title={tAccount('lineListedHint')}
                          >
                            <ExclamationTriangleIcon aria-hidden className="size-3.5 text-amber" />
                            {tAccount('lineListed', {
                              store: receipt.chainName ?? tAccount('lineListedChain'),
                              amount: formatDenars(line.listedPrice, locale),
                            })}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    {line.goldProductId && !selection ? (
                      <ProductActions
                        details={{ name: line.productName, nameEn: line.productNameEn, imageUrl: line.productImageUrl }}
                        goldProductId={line.goldProductId}
                        name={name}
                      />
                    ) : null}
                    {selection ? (
                      <input
                        type="checkbox"
                        checked={selection.isSelected(line.goldProductId as string)}
                        aria-label={tr('followLabel', { name })}
                        onChange={() => selection.onToggle(line.goldProductId as string)}
                        className="size-5 shrink-0 accent-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                      />
                    ) : null}
                  </div>
                  {changing === line.goldProductId ? (
                    <div className="mt-3 flex flex-col gap-4 border-t border-line pt-3">
                      {line.printed.map((printed) => (
                        <div key={printed.id}>
                          <p className="mb-2 text-xs text-slate">
                            {tr('onReceipt')} <span className="font-mono text-foreground">{printed.rawString}</span>
                          </p>
                          <ReceiptLineSuggestions receiptId={receipt.id} line={printed} onMatched={() => setChanging(undefined)} />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
