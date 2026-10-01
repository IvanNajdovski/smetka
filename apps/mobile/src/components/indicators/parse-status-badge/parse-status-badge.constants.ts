import { ReceiptParseStatusEnum } from '@smetka/shared-types';

export const PARSE_STATUS_LABEL: Record<ReceiptParseStatusEnum, string> = {
  [ReceiptParseStatusEnum.Ok]: 'Checked',
  [ReceiptParseStatusEnum.TotalMismatch]: 'Total mismatch',
  [ReceiptParseStatusEnum.Manual]: 'Needs a retake',
};

export const PARSE_STATUS_CLASSES: Record<ReceiptParseStatusEnum, { container: string; text: string }> = {
  [ReceiptParseStatusEnum.Ok]: { container: 'border-teal', text: 'text-teal' },
  [ReceiptParseStatusEnum.TotalMismatch]: { container: 'border-amber', text: 'text-amber' },
  [ReceiptParseStatusEnum.Manual]: { container: 'border-danger', text: 'text-danger' },
};
