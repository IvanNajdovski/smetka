import { BaseInput } from '@/components/inputs/base-input/base-input.component';
import type { IFormFieldProps } from './form-field.types';

export const FormField = ({
  label,
  name,
  type = 'text',
  value,
  onChange,
  error,
  placeholder,
  autoComplete,
  required,
}: IFormFieldProps) => {
  return (
    <label htmlFor={name} className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-ink-2">{label}</span>
      <BaseInput
        id={name}
        name={name}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        invalid={Boolean(error)}
      />
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </label>
  );
};
