'use client';

import { ProduceGradeEnum } from '@smetka/shared-types';
import { useTranslations } from 'next-intl';

import { GRADE_KEYS } from './produce-grade.constants';
import type { IProduceGradeProps } from './produce-grade.types';

// produce quality as the chain labels it: a small chip, teal for екстра,
// neutral for 1st class, amber for 2nd and 3rd (never counted as cheapest)
export const ProduceGrade = ({ grade, className = '' }: IProduceGradeProps) => {
  const t = useTranslations('Quality');
  const tone =
    grade === ProduceGradeEnum.Extra
      ? 'border-teal/50 text-teal'
      : grade === ProduceGradeEnum.First
        ? 'border-line text-ink-2'
        : 'border-amber/60 text-amber';
  return (
    <span
      title={t(grade >= ProduceGradeEnum.Second ? 'lowTitle' : 'title')}
      className={`shrink-0 rounded-chip border px-1 text-[11px] font-medium whitespace-nowrap ${tone} ${className}`}
    >
      {t(GRADE_KEYS[grade])}
    </span>
  );
};
