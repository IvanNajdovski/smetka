import { BaseSelect } from '@/components/inputs/base-select/base-select.component';

import type { IFormSelectProps } from './form-select.types';

export const FormSelect = ({ label, name, value, onChange, options, disabled }: IFormSelectProps) => (
  <label htmlFor={name} className="flex flex-col gap-1.5">
    <span className="text-sm font-medium text-ink-2">{label}</span>
    <BaseSelect id={name} name={name} value={value} onChange={(e) => onChange(e.target.value)} options={options} disabled={disabled} />
  </label>
);
