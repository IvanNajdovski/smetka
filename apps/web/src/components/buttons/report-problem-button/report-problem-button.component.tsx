'use client';

import { FlagIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';

import type { TReportProblemButtonProps } from './report-problem-button.types';

// a quiet "Report a problem" link that opens the report modal
export const ReportProblemButton = ({ className = '-my-1.5 py-1.5', ...config }: TReportProblemButtonProps) => {
  const t = useTranslations('ReportProblem');
  const { openModal } = useModal();

  return (
    <button
      type="button"
      onClick={() => openModal(ModalTypeEnum.ReportProblem, config)}
      className={`inline-flex items-center gap-1.5 rounded-control text-left text-sm text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${className}`}
    >
      <FlagIcon aria-hidden className="size-4" />
      {t('open')}
    </button>
  );
};
