import type { IFormBannerProps } from './form-banner.types';

export const FormBanner = ({ tone, children }: IFormBannerProps) => {
  const toneClasses =
    tone === 'success'
      ? 'border-teal/20 bg-teal-soft text-teal'
      : 'border-danger/20 bg-danger-soft text-danger';

  return (
    <div className={`rounded-lg border px-3.5 py-2.5 text-sm ${toneClasses}`} role="status">
      {children}
    </div>
  );
};
