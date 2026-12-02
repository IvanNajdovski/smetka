import type { ICatalogManufacturer } from '@smetka/shared-types';

export interface IManufacturerCardProps {
  manufacturer: ICatalogManufacturer;
  /** shown in the brand's distributor slot: always labelled "Distributor",
   *  even for a company that also makes goods */
  asDistributor?: boolean;
  className?: string;
}
