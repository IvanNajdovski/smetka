import type { ILandingSlide } from '@smetka/shared-types';

export interface IChainHeroSlideProps {
  /** the quick part: chain, logo, photo, flyers */
  slide: Pick<ILandingSlide, 'chain' | 'flyers'>;
  /** the slow part (highlights, the chain's brands); undefined while loading */
  details?: ILandingSlide;
  loadingDetails: boolean;
  /** the first slide loads its images eagerly */
  eager: boolean;
}
