import type { ISubmitButtonProps } from './submit-button.types';

export const SubmitButton = ({ label, loadingLabel, loading, disabled }: ISubmitButtonProps) => {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      className="w-full rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-hover disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? (loadingLabel ?? 'Working…') : label}
    </button>
  );
};
