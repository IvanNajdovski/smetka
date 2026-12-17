'use client';

import { lazy, Suspense, useContext } from 'react';

import { ModalContext } from '@/context/modal/Modal.context';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

const ReportProblemModal = lazy(() =>
  import('@/components/modals/report-problem-modal/report-problem-modal.component').then((m) => ({ default: m.ReportProblemModal })),
);
const RequestChainModal = lazy(() =>
  import('@/components/modals/request-chain-modal/request-chain-modal.component').then((m) => ({ default: m.RequestChainModal })),
);
const ReceiptScanModal = lazy(() =>
  import('@/components/modals/receipt-scan-modal/receipt-scan-modal.component').then((m) => ({ default: m.ReceiptScanModal })),
);

const ShareListModal = lazy(() =>
  import('@/components/modals/share-list-modal/share-list-modal.component').then((m) => ({ default: m.ShareListModal })),
);
const RenameListModal = lazy(() =>
  import('@/components/modals/rename-list-modal/rename-list-modal.component').then((m) => ({ default: m.RenameListModal })),
);
const ConfirmModal = lazy(() =>
  import('@/components/modals/confirm-modal/confirm-modal.component').then((m) => ({ default: m.ConfirmModal })),
);

const ImagePreviewModal = lazy(() =>
  import('@/components/modals/image-preview-modal/image-preview-modal.component').then((m) => ({ default: m.ImagePreviewModal })),
);
const ShopPinModal = lazy(() =>
  import('@/components/modals/shop-pin-modal/shop-pin-modal.component').then((m) => ({ default: m.ShopPinModal })),
);

const NotificationsPanelModal = lazy(() =>
  import('@/components/modals/notifications-panel-modal/notifications-panel-modal.component').then((m) => ({ default: m.NotificationsPanelModal })),
);
const ProductAlertsModal = lazy(() =>
  import('@/components/modals/product-alerts-modal/product-alerts-modal.component').then((m) => ({ default: m.ProductAlertsModal })),
);

// the only place the open modal is rendered; each modal's code loads when
// it is first opened
export const ModalRenderer = () => {
  const context = useContext(ModalContext);
  const current = context?.current;
  if (!context || !current) return null;

  const onClose = context.closeModal;
  const modal = (() => {
    switch (current.type) {
      case ModalTypeEnum.ReportProblem:
        return <ReportProblemModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.RequestChain:
        return <RequestChainModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.ReceiptScan:
        return <ReceiptScanModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.ShareList:
        return <ShareListModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.RenameList:
        return <RenameListModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.Confirm:
        return <ConfirmModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.ImagePreview:
        return <ImagePreviewModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.ShopPin:
        return <ShopPinModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.NotificationsPanel:
        return <NotificationsPanelModal config={current.config} onClose={onClose} />;
      case ModalTypeEnum.ProductAlerts:
        return <ProductAlertsModal config={current.config} onClose={onClose} />;
    }
  })();

  return <Suspense fallback={null}>{modal}</Suspense>;
};
