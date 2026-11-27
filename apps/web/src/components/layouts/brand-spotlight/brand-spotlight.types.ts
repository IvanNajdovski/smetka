export interface IBrandSpotlightProps {
  /** the chain page's section: only brands this chain sells, and their rows
   *  only its products; the all-brands band is left out */
  chain?: { slug: string; name: string };
}
