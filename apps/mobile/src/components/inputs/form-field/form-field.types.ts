import type { IBaseInputProps } from '@/components/inputs/base-input/base-input.types';

export interface IFormFieldProps extends Omit<IBaseInputProps, 'hasError' | 'onChangeText' | 'value' | 'accessibilityLabel'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}
