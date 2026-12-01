import { DAY_STATE_ORDER, DAY_STATE_STYLES } from '@/components/lists/runs-day-board/runs-day-board.constants';
import { PROBE_HINTS, PROBE_LABELS, STAGE_STYLES } from '@/components/cards/ingest-run-card/ingest-run-card.constants';
import { RUN_STATUS_STYLES } from '@/components/indicators/run-status-badge/run-status-badge.constants';

import type { IIngestStatusLegendProps } from './ingest-status-legend.types';

const Group = ({ title, items }: { title: string; items: { label: string; className: string; hint: string }[] }) => (
  <div>
    <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate">{title}</h3>
    <dl className="flex flex-col gap-1.5">
      {items.map((i) => (
        <div key={i.label} className="flex gap-2 text-xs">
          <dt className={`w-24 shrink-0 font-medium ${i.className}`}>{i.label}</dt>
          <dd className="text-ink-2">{i.hint}</dd>
        </div>
      ))}
    </dl>
  </div>
);

// What every ingest status means, collapsed by default: the chain's state for
// the day, a run's status, a chain's archive/parse step and the poll's check.
// The badges carry the same text as their tooltip.
export const IngestStatusLegend = ({ className = '' }: IIngestStatusLegendProps) => (
  <details className={`rounded-lg border border-line px-3 py-2 text-sm ${className}`}>
    <summary className="cursor-pointer select-none text-xs font-medium text-ink-2">What the statuses mean</summary>
    <div className="mt-3 grid gap-5 lg:grid-cols-2">
      <Group title="Chain today" items={DAY_STATE_ORDER.map((s) => DAY_STATE_STYLES[s])} />
      <Group title="Run" items={Object.values(RUN_STATUS_STYLES)} />
      <Group title="Download / parse step" items={Object.values(STAGE_STYLES).map((s) => ({ ...s, label: s.label === '–' ? '– (skipped)' : s.label }))} />
      <Group
        title="Check (poll)"
        items={Object.entries(PROBE_HINTS).map(([k, hint]) => ({ label: PROBE_LABELS[k as keyof typeof PROBE_LABELS], className: 'text-foreground', hint }))}
      />
    </div>
  </details>
);
