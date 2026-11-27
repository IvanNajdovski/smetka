'use client';

import { ReportStatusEnum, ReportTargetEnum } from '@smetka/shared-types';
import { BRAND_REPORT_REASONS, CHAIN_REQUEST_KINDS, PRODUCT_REPORT_REASONS } from '@smetka/validation';

import { useReportsQuery } from '@/api/queries/reports/reports.queries';
import { useAdminListParams } from '@/hooks/use-admin-list-params/use-admin-list-params.hook';
import { AdminDataList } from '@/components/layouts/admin-data-list/admin-data-list.component';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { ReportCard } from '@/components/cards/report-card/report-card.component';
import { REASON_LABELS } from '@/components/cards/report-card/report-card.constants';

const PAGE_SIZE = 30;
const TARGETS = [
  { value: ReportTargetEnum.Product, label: 'Products' },
  { value: ReportTargetEnum.Brand, label: 'Brands' },
  { value: ReportTargetEnum.ChainRequest, label: 'Chain requests' },
];
const STATUSES = [
  { value: ReportStatusEnum.Open, label: 'Open' },
  { value: ReportStatusEnum.Resolved, label: 'Resolved' },
  { value: ReportStatusEnum.Dismissed, label: 'Dismissed' },
];

// Reports: "Report a problem" from the public product and brand pages and
// chain requests ("Store missing? Request it"),
// newest first; reason chips (any of the picked), product/brand tabs with
// open counts, and a status select. Target and status live in the URL.
export const ReportAdminList = () => {
  const params = useAdminListParams();

  const target = (params.get('target') as ReportTargetEnum | undefined) ?? ReportTargetEnum.Product;
  const status = (params.get('status') as ReportStatusEnum | undefined) ?? ReportStatusEnum.Open;
  const reportsQuery = useReportsQuery({
    target,
    status,
    reason: params.filter,
    search: params.query,
    limit: PAGE_SIZE,
    offset: params.page * PAGE_SIZE,
  });
  const data = reportsQuery.data;
  const reasons =
    target === ReportTargetEnum.Product
      ? PRODUCT_REPORT_REASONS
      : target === ReportTargetEnum.Brand
        ? BRAND_REPORT_REASONS
        : CHAIN_REQUEST_KINDS;

  return (
    <AdminDataList
      title="Reports"
      description="What visitors flagged with “Report a problem” on the product and brand pages, and the chains shoppers and owners asked for with “Store missing? Request it”. Fix it from the product or brand link, then mark it Resolved; Dismiss a report that's wrong or spam. Nothing about the sender is stored, except the contact an owner leaves."
      searchPlaceholder="Search by product, brand or chain name, town or the note…"
      filters={reasons.map((key) => ({ key, label: REASON_LABELS[key] ?? key }))}
      filterCounts={data?.reasons}
      params={params}
      total={data?.total}
      pageSize={PAGE_SIZE}
      isLoading={reportsQuery.isLoading}
      isFetching={reportsQuery.isPlaceholderData}
      isEmpty={!data?.items.length}
      toolbar={
        <div className="flex items-center gap-2">
          <div role="tablist" aria-label="Reported" className="flex rounded-control border border-line p-0.5">
            {TARGETS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={t.value === target}
                onClick={() => params.update({ target: t.value === ReportTargetEnum.Product ? undefined : t.value, f: undefined })}
                className="rounded-control px-3 py-1.5 text-sm text-ink-2 aria-selected:bg-teal-soft aria-selected:font-medium aria-selected:text-teal"
              >
                {t.label}
                {data ? <span className="ml-1.5 tabular-nums opacity-70">{data.open[t.value]}</span> : null}
              </button>
            ))}
          </div>
          <div className="w-36">
            <BaseSelect
              aria-label="Status"
              value={status}
              onChange={(e) => params.set('status', e.target.value === ReportStatusEnum.Open ? undefined : e.target.value)}
              options={STATUSES}
            />
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {data?.items.map((report) => <ReportCard key={report.id} report={report} />)}
      </div>
    </AdminDataList>
  );
};
