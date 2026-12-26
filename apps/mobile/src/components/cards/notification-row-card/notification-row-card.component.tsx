import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { formatLongDay } from '@/utils/helpers/format.helpers';

import type { INotificationRowCardProps } from './notification-row-card.types';

// One inbox entry: its kind and day, the title and the text; unread ones have a
// dot and a bold title. A tap opens what it's about
export const NotificationRowCard = ({ notification, onPress }: INotificationRowCardProps) => {
  const t = useTranslations('Notifications');
  const { locale } = useLocale();
  const { kind, day, title, body, read } = notification;
  const about = `${t(kind)} · ${formatLongDay(day, locale)}`;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={[read ? undefined : t('unread'), title, body, about].filter(Boolean).join(', ')}
      onPress={onPress}
      className="flex-row gap-3 border-b border-line px-5 py-4 active:bg-surface"
    >
      <View className={`mt-1.5 h-2.5 w-2.5 rounded-full ${read ? '' : 'bg-teal'}`} />
      <View className="flex-1 gap-1">
        <Text className="text-xs text-slate">{about}</Text>
        <Text className={`text-base text-foreground ${read ? '' : 'font-semibold'}`}>{title}</Text>
        <Text className="text-sm text-slate">{body}</Text>
      </View>
      <Text className="self-center text-base text-slate">›</Text>
    </Pressable>
  );
};
