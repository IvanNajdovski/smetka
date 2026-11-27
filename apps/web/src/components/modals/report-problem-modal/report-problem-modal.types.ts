import type { ILandingChainRef } from '@smetka/shared-types';

/** openModal(ModalTypeEnum.ReportProblem, config) */
export interface IReportProblemModalConfig {
  target: 'product' | 'brand';
  /** the gold product's or brand's id */
  id: string;
  /** shown under the title */
  name: string;
  /** a product's chains, for a price or chain problem */
  chains?: ILandingChainRef[];
}

export interface IReportProblemModalProps {
  config: IReportProblemModalConfig;
  onClose: () => void;
}
