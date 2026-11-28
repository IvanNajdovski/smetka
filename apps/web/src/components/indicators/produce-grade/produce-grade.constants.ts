import { ProduceGradeEnum } from '@smetka/shared-types';

/** each grade's message key in the Quality namespace */
export const GRADE_KEYS = {
  [ProduceGradeEnum.Extra]: 'extra',
  [ProduceGradeEnum.First]: 'first',
  [ProduceGradeEnum.Second]: 'second',
  [ProduceGradeEnum.Third]: 'third',
} as const;
