import type { ReactNode } from 'react';

export type TFormBannerTone = 'error' | 'warning' | 'success';

export interface IFormBannerProps {
  tone: TFormBannerTone;
  children: ReactNode;
}
