import type { IFormBannerProps } from './form-banner.types';

export const FormBanner = ({ tone, children }: IFormBannerProps) => {
  const toneClasses =
    tone === 'success'
      ? 'border-teal/30 bg-teal/10 text-teal'
      : 'border-danger/30 bg-danger/10 text-danger';

  return (
    <div className={`rounded-lg border px-3.5 py-2.5 text-sm ${toneClasses}`} role="status">
      {children}
    </div>
  );
};
