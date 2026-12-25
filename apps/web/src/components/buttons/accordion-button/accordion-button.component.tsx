import { ChevronDownIcon } from '@heroicons/react/20/solid';

import type { IAccordionButtonProps } from './accordion-button.types';

// The heading of a part that folds away; the caller renders the part
export const AccordionButton = ({ label, icon, detail, isOpen, onToggle }: IAccordionButtonProps) => (
  <button
    type="button"
    aria-expanded={isOpen}
    onClick={onToggle}
    className="flex min-w-0 flex-1 items-center gap-1.5 rounded-control py-2 text-left text-sm font-semibold text-foreground hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
  >
    {icon}
    <span className="min-w-0 flex-1">{label}</span>
    {detail ? <span className="shrink-0 font-medium text-slate tabular-nums">{detail}</span> : null}
    <ChevronDownIcon aria-hidden className={`size-5 shrink-0 text-slate transition-transform ${isOpen ? 'rotate-180' : ''}`} />
  </button>
);
