import type { IGoldAuditFinding, IGoldProductWithMembers } from '@smetka/shared-types';

import { AUDIT_KIND_LABELS } from './audit-finding-card.constants';

export const auditKindLabel = (kind: string): string => AUDIT_KIND_LABELS[kind] ?? kind;

type TEvidence = Record<string, unknown>;
interface IConflict {
  what?: string;
  chain?: string;
  lacks?: string[];
  raws?: string[];
  plain?: string[];
  marked?: string[];
  price_ratio?: number;
  a?: { raw: string; chain: string };
  b?: { raw: string; chain: string };
}

interface ISplitBrand {
  id?: string;
  name?: string;
  naming_a?: number;
  naming_b?: number;
  examples?: string[];
}
interface IGoldPair {
  a?: string;
  b?: string;
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

const lineSplitLines = (e: TEvidence): string[] => {
  const a = (e.a as ISplitBrand) ?? {};
  const b = (e.b as ISplitBrand) ?? {};
  const pairs = (e.gold_pairs as IGoldPair[]) ?? [];
  const dups = Number(e.duplicates ?? pairs.length);
  return [
    `${a.naming_b ?? 0} listings under ${a.name} name ${b.name}; ${b.naming_a ?? 0} under ${b.name} name ${a.name}`,
    `under ${a.name}: ${list(a.examples).slice(0, 3).join(' | ')}`,
    `under ${b.name}: ${list(b.examples).slice(0, 3).join(' | ')}`,
    dups
      ? `${dups} likely duplicate product pair${dups > 1 ? 's' : ''}; the first is below. Move the line's listings to one brand (brand-fix-pass) so new ones stop splitting`
      : 'no duplicate products between them: only the brand page a product shows on differs',
    ...pairs.slice(1).map((p) => `also: ${p.a} ↔ ${p.b}`),
  ];
};
const ratio = (v: unknown): string => (typeof v === 'number' ? `${v.toFixed(1)}×` : '');

const conflictLine = (c: IConflict): string => {
  const what = c.what ?? '';
  if (what === 'odd_listing') return `${c.chain}: lacks “${(c.lacks ?? []).join('”, “')}” the others share`;
  if (what.startsWith('marker:'))
    return `${what.slice(7)} only at ${(c.marked ?? []).join(', ')}; not at ${(c.plain ?? []).join(', ') || '—'}`;
  if (what.startsWith('variant:') && c.a && c.b) return `${what.slice(8)}: ${c.a.chain} “${c.a.raw}” vs ${c.b.chain} “${c.b.raw}”`;
  return [what, c.chain, (c.raws ?? []).join(' | ')].filter(Boolean).join(': ');
};

/** what the audit saw, one line each, in words */
export const evidenceLines = (f: Pick<IGoldAuditFinding, 'kind' | 'evidence'>): string[] => {
  const e: TEvidence = f.evidence ?? {};
  switch (f.kind) {
    case 'price_outlier':
      return [`${list(e.odd).join(', ')} priced ${ratio(e.ratio)} off the others`];
    case 'unit_price': {
      const perUnit = Object.entries((e.per_unit as Record<string, number>) ?? {}).map(([c, n]) => `${c} ×${n}`);
      return [`${list(e.odd).join(', ')} priced ${ratio(e.ratio)} off`, `fits a pack price: ${perUnit.join(', ')}`];
    }
    case 'word_conflict':
      return ((e.conflicts as IConflict[]) ?? []).map(conflictLine);
    case 'brand_mismatch':
    case 'size_conflict':
    case 'code_conflict':
      return list(e.listings);
    case 'category_split':
      return Object.entries((e.groups as Record<string, string[]>) ?? {}).map(([cat, raws]) => `${cat}: ${raws.join(' | ')}`);
    case 'same_name':
      return [`both named “${String(e.name ?? '')}” (${list(e.sizes).join(' / ')})`, `shared chains: ${list(e.shared_chains).join(', ') || 'none'}`];
    case 'near_duplicate': {
      const prices = list(e.prices).map(Number).filter((n) => n > 0);
      return [
        `${list(e.names).map((n) => `“${n}”`).join(' and ')}: names ${Math.round(Number(e.token_set ?? 0))}% alike (word order ${Math.round(Number(e.token_sort ?? 0))}%)`,
        ...(prices.length === 2 ? [`prices ${prices.map((n) => `${n} ден`).join(' and ')}`] : []),
      ];
    }
    case 'line_split':
      return lineSplitLines(e);
    default:
      return [JSON.stringify(e)];
  }
};

/** chains the evidence points at; their listings are marked on the card */
export const flaggedChains = (f: IGoldAuditFinding): Set<string> => {
  const e: TEvidence = f.evidence ?? {};
  const chains = list(e.odd);
  for (const c of (e.conflicts as IConflict[]) ?? []) {
    if (c.chain) chains.push(c.chain);
    if (c.marked && c.plain) chains.push(...(c.marked.length <= c.plain.length ? c.marked : c.plain));
    if (c.a && c.b) chains.push(c.a.chain, c.b.chain);
  }
  return new Set(chains);
};

/** a price's distance from the median of the product's other listings, as
 *  "+130%"; nothing under 5% or with no other price */
export const priceGap = (members: IGoldProductWithMembers['members'], id: string): string | undefined => {
  const own = Number(members.find((m) => m.id === id)?.price);
  const others = members
    .filter((m) => m.id !== id && Number(m.price) > 0)
    .map((m) => Number(m.price))
    .sort((a, b) => a - b);
  if (!(own > 0) || !others.length) return undefined;
  const mid = others.length / 2;
  const median = others.length % 2 ? others[Math.floor(mid)] : (others[mid - 1] + others[mid]) / 2;
  const gap = Math.round((own / median - 1) * 100);
  return Math.abs(gap) < 5 ? undefined : `${gap > 0 ? '+' : '−'}${Math.abs(gap)}%`;
};
