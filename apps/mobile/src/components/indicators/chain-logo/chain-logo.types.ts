export interface IChainLogoChain {
  name: string;
  logoUrl?: string;
  /** light ink on transparency: the dark logo plate */
  logoOnDark?: boolean;
}

export interface IChainLogoProps {
  chain: IChainLogoChain;
  /** the plate's height in points; the width is twice that */
  size?: number;
}
