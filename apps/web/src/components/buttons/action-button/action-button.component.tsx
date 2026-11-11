import { ACTION_BUTTON_VARIANT_CLASSES } from './action-button.constants';
import type { IActionButtonProps } from './action-button.types';

// not a form submit (SubmitButton doesn't fit) — a plain click action, e.g.
// approve/reject or ok/wrong buttons in the admin pages.
export const ActionButton = ({ variant, onClick, loading, disabled, size = 'md', children }: IActionButtonProps) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-50 ${size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-4 py-2 text-sm'} ${ACTION_BUTTON_VARIANT_CLASSES[variant]}`}
    >
      {loading ? 'Working…' : children}
    </button>
  );
};
