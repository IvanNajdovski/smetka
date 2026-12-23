import { CheckIcon, PlusIcon } from '@heroicons/react/20/solid';

import type { IAddButtonProps } from './add-button.types';

// + puts a product on the list (or trip), ✓ takes it off again. A press
// leaves the focus in the search field, ready to type the next product.
export const AddButton = ({ isOn, label, onToggle }: IAddButtonProps) => {
  const Icon = isOn ? CheckIcon : PlusIcon;
  return (
    <button
      type="button"
      aria-pressed={isOn}
      aria-label={label}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onToggle}
      className={`flex size-9 shrink-0 items-center justify-center rounded-control border transition-colors focus-visible:outline-2 focus-visible:outline-teal ${
        isOn ? 'border-teal bg-teal text-paper' : 'border-line bg-surface text-teal hover:bg-teal-soft'
      }`}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
};
