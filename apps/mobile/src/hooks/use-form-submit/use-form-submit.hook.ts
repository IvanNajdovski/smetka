import { useState, type Dispatch, type SetStateAction } from 'react';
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
  formError: string | undefined;
  setFormError: Dispatch<SetStateAction<string | undefined>>;
  submit: (rawInput: unknown) => Promise<void>;
}

// Port of apps/web's use-form-submit (see the root CLAUDE.md's apps/web
// section for why TFieldName is derived from TInput instead of being its
// own type parameter). Only difference: formError is a plain string, since
// React Native can't render a web ReactNode banner body.
export const useFormSubmit = <TInput extends Record<string, unknown>, TOutput>({
  schema,
  mutateAsync,
  genericErrorMessage,
  onSuccess,
  onError,
}: IUseFormSubmitOptions<TInput, TOutput>): IUseFormSubmitResult<Extract<keyof TInput, string>> => {
  type TFieldName = Extract<keyof TInput, string>;

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<TFieldName, string>>>({});
  const [formError, setFormError] = useState<string>();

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
        // the API's messages are English; the form's own translated text instead
        setFormError(genericErrorMessage);
      }
    }
  };

  return { fieldErrors, setFieldErrors, formError, setFormError, submit };
};
