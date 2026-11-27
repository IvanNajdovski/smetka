'use client';

import Link from 'next/link';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid';
import { BuildingStorefrontIcon } from '@heroicons/react/24/outline';
import { ReportStatusEnum, ReportTargetEnum } from '@smetka/shared-types';

import { useSetReportStatusMutation } from '@/api/queries/reports/reports.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { SITE_URL } from '@/utils/constants/site.constants';

import { REASON_LABELS } from './report-card.constants';
import type { IReportCardProps } from './report-card.types';

// one visitor report: what it's about (with links to fix it), the reasons,
// the note, and Resolve / Dismiss (or Reopen once settled)
export const ReportCard = ({ report }: IReportCardProps) => {
  const mutation = useSetReportStatusMutation();

  const isProduct = report.target === ReportTargetEnum.Product;
  const isRequest = report.target === ReportTargetEnum.ChainRequest;
  const targetId = isProduct ? report.goldProductId : report.brandId;
  const name = report.currentName ?? report.targetName;
  const editHref = targetId ? (isProduct ? `/gold/${targetId}` : `/brands?q=${encodeURIComponent(name)}`) : null;
  const publicHref = targetId ? `${SITE_URL}/${isProduct ? 'products' : 'brands'}/${targetId}` : null;
  const busy = mutation.isPending;
  const created = new Date(report.createdAt);

  const setStatus = (status: ReportStatusEnum) => mutation.mutate({ id: report.id, status });

  return (
    <article className="flex gap-4 rounded-card border border-line bg-surface p-4">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-control border border-line bg-white">
        {isRequest ? (
          <BuildingStorefrontIcon aria-hidden className="size-7 text-slate" />
        ) : report.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- external and API-served images
          <img src={resolveThumbUrl(report.imageUrl)} alt="" className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-xs text-slate">No image</span>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {editHref ? (
            <Link href={editHref} className="font-medium text-foreground hover:text-teal hover:underline">
              {name}
            </Link>
          ) : (
            <span className="font-medium text-foreground">{report.targetName}</span>
          )}
          {!targetId && !isRequest ? <span className="text-xs text-danger">merged away or deleted</span> : null}
          {report.currentName && report.currentName !== report.targetName ? (
            <span className="text-xs text-slate">reported as “{report.targetName}”</span>
          ) : null}
          {publicHref ? (
            <a href={publicHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-slate hover:text-teal">
              Public page <ArrowTopRightOnSquareIcon aria-hidden className="size-3" />
            </a>
          ) : null}
        </div>

        <ul className="flex flex-wrap gap-1.5">
          {isRequest && report.requester ? (
            <li
              className={`rounded-chip px-2 py-0.5 text-xs font-medium ${report.requester === 'owner' ? 'bg-teal text-paper' : 'bg-background text-ink-2'}`}
            >
              {report.requester === 'owner' ? 'Owner' : 'Shopper'}
            </li>
          ) : null}
          {report.storeCount ? (
            <li className="rounded-chip border border-line px-2 py-0.5 text-xs text-ink-2">
              {report.storeCount} {report.storeCount === 1 ? 'store' : 'stores'}
            </li>
          ) : null}
          {report.reasons.map((reason) => (
            <li key={reason} className="rounded-chip bg-amber-soft px-2 py-0.5 text-xs font-medium text-foreground">
              {REASON_LABELS[reason] ?? reason}
            </li>
          ))}
          {report.town ? (
            <li className="rounded-chip border border-line px-2 py-0.5 text-xs text-ink-2">in {report.town}</li>
          ) : null}
          {report.chainName ? (
            <li className="rounded-chip border border-line px-2 py-0.5 text-xs text-ink-2">at {report.chainName}</li>
          ) : null}
        </ul>

        {report.contact ? (
          <p className="text-sm text-foreground">
            Contact: <span className="font-medium select-all">{report.contact}</span>
          </p>
        ) : null}

        {report.message ? <p className="text-sm whitespace-pre-line text-ink-2">{report.message}</p> : null}

        <p className="text-xs text-slate">
          {created.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · site in {report.locale.toUpperCase()}
          {report.resolvedAt ? ` · ${report.status} ${new Date(report.resolvedAt).toLocaleDateString('en-GB')}` : ''}
        </p>
      </div>

      <div className="flex shrink-0 flex-col gap-2">
        {report.status === ReportStatusEnum.Open ? (
          <>
            <ActionButton variant="approve" size="sm" loading={busy} onClick={() => setStatus(ReportStatusEnum.Resolved)}>
              Resolved
            </ActionButton>
            <ActionButton variant="neutral" size="sm" disabled={busy} onClick={() => setStatus(ReportStatusEnum.Dismissed)}>
              Dismiss
            </ActionButton>
          </>
        ) : (
          <ActionButton variant="neutral" size="sm" loading={busy} onClick={() => setStatus(ReportStatusEnum.Open)}>
            Reopen
          </ActionButton>
        )}
      </div>
    </article>
  );
};
