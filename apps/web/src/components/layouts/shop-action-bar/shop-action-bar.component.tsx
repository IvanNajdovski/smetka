'use client';

import type { IShopActionBarProps } from './shop-action-bar.types';

// /shop's one main action per step, always in reach: a bar stuck to the
// bottom of the screen with where the step stands and its button (Start
// shopping, Finish). Full width on a phone, a card from `sm`.
export const ShopActionBar = ({ summary, detail, actionLabel, onAction, isDisabled, icon }: IShopActionBarProps) => (
  <div className="sticky bottom-0 z-20 -mx-4 mt-2 flex items-center gap-3 border-t border-line bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:mb-2 sm:rounded-card sm:border sm:shadow-sm">
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-semibold text-foreground tabular-nums">{summary}</p>
      {detail ? <div className="truncate text-xs text-slate">{detail}</div> : null}
    </div>
    <button
      type="button"
      onClick={onAction}
      disabled={isDisabled}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-control bg-teal px-5 py-3 text-sm font-semibold text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      {actionLabel}
      {icon}
    </button>
  </div>
);
