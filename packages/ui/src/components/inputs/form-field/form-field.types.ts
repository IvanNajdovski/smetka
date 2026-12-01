import type { ReactNode } from 'react';

export interface IFormFieldProps {
  label: string;
  name: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  /** a small line under the field while it has no error (e.g. a password rule) */
  hint?: string;
  /** a control inside the field's right edge (e.g. show password) */
  trailing?: ReactNode;
}
