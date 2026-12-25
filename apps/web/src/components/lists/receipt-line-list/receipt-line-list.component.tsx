'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import type { ILineReview } from '@smetka/api-client';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowTrendingDownIcon, CheckCircleIcon, ExclamationTriangleIcon, QuestionMarkCircleIcon } from '@heroicons/react/20/solid';
import { groupLinesByCategory, MATCHED_OPEN_MAX, openReviewLine, REVIEW_START, toggleReviewLine } from '@smetka/api-client';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { AccordionButton } from '@/components/buttons/accordion-button/accordion-button.component';
import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { UnavailableBadge } from '@/components/indicators/unavailable-badge/unavailable-badge.component';
import { ViewModeToggle } from '@/components/navigation/view-mode-toggle/view-mode-toggle.component';
import { ProductViewModeEnum } from '@/components/navigation/view-mode-toggle/view-mode-toggle.constants';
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
export const ReceiptLineList = ({ receipt, selection }: IReceiptLineListProps) => {
  const locale = useLocale();
  const tAccount = useTranslations('Account');
  const tr = useTranslations('Receipts');
  const localName = useLocalName();

  // one line without a product open at a time; a scan opens the first, and the next after a pick
  const [review, setReview] = useState<ILineReview>(selection ? REVIEW_START : { ...REVIEW_START, openId: null });

  // a longer receipt's products start folded: in a scan the ones to review
  // matter, on the page what it costs elsewhere comes after them
  const isShort = receipt.lines.length <= MATCHED_OPEN_MAX;
  const [isMatchedOpen, setIsMatchedOpen] = useState(isShort);
  // the page's products in a fold per department or as one list; the folds
  // start open on a short receipt, closed on a longer one
  const [view, setView] = useState(ProductViewModeEnum.Categories);
  const [toggledGroups, setToggledGroups] = useState<string[]>([]);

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

  const unmatchedIds = unmatched.map((l) => l.id);
  const openLine = openReviewLine(review, unmatchedIds);

  const paid = (qty: number, unitPrice: number | null, lineTotal: number) =>
    qty === 1
      ? formatDenars(lineTotal, locale)
      : unitPrice === null
        ? `${formatQty(qty)} × · ${formatDenars(lineTotal, locale)}`
        : `${formatQty(qty)} × ${formatDenars(unitPrice, locale)} = ${formatDenars(lineTotal, locale)}`;

  const groups = selection ? [] : groupLinesByCategory(matched);
  const isGrouped = view === ProductViewModeEnum.Categories && groups.length > 1;

  const renderProduct = (line: (typeof matched)[number]) => {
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
              {line.packUnits ? <p className="text-xs text-slate">{tr('soldLoose', { count: line.packUnits })}</p> : null}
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
  };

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
              const isOpen = openLine === line.id;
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
                      onClick={() => setReview((r) => toggleReviewLine(r, unmatchedIds, line.id))}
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
        {/* the switch lies over the heading, left of its arrow, so opening moves neither */}
        <div className="relative flex min-h-10 items-center">
          <h3 id="matched-heading" className="flex min-w-0 flex-1">
            {matched.length > 0 ? (
              <AccordionButton
                icon={<CheckCircleIcon aria-hidden className="size-4 shrink-0 text-teal" />}
                label={tr(selection ? 'matched' : 'productsCount', { count: matched.length })}
                isOpen={isMatchedOpen}
                onToggle={() => setIsMatchedOpen((open) => !open)}
              />
            ) : (
              <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <CheckCircleIcon aria-hidden className="size-4 text-teal" />
                {tr('matched', { count: matched.length })}
              </span>
            )}
          </h3>
          {isMatchedOpen && groups.length > 1 ? (
            <ViewModeToggle value={view} onChange={setView} className="absolute right-8" />
          ) : null}
        </div>
        {matched.length === 0 ? (
          <p className="mt-1 text-sm text-slate">{tr('noneMatched')}</p>
        ) : !isMatchedOpen ? null : isGrouped ? (
          <ul className="mt-2 flex flex-col divide-y divide-line rounded-card border border-line">
            {groups.map((group) => {
              const isToggled = toggledGroups.includes(group.key);
              const isOpen = isShort !== isToggled;
              const name = group.category
                ? localName({ mk: group.category.name, en: group.category.nameEn, sq: group.category.nameSq })
                : tr('otherCategory');
              return (
                <li key={group.key}>
                  <h4 className="flex px-3 py-1">
                    <AccordionButton
                      label={`${name} (${group.lines.length})`}
                      detail={formatDenars(group.total, locale)}
                      isOpen={isOpen}
                      onToggle={() =>
                        setToggledGroups((keys) => (isToggled ? keys.filter((key) => key !== group.key) : [...keys, group.key]))
                      }
                    />
                  </h4>
                  {isOpen ? (
                    <ul className="flex flex-col divide-y divide-line border-t border-line">{group.lines.map(renderProduct)}</ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-line rounded-card border border-line">{matched.map(renderProduct)}</ul>
        )}
      </section>
    </div>
  );
};
