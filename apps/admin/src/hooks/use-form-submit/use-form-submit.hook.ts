import { useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { ZodError, ZodType } from 'zod';

import { ErrorHelpers } from '@/utils/helpers/error.helpers';

export interface IUseFormSubmitOptions<TInput, TOutput> {
  schema: ZodType<TInput>;
  mutateAsync: (input: TInput) => Promise<TOutput>;
  genericErrorMessage: string;
  onSuccess?: (output: TOutput, input: TInput) => void | Promise<void>;
  /** Return true if this already set its own message/fieldErrors for the error — skips the generic fallback. */
  onError?: (error: unknown) => boolean;
}

export interface IUseFormSubmitResult<TFieldName extends string> {
  fieldErrors: Partial<Record<TFieldName, string>>;
  setFieldErrors: Dispatch<SetStateAction<Partial<Record<TFieldName, string>>>>;
  formError: ReactNode | undefined;
  setFormError: Dispatch<SetStateAction<ReactNode | undefined>>;
  submit: (rawInput: unknown) => Promise<void>;
}

// the schema-parse -> mutate -> field/form-error shape shared by every form in
// the app. TFieldName is deliberately not its own type parameter — it's
// derived from TInput's own keys (inferred from `schema`/`mutateAsync`), so a
// call site never needs to pass explicit type arguments (TS doesn't infer a
// trailing type parameter from arguments once an earlier one is given
// explicitly, so keeping TFieldName separate would force every caller to
// spell out TInput/TOutput by hand just to name the field-error type).
export const useFormSubmit = <TInput extends Record<string, unknown>, TOutput>({
  schema,
  mutateAsync,
  genericErrorMessage,
  onSuccess,
  onError,
}: IUseFormSubmitOptions<TInput, TOutput>): IUseFormSubmitResult<Extract<keyof TInput, string>> => {
  type TFieldName = Extract<keyof TInput, string>;

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<TFieldName, string>>>({});
  const [formError, setFormError] = useState<ReactNode>();

  const submit = async (rawInput: unknown) => {
    setFormError(undefined);

    const result = schema.safeParse(rawInput);
    if (!result.success) {
      setFieldErrors(ErrorHelpers.getFieldErrors<TFieldName>(result.error as ZodError));
      return;
    }
    setFieldErrors({});

    try {
      const output = await mutateAsync(result.data);
      await onSuccess?.(output, result.data);
    } catch (error) {
      if (!onError?.(error)) {
        setFormError(ErrorHelpers.getApiErrorMessage(error, genericErrorMessage));
      }
    }
  };

  return { fieldErrors, setFieldErrors, formError, setFormError, submit };
};
