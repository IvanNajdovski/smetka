import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReportStatusEnum } from '@smetka/shared-types';
import type { TListReportsQueryInput } from '@smetka/validation';

import * as reportsService from '@/api/services/reports/reports.service';

const REPORTS_KEY = ['reports'];

// Reports: what visitors flagged on product and brand pages, paged in SQL
export const useReportsQuery = (query: TListReportsQueryInput) =>
  useQuery({
    queryKey: [...REPORTS_KEY, query],
    queryFn: () => reportsService.listReports(query),
    placeholderData: keepPreviousData,
  });

export const useSetReportStatusMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: ReportStatusEnum }) => reportsService.setReportStatus(id, status),
    onSettled: () => queryClient.invalidateQueries({ queryKey: REPORTS_KEY }),
  });
};
