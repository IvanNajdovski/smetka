import type { ReportStatusEnum } from '@smetka/shared-types';
import type { TListReportsQueryInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const listReports = (query: TListReportsQueryInput) => apiClient.listReports(query);

export const setReportStatus = (id: string, status: ReportStatusEnum) => apiClient.setReportStatus(id, status);
