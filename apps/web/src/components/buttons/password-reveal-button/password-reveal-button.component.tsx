'use client';

import { EyeIcon, EyeSlashIcon } from '@heroicons/react/20/solid';
import { useTranslations } from 'next-intl';

import type { IPasswordRevealButtonProps } from './password-reveal-button.types';

// the eye inside a password field: shows or hides what was typed
export const PasswordRevealButton = ({ shown, onToggle }: IPasswordRevealButtonProps) => {
  const t = useTranslations('Auth');
  const Icon = shown ? EyeSlashIcon : EyeIcon;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={t(shown ? 'hidePassword' : 'showPassword')}
      aria-pressed={shown}
      className="flex size-9 items-center justify-center rounded-control text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
};
