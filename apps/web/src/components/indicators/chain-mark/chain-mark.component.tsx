import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { CHAIN_MARK_SIZE } from './chain-mark.constants';
import type { IChainMarkProps } from './chain-mark.types';

// a chain's logo on its plate (dark for a light-ink logo), or its initial
// when there is no logo
export const ChainMark = ({ logoUrl, logoOnDark, name, size = 'sm' }: IChainMarkProps) => {
  const s = CHAIN_MARK_SIZE[size];
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-line ${s.plate} ${logoUrl ? logoPlateClass(logoOnDark) : 'bg-background'}`}
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={resolveThumbUrl(logoUrl)} alt="" className={`${s.logo} object-contain`} />
      ) : (
        <span className={`font-semibold text-slate ${s.text}`}>{name?.trim().charAt(0).toUpperCase() ?? '?'}</span>
      )}
    </span>
  );
};
