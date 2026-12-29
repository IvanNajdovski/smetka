import { APP_LOGO_PAPER_PATH, APP_LOGO_ROWS } from '@smetka/ui';

import type { IPhoneMockupProps } from './phone-mockup.types';

// the app drawn as a phone (no words but the name, so every locale
// fits): our logo and name over a list of products, each with its photo, name and price, the
// cheapest one marked. Decorative; light ink for the dark brand band.
// Next phase (receipt scanning): the screen can show a photographed receipt.
export const PhoneMockup = ({ className = 'w-48' }: IPhoneMockupProps) => (
  <svg viewBox="0 0 200 400" fill="none" aria-hidden className={className}>
    <rect x="4" y="4" width="192" height="392" rx="32" className="fill-paper/10 stroke-paper/30" strokeWidth="3" />
    <rect x="16" y="16" width="168" height="368" rx="22" className="fill-ink" />
    <rect x="76" y="26" width="48" height="10" rx="5" className="fill-paper/20" />

    {/* header (logo and name) and search */}
    <g transform="translate(29 44) scale(0.44)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={APP_LOGO_PAPER_PATH} className="stroke-paper" />
      {APP_LOGO_ROWS.map((d) => (
        <path key={d} d={d} className="stroke-paper" />
      ))}
      <path d="M15 45H33" className="stroke-teal" />
    </g>
    <text x="53" y="64" fontSize="16" className="fill-paper font-brand">
      Сметка
    </text>
    <rect x="32" y="78" width="136" height="20" rx="10" className="fill-paper/10" />

    {/* product rows: photo, name, price; the second row is the cheapest */}
    {[112, 162, 212, 262, 312].map((y, i) => (
      <g key={y}>
        <rect x="32" y={y} width="136" height="40" rx="10" className={i === 1 ? 'fill-teal/20' : 'fill-paper/5'} />
        <rect x="40" y={y + 8} width="24" height="24" rx="6" className="fill-paper/25" />
        <rect x="72" y={y + 11} width={[52, 44, 58, 40, 50][i]} height="6" rx="3" className="fill-paper/60" />
        <rect x="72" y={y + 23} width="30" height="5" rx="2.5" className="fill-paper/25" />
        <rect x="132" y={y + 15} width="28" height="10" rx="5" className={i === 1 ? 'fill-teal' : 'fill-paper/40'} />
      </g>
    ))}
  </svg>
);
