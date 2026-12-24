'use client';

import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { InformationCircleIcon } from '@heroicons/react/20/solid';

import type { IInfoNoteProps } from './info-note.types';

// a longer explanation behind an (i), open on a click
export const InfoNote = ({ label, text }: IInfoNoteProps) => (
  <Disclosure as="div" className="text-xs text-slate">
    <DisclosureButton className="inline-flex items-center gap-1 rounded-control py-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal">
      <InformationCircleIcon aria-hidden className="size-4" />
      {label}
    </DisclosureButton>
    <DisclosurePanel as="p" className="mt-0.5">
      {text}
    </DisclosurePanel>
  </Disclosure>
);
