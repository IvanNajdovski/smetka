import type { SelectProps } from '@headlessui/react';

export interface IBaseSelectOption {
  value: string;
  label: string;
}

export type TBaseSelectProps = Omit<SelectProps<'select'>, 'children'> & {
  options: IBaseSelectOption[];
};
