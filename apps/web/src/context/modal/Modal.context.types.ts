import type { ReactNode } from 'react';

import type { IReportProblemModalConfig } from '@/components/modals/report-problem-modal/report-problem-modal.types';
import type { TShopPlanModalConfig } from '@/components/modals/shop-plan-modal/shop-plan-modal.types';
import type { TReceiptScanModalConfig } from '@/components/modals/receipt-scan-modal/receipt-scan-modal.types';
import type { IRequestChainModalConfig } from '@/components/modals/request-chain-modal/request-chain-modal.types';

/** Every modal the site can open; ModalRenderer switches on these. */
export enum ModalTypeEnum {
  ReportProblem = 'report_problem',
  RequestChain = 'request_chain',
  ReceiptScan = 'receipt_scan',
  ShopPlan = 'shop_plan',
}

/** Each type's config, defined beside its modal component. */
export interface IModalConfigByType {
  [ModalTypeEnum.ReportProblem]: IReportProblemModalConfig;
  [ModalTypeEnum.RequestChain]: IRequestChainModalConfig;
  [ModalTypeEnum.ReceiptScan]: TReceiptScanModalConfig;
  [ModalTypeEnum.ShopPlan]: TShopPlanModalConfig;
}

export type TOpenModal = {
  [K in ModalTypeEnum]: { type: K; config: IModalConfigByType[K] };
}[ModalTypeEnum];

export interface IModalContextValue {
  /** the open modal, or null */
  current: TOpenModal | null;
  openModal: <TType extends ModalTypeEnum>(type: TType, config: IModalConfigByType[TType]) => void;
  closeModal: () => void;
}

export interface IModalProviderProps {
  children: ReactNode;
}
