'use client';

import { useState } from 'react';

import { TRAFFIC_SHARED_BROWSERS, TrafficClientEnum, TrafficNetworkKindEnum } from '@smetka/shared-types';
import { BaseInput, FormBanner } from '@smetka/ui';

import { useCreateTrafficBlockMutation } from '@/api/queries/traffic/traffic.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BaseSelect } from '@/components/inputs/base-select/base-select.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { BLOCK_LENGTHS, BROWSERS_SHOWN, CLIENT_LABELS, EVERYONE, NETWORK_HINTS } from './traffic-visitor-card.constants';
import type { ITrafficVisitorCardProps } from './traffic-visitor-card.types';

const nameOf = (userAgent: string) => userAgent || '(no browser name)';

// One visitor on Admin > Traffic: what they took, their browsers, and Block.
// An address with many browsers or a privacy relay is probably shared, so
// there the block starts on its busiest browser, and blocking everyone asks
// once more.
export const TrafficVisitorCard = ({ visitor: v }: ITrafficVisitorCardProps) => {
  const block = useCreateTrafficBlockMutation();
  const isHosting = v.network?.kind === TrafficNetworkKindEnum.Hosting;
  const isManyBrowsers = v.browsers.length >= TRAFFIC_SHARED_BROWSERS;
  // on a hosting company's address many browser names are one script's
  const isShared = !isHosting && (isManyBrowsers || v.network?.kind === TrafficNetworkKindEnum.Relay);
  const [isOpen, setIsOpen] = useState(false);
  // the browser's place in the list, or everyone
  const [target, setTarget] = useState(isShared ? '0' : EVERYONE);
  const [length, setLength] = useState(BLOCK_LENGTHS[0].value);
  const [note, setNote] = useState('');
  const [isArmed, setIsArmed] = useState(false);

  const networkHint = v.network && NETWORK_HINTS[v.network.kind];
  const needsConfirm = isShared && target === EVERYONE;
  const figures = [
    [v.listing, 'products in lists'],
    [v.product, 'product page calls'],
    [v.priceCheck, 'price checks'],
    [v.barcode, 'barcode searches'],
  ] as const;

  const handleBlock = () => {
    if (needsConfirm && !isArmed) {
      setIsArmed(true);
      return;
    }
    block.mutate(
      {
        visitor: v.visitor,
        userAgent: target === EVERYONE ? null : (v.browsers[Number(target)]?.userAgent ?? null),
        days: length === 'forever' ? null : Number(length),
        note: note.trim() || null,
      },
      { onSuccess: () => setIsOpen(false), onSettled: () => setIsArmed(false) },
    );
  };

  return (
    <div className={`rounded-lg border bg-surface p-4 text-sm ${v.daysOverLimit ? 'border-danger' : 'border-line'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium break-all text-foreground">{v.visitor}</span>
        <span className="flex flex-wrap gap-1.5 text-xs">
          {v.isBlocked ? <span className="rounded-chip bg-danger-soft px-2 py-0.5 font-medium text-danger">blocked</span> : null}
          {v.daysOverLimit ? (
            <span className="rounded-chip bg-danger-soft px-2 py-0.5 font-medium text-danger">
              over a limit{v.days > 1 ? ` on ${v.daysOverLimit} of ${v.days} days` : ''}
            </span>
          ) : null}
          {isHosting ? <span className="rounded-chip bg-amber-soft px-2 py-0.5 font-medium text-foreground">hosting company</span> : null}
          {isManyBrowsers ? <span className="rounded-chip bg-amber-soft px-2 py-0.5 font-medium text-foreground">many browsers</span> : null}
        </span>
      </div>
      {v.network ? (
        <p className="mt-1 text-xs text-ink-2">
          {v.network.name ?? (
            <a href={`https://bgp.tools/as/${v.network.asn}`} target="_blank" rel="noreferrer" className="text-teal underline">
              Network AS{v.network.asn}
            </a>
          )}
        </p>
      ) : null}
      <p className="mt-1 text-xs text-slate">
        {v.requests.toLocaleString()} requests{v.refused ? `, ${v.refused.toLocaleString()} refused` : ''} · last seen{' '}
        {new Date(v.lastSeen).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
      </p>
      <p className="mt-1 text-ink-2">
        {figures
          .filter(([n]) => n > 0)
          .map(([n, label]) => `${n.toLocaleString()} ${label}`)
          .join(' · ') || 'no product data'}
      </p>
      <ul className="mt-2 flex flex-col gap-0.5 text-xs text-slate">
        {v.browsers.slice(0, BROWSERS_SHOWN).map((b) => (
          <li key={b.userAgent} className="flex items-baseline gap-2">
            <span className={`shrink-0 font-medium ${b.client === TrafficClientEnum.Script ? 'text-danger' : 'text-ink-2'}`}>{CLIENT_LABELS[b.client]}</span>
            <span className="min-w-0 flex-1 truncate" title={b.userAgent}>
              {nameOf(b.userAgent)}
            </span>
            <span className="tabular-nums">{b.requests.toLocaleString()}</span>
          </li>
        ))}
        {v.browsers.length > BROWSERS_SHOWN ? <li>and {v.browsers.length - BROWSERS_SHOWN} more</li> : null}
      </ul>

      {isOpen ? (
        <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
          {networkHint ? <p className="text-xs text-ink-2">{networkHint}</p> : null}
          {isShared && isManyBrowsers ? (
            <p className="text-xs text-ink-2">Many browsers: probably many people, but it can be one scraper changing its browser name.</p>
          ) : null}
          {v.browsers[Number(target)]?.client === TrafficClientEnum.App ? (
            <p className="text-xs text-ink-2">Every phone with this app version on this address would be blocked.</p>
          ) : null}
          <BaseSelect
            aria-label="Who to block"
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              setIsArmed(false);
            }}
            options={[
              { value: EVERYONE, label: 'Everyone on this address' },
              ...v.browsers.map((b, i) => ({ value: String(i), label: `Only: ${nameOf(b.userAgent)}` })),
            ]}
          />
          <BaseSelect aria-label="How long" value={length} onChange={(e) => setLength(e.target.value)} options={BLOCK_LENGTHS} />
          <BaseInput aria-label="Note" value={note} maxLength={300} placeholder="Note (optional)" onChange={(e) => setNote(e.target.value)} />
          {block.error ? <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(block.error, 'Could not block. Try again.')}</FormBanner> : null}
          <div className="flex gap-2">
            <ActionButton size="sm" variant="reject" loading={block.isPending} disabled={block.isPending} onClick={handleBlock}>
              {isArmed ? 'Click again: block everyone here' : 'Block'}
            </ActionButton>
            <ActionButton size="sm" variant="neutral" onClick={() => setIsOpen(false)}>
              Cancel
            </ActionButton>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <ActionButton size="sm" variant="reject" onClick={() => setIsOpen(true)}>
            Block…
          </ActionButton>
        </div>
      )}
    </div>
  );
};
