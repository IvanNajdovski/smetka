import { TrafficClientEnum, TrafficNetworkKindEnum } from '@smetka/shared-types';

export const BLOCK_LENGTHS = [
  { value: '1', label: 'for 1 day' },
  { value: '7', label: 'for 7 days' },
  { value: '30', label: 'for 30 days' },
  { value: 'forever', label: 'until I unblock' },
];

/** the select's value for a block on the whole address */
export const EVERYONE = 'everyone';

/** browsers listed on the card */
export const BROWSERS_SHOWN = 5;

export const CLIENT_LABELS: Record<TrafficClientEnum, string> = {
  [TrafficClientEnum.App]: 'Smetka app',
  [TrafficClientEnum.Android]: 'Android',
  [TrafficClientEnum.Iphone]: 'iPhone',
  [TrafficClientEnum.Computer]: 'Computer',
  [TrafficClientEnum.Crawler]: 'Crawler',
  [TrafficClientEnum.Script]: 'Script',
  [TrafficClientEnum.Unknown]: 'Unknown',
};

/** what the network says about a block, shown before it */
export const NETWORK_HINTS: Partial<Record<TrafficNetworkKindEnum, string>> = {
  [TrafficNetworkKindEnum.Hosting]: "A hosting company's address: usually a script, sometimes a person on a VPN.",
  [TrafficNetworkKindEnum.Provider]: 'An internet provider: one address can be many customers, above all on phones.',
  [TrafficNetworkKindEnum.Relay]: 'A privacy relay (iPhones use one): many real people can share this address.',
};
