'use client';

import { pageItems } from './pagination.helpers';
import type { IPaginationProps } from './pagination.types';

const BUTTON_CLASS =
  'min-w-8 rounded-md border px-2 py-1 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40';

// "Showing 31–60 of 412" with Previous / numbered pages / Next. Shown
// whenever there is a row, so the count is always visible; renders nothing
// for an empty list.
export const Pagination = ({ page, pageSize, total, onChange }: IPaginationProps) => {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  if (total <= 0) return null;

  const from = page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);

  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm text-slate">
        Showing {from}–{to} of {total}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page === 0}
          className={`${BUTTON_CLASS} border-line bg-surface text-ink-2 hover:border-ink-2/30`}
        >
          Previous
        </button>
        {pageItems(page, pageCount).map((item, i) =>
          item === 'gap' ? (
            <span key={`gap-${i}`} className="px-1 text-sm text-slate">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onChange(item)}
              aria-current={item === page ? 'page' : undefined}
              className={`${BUTTON_CLASS} ${
                item === page
                  ? 'border-teal/30 bg-teal-soft font-medium text-teal'
                  : 'border-line bg-surface text-ink-2 hover:border-ink-2/30'
              }`}
            >
              {item + 1}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= pageCount - 1}
          className={`${BUTTON_CLASS} border-line bg-surface text-ink-2 hover:border-ink-2/30`}
        >
          Next
        </button>
      </div>
    </nav>
  );
};
