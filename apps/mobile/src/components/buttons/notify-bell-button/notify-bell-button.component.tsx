import { Pressable } from 'react-native';
import { useTranslations } from 'use-intl';

import { useSetNotifyMutation } from '@/api/queries/watchlist/watchlist.queries';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { usePush } from '@/context/push/usePush.hook';

import type { INotifyBellButtonProps } from './notify-bell-button.types';

// The bell on a followed product (apps/web's My products): notifications
// on (teal) or off (slashed)
export const NotifyBellButton = ({ goldProductId, name, isQuiet }: INotifyBellButtonProps) => {
  const { askOnce } = usePush();
  const t = useTranslations('Follow');
  const notifyMutation = useSetNotifyMutation();

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={isQuiet ? t('notifyOff', { name }) : t('notifyOn', { name })}
      accessibilityState={{ checked: !isQuiet }}
      onPress={() => {
        notifyMutation.mutate({ goldProductId, notify: isQuiet });
        // the bell turned on: the first time, ask for notifications
        if (isQuiet) void askOnce();
      }}
      hitSlop={6}
      className={`h-10 w-10 items-center justify-center rounded-control border ${isQuiet ? 'border-line' : 'border-teal'}`}
    >
      <AppIcon name={isQuiet ? AppIconEnum.BellSlash : AppIconEnum.Bell} token={isQuiet ? 'slate' : 'teal'} size={20} />
    </Pressable>
  );
};
