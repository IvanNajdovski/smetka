'use client';

import { useEffect, useState } from 'react';

import { LOGO_FLIP_MS } from './flip-logos.constants';
import type { IFlipLogosProps } from './flip-logos.types';

// A trip's stops in one logo's room: each logo turns in like a card
// (`logo-flip` in globals.css) every LOGO_FLIP_MS, with a dot per stop under
// it. Used wherever a split trip shows (the Where to buy mix tab, the List
// tab's card), so both move the same way. One logo shows still; under
// reduced motion the first stays.
export const FlipLogos = ({ logos, sizeClass }: IFlipLogosProps) => {
  const [shown, setShown] = useState(0);
  const count = logos.length;

  useEffect(() => {
    if (count < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setShown((i) => (i + 1) % count), LOGO_FLIP_MS);
    return () => clearInterval(timer);
  }, [count]);

  if (count === 0) return null;
  return (
    <span className={`relative flex shrink-0 ${sizeClass}`}>
      <span key={shown % count} className={count > 1 ? 'animate-[logo-flip_450ms_ease-out]' : undefined}>
        {logos[shown % count]}
      </span>
      {count > 1 ? (
        <span aria-hidden className="absolute -bottom-1.5 left-1/2 flex -translate-x-1/2 gap-0.5">
          {logos.map((_, i) => (
            <span key={i} className={`size-1 rounded-full ${i === shown % count ? 'bg-teal' : 'bg-line'}`} />
          ))}
        </span>
      ) : null}
    </span>
  );
};
