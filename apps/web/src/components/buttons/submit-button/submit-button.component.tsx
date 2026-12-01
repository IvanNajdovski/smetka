import type { ISubmitButtonProps } from './submit-button.types';

export const SubmitButton = ({ label, loadingLabel, loading, disabled }: ISubmitButtonProps) => {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      className="w-full rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? (loadingLabel ?? label) : label}
    </button>
  );
};
