import { RUN_STATUS_STYLES } from './run-status-badge.constants';
import type { IRunStatusBadgeProps } from './run-status-badge.types';

export const RunStatusBadge = ({ status }: IRunStatusBadgeProps) => {
  const style = RUN_STATUS_STYLES[status] ?? RUN_STATUS_STYLES.running;
  return (
    <span className={`inline-flex rounded-chip border px-2 py-0.5 text-xs font-medium ${style.className}`}>
      {style.label}
    </span>
  );
};
