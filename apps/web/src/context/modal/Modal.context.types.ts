import type { ReactNode } from 'react';

import type { IReportProblemModalConfig } from '@/components/modals/report-problem-modal/report-problem-modal.types';
import type { TReceiptScanModalConfig } from '@/components/modals/receipt-scan-modal/receipt-scan-modal.types';
import type { IImagePreviewModalConfig } from '@/components/modals/image-preview-modal/image-preview-modal.types';
import type { IConfirmModalConfig } from '@/components/modals/confirm-modal/confirm-modal.types';
import type { IRenameListModalConfig } from '@/components/modals/rename-list-modal/rename-list-modal.types';
import type { IShareListModalConfig } from '@/components/modals/share-list-modal/share-list-modal.types';
import type { IShopPinModalConfig } from '@/components/modals/shop-pin-modal/shop-pin-modal.types';
import type { IRequestChainModalConfig } from '@/components/modals/request-chain-modal/request-chain-modal.types';
import type { TNotificationsPanelModalConfig } from '@/components/modals/notifications-panel-modal/notifications-panel-modal.types';
import type { IProductAlertsModalConfig } from '@/components/modals/product-alerts-modal/product-alerts-modal.types';

/** Every modal the site can open; ModalRenderer switches on these. */
export enum ModalTypeEnum {
  ReportProblem = 'report_problem',
  RequestChain = 'request_chain',
  ReceiptScan = 'receipt_scan',
  RenameList = 'rename_list',
  ShareList = 'share_list',
  Confirm = 'confirm',
  ImagePreview = 'image_preview',
  ShopPin = 'shop_pin',
  NotificationsPanel = 'notifications_panel',
  ProductAlerts = 'product_alerts',
}

/** Each type's config, defined beside its modal component. */
export interface IModalConfigByType {
  [ModalTypeEnum.ReportProblem]: IReportProblemModalConfig;
  [ModalTypeEnum.RequestChain]: IRequestChainModalConfig;
  [ModalTypeEnum.ReceiptScan]: TReceiptScanModalConfig;
  [ModalTypeEnum.RenameList]: IRenameListModalConfig;
  [ModalTypeEnum.ShareList]: IShareListModalConfig;
  [ModalTypeEnum.Confirm]: IConfirmModalConfig;
  [ModalTypeEnum.ImagePreview]: IImagePreviewModalConfig;
  [ModalTypeEnum.ShopPin]: IShopPinModalConfig;
  [ModalTypeEnum.NotificationsPanel]: TNotificationsPanelModalConfig;
  [ModalTypeEnum.ProductAlerts]: IProductAlertsModalConfig;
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
