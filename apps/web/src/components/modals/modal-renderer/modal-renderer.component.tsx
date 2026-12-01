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
const ShopPlanModal = lazy(() =>
  import('@/components/modals/shop-plan-modal/shop-plan-modal.component').then((m) => ({ default: m.ShopPlanModal })),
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
      case ModalTypeEnum.ShopPlan:
        return <ShopPlanModal config={current.config} onClose={onClose} />;
    }
  })();

  return <Suspense fallback={null}>{modal}</Suspense>;
};
