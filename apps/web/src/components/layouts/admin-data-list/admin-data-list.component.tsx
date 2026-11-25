'use client';

import { FilterChip } from '@/components/inputs/filter-chip/filter-chip.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { Pagination } from '@/components/navigation/pagination/pagination.component';

import type { IAdminDataListProps } from './admin-data-list.types';

// one admin data section (Manufacturers, Chains, Brands, Silver, Gold): a
// heading with the row count, the search box (every name, either script),
// quick-filter chips with their counts, the rows, and pages. What's typed
// and picked lives in the URL (useAdminListParams).
export const AdminDataList = ({
  title,
  description,
  searchPlaceholder,
  filters,
  filterCounts,
  params,
  total,
  pageSize,
  isLoading,
  isFetching,
  isEmpty,
  toolbar,
  children,
}: IAdminDataListProps) => (
  <>
    <div className="mb-5">
      <div className="flex items-baseline gap-3">
        <h1 className="text-xl font-semibold text-foreground">{title}</h1>
        <span className="rounded-chip bg-ink-2/5 px-2.5 py-0.5 text-xs text-slate tabular-nums">
          {total === undefined ? 'counting…' : total.toLocaleString()}
        </span>
      </div>
      {description ? <p className="mt-1 max-w-3xl text-sm text-slate">{description}</p> : null}
    </div>

    <div className="mb-3 flex flex-wrap items-center gap-3">
      <input
        type="search"
        value={params.search}
        onChange={(e) => params.setSearch(e.target.value)}
        placeholder={searchPlaceholder}
        aria-label={searchPlaceholder}
        className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20 sm:w-80"
      />
      {toolbar}
    </div>

    {filters.length ? (
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <FilterChip
            key={f.key}
            label={f.label}
            count={filterCounts?.[f.key]}
            checked={params.filters.has(f.key)}
            onChange={(on) => params.toggleFilter(f.key, on)}
          />
        ))}
      </div>
    ) : null}

    {isLoading ? (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    ) : isEmpty ? (
      <div className="rounded-lg border border-dashed border-line px-6 py-12 text-center text-sm text-slate">
        Nothing matches this search and these filters.
      </div>
    ) : (
      <div className={isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'}>{children}</div>
    )}

    {total ? (
      <div className="mt-6 pb-10">
        <Pagination page={params.page} pageSize={pageSize} total={total} onChange={params.setPage} />
      </div>
    ) : null}
  </>
);
