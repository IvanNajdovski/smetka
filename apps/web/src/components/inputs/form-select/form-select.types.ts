import type { IBaseSelectOption } from '@/components/inputs/base-select/base-select.types';

export interface IFormSelectProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: IBaseSelectOption[];
  disabled?: boolean;
}
