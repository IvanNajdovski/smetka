'use client';

import { Input } from '@headlessui/react';

import type { TBaseInputProps } from './base-input.types';

export const BaseInput = (props: TBaseInputProps) => (
  <Input
    {...props}
    className="w-full rounded-lg border border-ink-2/15 bg-surface px-3.5 py-2.5 text-sm text-ink-2 outline-none transition-colors placeholder:text-slate/50 focus:border-teal focus:ring-2 focus:ring-teal/20 data-invalid:border-danger data-disabled:cursor-not-allowed data-disabled:opacity-50"
  />
);
