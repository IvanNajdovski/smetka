import type { ReactNode } from 'react';

export type TFormBannerTone = 'success' | 'error';

export interface IFormBannerProps {
  tone: TFormBannerTone;
  children: ReactNode;
}
