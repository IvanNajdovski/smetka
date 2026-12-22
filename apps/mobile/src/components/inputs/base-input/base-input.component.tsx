import { TextInput } from 'react-native';

import type { IBaseInputProps } from './base-input.types';

// Base* layer of the Base*/Form* split (.claude/rules/ui-components.md):
// a styled core TextInput, no label/error handling. Form* always renders
// a visible label; a placeholder is only an example or the current value.
export const BaseInput = ({ hasError = false, ...props }: IBaseInputProps) => {
  return (
    <TextInput
      {...props}
      className={`rounded-lg border bg-surface px-3.5 py-3 text-base text-foreground ${hasError ? 'border-danger' : 'border-ink-2'}`}
    />
  );
};
