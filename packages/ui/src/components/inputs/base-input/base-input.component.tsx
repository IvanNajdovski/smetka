'use client';

import { Input } from '@headlessui/react';

import type { TBaseInputProps } from './base-input.types';

export const BaseInput = ({ className, ...props }: TBaseInputProps) => (
  <Input
    {...props}
    className={`${className ?? ''} w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-base text-ink-2 outline-none sm:text-sm transition-colors placeholder:text-slate/50 focus:border-teal focus:ring-2 focus:ring-teal/20 data-invalid:border-danger data-disabled:cursor-not-allowed data-disabled:opacity-50`}
  />
);
