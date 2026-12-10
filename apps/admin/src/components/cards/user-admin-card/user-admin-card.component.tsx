'use client';

import { useState } from 'react';

import { UserRoleEnum } from '@smetka/shared-types';
import { FormBanner } from '@smetka/ui';

import { useDeleteUserMutation, useUpdateUserMutation } from '@/api/queries/admin/admin-data.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import type { IUserAdminCardProps } from './user-admin-card.types';

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// One account on Admin > Users: what it holds, and disable / enable, make
// admin / user, delete. Disabling signs the user out at once (their logins
// stop working) and keeps everything; deleting removes the account and its
// lists, followed products and receipts, after a second click.
export const UserAdminCard = ({ user, isSelf }: IUserAdminCardProps) => {
  const update = useUpdateUserMutation();
  const remove = useDeleteUserMutation();
  const [reason, setReason] = useState('');
  const [isDeleteArmed, setIsDeleteArmed] = useState(false);

  const busy = update.isPending || remove.isPending;
  const error = update.error ?? remove.error;
  const isAdmin = user.role === UserRoleEnum.Admin;
  const isDisabled = Boolean(user.disabledAt);

  return (
    <div className={`rounded-lg border bg-surface p-4 text-sm ${isDisabled ? 'border-danger' : 'border-line'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="min-w-0 truncate font-medium text-foreground" title={user.email}>
          {user.email}
        </span>
        <span className="flex gap-1.5 text-xs">
          {isAdmin ? <span className="rounded-chip bg-teal-soft px-2 py-0.5 font-medium text-teal">admin</span> : null}
          {isDisabled ? <span className="rounded-chip bg-danger-soft px-2 py-0.5 font-medium text-danger">disabled</span> : null}
          {!user.emailVerified ? <span className="rounded-chip bg-amber-soft px-2 py-0.5 font-medium text-foreground">unconfirmed</span> : null}
        </span>
      </div>
      <p className="mt-1 text-xs text-slate">
        joined {day(user.createdAt)} · last login {day(user.lastLoginAt)}
      </p>
      <p className="mt-1 text-xs text-ink-2">
        {user.listCount} lists · {user.followedCount} followed · {user.receiptCount} receipts
      </p>
      {isDisabled ? (
        <p className="mt-1 text-xs text-danger">
          disabled {day(user.disabledAt)}
          {user.disabledReason ? `: ${user.disabledReason}` : ''}
        </p>
      ) : null}

      {error ? (
        <div className="mt-3">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner>
        </div>
      ) : null}

      {isSelf ? (
        <p className="mt-3 text-xs text-slate">This is you.</p>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          {!isDisabled ? (
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              placeholder="Reason for disabling (optional)"
              className="rounded-control border border-line bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-slate focus-visible:outline-2 focus-visible:outline-teal"
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            {isDisabled ? (
              <ActionButton size="sm" variant="approve" disabled={busy} onClick={() => update.mutate({ id: user.id, body: { disabled: false } })}>
                Enable
              </ActionButton>
            ) : (
              <ActionButton
                size="sm"
                variant="reject"
                disabled={busy}
                onClick={() => update.mutate({ id: user.id, body: { disabled: true, disabledReason: reason.trim() || null } })}
              >
                Disable
              </ActionButton>
            )}
            <ActionButton
              size="sm"
              variant="neutral"
              disabled={busy}
              onClick={() => update.mutate({ id: user.id, body: { role: isAdmin ? 'user' : 'admin' } })}
            >
              {isAdmin ? 'Make user' : 'Make admin'}
            </ActionButton>
            {!isAdmin ? (
              <ActionButton
                size="sm"
                variant="reject"
                disabled={busy}
                loading={remove.isPending}
                onClick={() => (isDeleteArmed ? remove.mutate(user.id) : setIsDeleteArmed(true))}
              >
                {isDeleteArmed ? 'Click again: delete for good' : 'Delete'}
              </ActionButton>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
