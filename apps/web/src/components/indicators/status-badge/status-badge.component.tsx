import { STATUS_BADGE_CLASSES, STATUS_BADGE_LABEL } from './status-badge.constants';
import type { IStatusBadgeProps } from './status-badge.types';

export const StatusBadge = ({ status }: IStatusBadgeProps) => {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[status]}`}
    >
      {STATUS_BADGE_LABEL[status]}
    </span>
  );
};
