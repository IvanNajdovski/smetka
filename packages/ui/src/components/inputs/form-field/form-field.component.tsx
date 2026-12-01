import { BaseInput } from '../base-input/base-input.component';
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
  hint,
  trailing,
}: IFormFieldProps) => {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-medium text-ink-2">
        {label}
      </label>
      <div className="relative">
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
        aria-describedby={error || hint ? `${name}-note` : undefined}
        className={trailing ? 'pr-11' : undefined}
      />
        {trailing ? <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div> : null}
      </div>
      {error ? (
        <span id={`${name}-note`} className="text-xs text-danger">
          {error}
        </span>
      ) : hint ? (
        <span id={`${name}-note`} className="text-xs text-slate">
          {hint}
        </span>
      ) : null}
    </div>
  );
};
