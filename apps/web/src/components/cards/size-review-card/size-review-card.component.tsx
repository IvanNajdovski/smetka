'use client';

import { useState } from 'react';

import { useResolveSizeReviewMutation } from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BaseInput } from '@/components/inputs/base-input/base-input.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { SIZE_REASON_LABELS, SIZE_SOURCE_LABELS, SIZE_UNITS } from './size-review-card.constants';
import { formatSize, nameWithSize, perUnitLabel } from './size-review-card.helpers';
import type { ISizeChoice, ISizeReviewCardProps } from './size-review-card.types';

// One gold product whose name states a different size than its size
// columns: every listing with its stored size and price, then the readings
// to choose from (stored, the name's, the parser's), each with its price
// per kg / l / piece against the category's typical one. Picking a reading
// rewrites the size in the name below; the suggested one starts picked, so
// a clear case is one click on Save. A size can also be typed.
export const SizeReviewCard = ({ item, onResolved }: ISizeReviewCardProps) => {
  const resolveMutation = useResolveSizeReviewMutation();

  const [picked, setPicked] = useState<number | 'typed' | undefined>(() => {
    const index = item.options.findIndex((o) => o.suggested);
    return index >= 0 ? index : undefined;
  });
  const [name, setName] = useState(() => {
    const suggested = item.options.find((o) => o.suggested);
    return suggested ? nameWithSize(item.goldName, suggested as ISizeChoice) : item.goldName;
  });
  const [typed, setTyped] = useState<{ value: string; unit: ISizeChoice['unit']; packageSize: string }>({
    value: '',
    unit: (item.sizeUnit as ISizeChoice['unit']) ?? 'g',
    packageSize: '1',
  });
  const [setMembers, setSetMembers] = useState(true);

  const typedChoice: ISizeChoice | undefined =
    Number(typed.value) > 0 && Number.isInteger(Number(typed.packageSize)) && Number(typed.packageSize) >= 1
      ? { value: Number(typed.value), unit: typed.unit, packageSize: Number(typed.packageSize) }
      : undefined;
  const choice: ISizeChoice | undefined =
    picked === 'typed' ? typedChoice : picked === undefined ? undefined : (item.options[picked] as ISizeChoice);
  const nameEdited = name.trim() !== '' && name.trim() !== item.goldName;

  const pick = (index: number | 'typed', next?: ISizeChoice) => {
    setPicked(index);
    if (next) setName(nameWithSize(item.goldName, next));
  };

  const resolve = (size?: ISizeChoice) =>
    resolveMutation.mutate(
      {
        goldProductId: item.goldProductId,
        body: {
          ...(size ? { size, setMembers } : {}),
          ...(nameEdited ? { canonicalName: name.trim() } : {}),
        },
      },
      { onSuccess: () => onResolved(item.goldProductId) },
    );

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="font-medium text-foreground">{item.goldName}</div>
      <p className="mt-1 text-xs text-amber">
        {SIZE_REASON_LABELS[item.reason]}
        {item.sizeValue !== undefined && item.sizeUnit
          ? ` · stored ${formatSize({ value: item.sizeValue, unit: item.sizeUnit as ISizeChoice['unit'], packageSize: item.packageSize })}`
          : ' · no size stored'}
      </p>

      <ul className="mt-3 space-y-1 text-xs">
        {item.members.map((m) => (
          <li key={m.silverProductId} className="grid grid-cols-[4.5rem_1fr_auto] gap-2">
            <span className="font-mono uppercase text-slate">{m.chainSlug}</span>
            <span className="text-ink-2">{m.rawString}</span>
            <span className="text-right text-slate">
              {m.sizeValue !== undefined && m.sizeUnit
                ? formatSize({ value: m.sizeValue, unit: m.sizeUnit as ISizeChoice['unit'], packageSize: m.packageSize })
                : '—'}
              {m.price !== undefined ? ` · ${m.price.toLocaleString()} ден` : ''}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
        {item.options.map((o, i) => (
          <button
            key={`${o.value}-${o.unit}-${o.packageSize}`}
            type="button"
            role="radio"
            aria-checked={picked === i}
            onClick={() => pick(i, o as ISizeChoice)}
            className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
              picked === i
                ? 'border-foreground bg-foreground text-background'
                : o.suggested
                  ? 'border-teal/40 bg-teal/10 text-teal hover:border-teal'
                  : 'border-line text-foreground hover:border-ink-2/40'
            }`}
          >
            <span className="font-medium">{formatSize(o as ISizeChoice)}</span>
            <span className="opacity-75">
              {' · '}
              {SIZE_SOURCE_LABELS[o.source]}
              {o.suggested ? ' · suggested' : ''}
            </span>
            {o.pricePerUnit !== undefined ? (
              <span className="block opacity-75">
                {o.pricePerUnit.toLocaleString()} {perUnitLabel(o.unit)}
                {o.typicalPerUnit !== undefined ? ` (typical ${o.typicalPerUnit.toLocaleString()})` : ''}
              </span>
            ) : null}
          </button>
        ))}
        <span
          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
            picked === 'typed' ? 'border-foreground' : 'border-line'
          }`}
        >
          <input
            value={typed.packageSize}
            onChange={(e) => {
              const next = { ...typed, packageSize: e.target.value };
              setTyped(next);
              setPicked('typed');
            }}
            onBlur={() => typedChoice && pick('typed', typedChoice)}
            className="w-10 rounded border border-line bg-surface px-1 py-0.5 text-right"
            aria-label="Pieces in the pack"
            inputMode="numeric"
          />
          <span className="text-slate">x</span>
          <input
            value={typed.value}
            onChange={(e) => {
              setTyped({ ...typed, value: e.target.value });
              setPicked('typed');
            }}
            onBlur={() => typedChoice && pick('typed', typedChoice)}
            className="w-16 rounded border border-line bg-surface px-1 py-0.5 text-right"
            aria-label="Size per piece"
            placeholder="size"
            inputMode="decimal"
          />
          <select
            value={typed.unit}
            onChange={(e) => {
              setTyped({ ...typed, unit: e.target.value as ISizeChoice['unit'] });
              setPicked('typed');
            }}
            className="rounded border border-line bg-surface px-1 py-0.5"
            aria-label="Unit"
          >
            {SIZE_UNITS.map((u) => (
              <option key={u.unit} value={u.unit}>
                {u.label}
              </option>
            ))}
          </select>
        </span>
      </div>

      <div className="mt-3">
        <BaseInput value={name} onChange={(e) => setName(e.target.value)} aria-label="Gold name" />
      </div>

      <label className="mt-2 flex items-center gap-2 text-xs text-slate">
        <input type="checkbox" checked={setMembers} onChange={(e) => setSetMembers(e.target.checked)} />
        Set this size on every listing too
      </label>

      {resolveMutation.error ? (
        <div className="mt-3">
          <FormBanner tone="error">
            {ErrorHelpers.getApiErrorMessage(resolveMutation.error, 'Something went wrong — try again.')}
          </FormBanner>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-3">
        <ActionButton
          variant="approve"
          onClick={() => resolve(choice)}
          disabled={!choice}
          loading={resolveMutation.isPending}
        >
          Save {choice ? formatSize(choice) : 'size'}
        </ActionButton>
        <ActionButton variant="neutral" onClick={() => resolve()} loading={resolveMutation.isPending}>
          {nameEdited ? 'Keep the size, save the name' : 'Leave as it is'}
        </ActionButton>
      </div>
    </div>
  );
};
