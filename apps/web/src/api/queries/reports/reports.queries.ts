import { useMutation } from '@tanstack/react-query';
import type { TCreateBrandReportInput, TCreateChainRequestInput, TCreateProductReportInput } from '@smetka/validation';

import * as reportsService from '@/api/services/reports/reports.service';

export type TReportInput =
  | ({ target: 'product' } & TCreateProductReportInput)
  | ({ target: 'brand' } & TCreateBrandReportInput);

// "Report a problem" on a product or brand page; no account needed
export const useReportProblemMutation = () =>
  useMutation({
    mutationFn: ({ target, ...input }: TReportInput) =>
      target === 'product'
        ? reportsService.reportProduct(input as TCreateProductReportInput)
        : reportsService.reportBrand(input as TCreateBrandReportInput),
  });

// "Not on Сметка? Request it": a chain or store we don't cover; no account needed
export const useRequestChainMutation = () =>
  useMutation({ mutationFn: (input: TCreateChainRequestInput) => reportsService.requestChain(input) });
