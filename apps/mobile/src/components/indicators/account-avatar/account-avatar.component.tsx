import { Text, View } from 'react-native';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useAuth } from '@/context/auth/useAuth.hook';

import type { IAccountAvatarProps } from './account-avatar.types';

// The account's circle (the header's button, Profile): signed in the
// e-mail's first letter, else a person
export const AccountAvatar = ({ size = 40 }: IAccountAvatarProps) => {
  const { isAuthenticated, isUserFailed, user } = useAuth();

  // the account didn't load: still signed in
  const hasSession = isAuthenticated || isUserFailed;
  const initial = user?.email.charAt(0).toUpperCase();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
      className={`items-center justify-center rounded-full border ${hasSession ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
    >
      {isAuthenticated && initial ? (
        <Text style={{ fontSize: size * 0.4 }} className="font-semibold text-teal">
          {initial}
        </Text>
      ) : (
        <AppIcon name={AppIconEnum.User} token={hasSession ? 'teal' : 'foreground'} size={size * 0.55} />
      )}
    </View>
  );
};
