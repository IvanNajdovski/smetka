import type { ICatalogManufacturer } from '@smetka/shared-types';

export interface IManufacturerCardProps {
  manufacturer: ICatalogManufacturer;
  /** shown in the brand's distributor slot: labelled "Distributed in North
   *  Macedonia by", whatever else the company does */
  asDistributor?: boolean;
  /** the name links to the company page (off where that page may not exist:
   *  a brand with no product in comparison) */
  linked?: boolean;
  /** the brand the page is about: left out of the card's brand list */
  currentBrandId?: string;
  className?: string;
}
