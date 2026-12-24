import { TrafficNetworkKindEnum } from '@smetka/shared-types';
import type { ITrafficNetwork } from '@smetka/shared-types';

import { NETWORK_LINES } from './networks.data.js';

/** set by a Cloudflare Transform Rule (deploy/README.md), replacing any the
 *  visitor sent; without that rule it can be made up, so it's only shown */
const ASN_HEADER = 'x-visitor-asn';
const MAX_ASN = 2 ** 31 - 1; // the column is an integer; higher numbers are private or unused

const KINDS: Record<string, TrafficNetworkKindEnum> = {
  isp: TrafficNetworkKindEnum.Provider,
  hosting: TrafficNetworkKindEnum.Hosting,
  relay: TrafficNetworkKindEnum.Relay,
  other: TrafficNetworkKindEnum.Other,
};

const NETWORKS = new Map<number, ITrafficNetwork>(
  NETWORK_LINES.trim()
    .split('\n')
    .map((line) => {
      const [asn, kind, ...name] = line.split(' ');
      return [Number(asn), { asn: Number(asn), kind: KINDS[kind], name: name.join(' ') }];
    }),
);

export const HOSTING_ASNS = [...NETWORKS.values()].filter((n) => n.kind === TrafficNetworkKindEnum.Hosting).map((n) => n.asn);

export const asnOf = (headers: Record<string, string | string[] | undefined>): number | undefined => {
  const value = headers[ASN_HEADER];
  const asn = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : 0;
  return asn > 0 && asn <= MAX_ASN ? asn : undefined;
};

/** a network by its number; one not in the list has no name */
export const networkOf = (asn: number): ITrafficNetwork => NETWORKS.get(asn) ?? { asn, kind: TrafficNetworkKindEnum.Other };
