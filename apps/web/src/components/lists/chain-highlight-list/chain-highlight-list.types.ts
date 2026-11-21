import type { ILandingHighlight } from '@smetka/shared-types';

export interface IChainHighlightListProps {
  highlights: ILandingHighlight[];
  /** the chain the highlights are about: "View all" goes to /chains/<slug>/<department> */
  chainSlug: string;
}

export interface IHighlightText {
  /** e.g. "Cheapest · Fruit & Vegetables" */
  label: string;
  /** the big figure, e.g. "8% below market" */
  value: string;
  /** what the figure rests on, e.g. "63 identical products vs 5 chains" */
  detail?: string;
}
