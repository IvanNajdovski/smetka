import { Link } from '@/i18n/navigation';

import { LINK_BUTTON_VARIANT_CLASSES } from './link-button.constants';
import type { ILinkButtonProps } from './link-button.types';

export const LinkButton = ({
  href,
  variant = 'primary',
  children,
  className,
}: ILinkButtonProps) => {
  const base =
    variant === 'ghost'
      ? 'inline-flex items-center text-sm font-medium transition-colors'
      : 'inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-medium transition-colors';

  return (
    <Link
      href={href}
      className={`${base} ${LINK_BUTTON_VARIANT_CLASSES[variant]} ${className ?? ''}`}
    >
      {children}
    </Link>
  );
};
