import type { InputProps } from '@headlessui/react';

// `ComponentPropsWithoutRef<typeof Input>` doesn't resolve Headless UI's
// generic polymorphic `Input` down to the `<input>` tag's own props (e.g.
// `name` disappears) — `InputProps` (defaulted to the "input" tag) does.
export type TBaseInputProps = Omit<InputProps<'input'>, 'className'> & {
  /** extra classes before the base ones (e.g. room for a trailing control) */
  className?: string;
};
