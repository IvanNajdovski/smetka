import { AUDIT_LIKELY_SCORE } from '@smetka/shared-types';

import { AUDIT_KIND_HINTS } from '@/components/cards/audit-finding-card/audit-finding-card.constants';
import { auditKindLabel } from '@/components/cards/audit-finding-card/audit-finding-card.helpers';

import type { IWarningTagProps } from './warning-tag.types';

// one kind of open audit finding: red when it's likely a real mistake,
// amber when it's only worth a look
export const WarningTag = ({ kind, score, since }: IWarningTagProps) => {
  const isLikely = score >= AUDIT_LIKELY_SCORE;
  const found = since ? `, found ${new Date(since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : '';
  return (
    <span
      title={`${isLikely ? 'Likely wrong' : 'Worth a look'}: score ${score.toFixed(1)}${found}. ${AUDIT_KIND_HINTS[kind] ?? ''}`}
      className={`whitespace-nowrap rounded-chip px-2 py-0.5 text-xs font-medium ${isLikely ? 'bg-danger-soft text-danger' : 'bg-amber-soft text-foreground'}`}
    >
      {auditKindLabel(kind)}
    </span>
  );
};
