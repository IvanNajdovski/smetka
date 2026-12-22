import { Linking, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { usePush } from '@/context/push/usePush.hook';
import { PushTokenResultEnum } from '@/utils/services/push.services';

// Me > Settings > Notifications (signed in): on asks the phone the first
// time; a refusal in the phone's settings links there. At most one a day:
// followed products that got cheaper or went on promotion, and list
// products on promotion at the chains the user shops at.
export const NotificationSettings = () => {
  const { isOn, problem, isBusy, isNotSaved, retrySave, setOn } = usePush();
  const t = useTranslations('Me');

  return (
    <View className="gap-2">
      <Text className="text-sm text-slate">{t('notifications')}</Text>
      <SegmentedControl
        label={t('notifications')}
        options={[
          { value: 'on', label: t('notificationsOn') },
          { value: 'off', label: t('notificationsOff') },
        ]}
        value={isOn ? 'on' : 'off'}
        onChange={(value) => {
          if (!isBusy) void setOn(value === 'on');
        }}
      />
      <Text className="text-xs text-slate">{t('notificationsHint')}</Text>
      {isNotSaved ? (
        <Pressable accessibilityRole="button" onPress={retrySave} hitSlop={8}>
          <Text accessibilityRole="alert" className="text-sm text-danger">
            {t('notificationsNotSaved')}
          </Text>
        </Pressable>
      ) : null}
      {problem === PushTokenResultEnum.Blocked ? (
        <Pressable accessibilityRole="link" onPress={() => void Linking.openSettings()} hitSlop={8}>
          <Text className="text-sm text-amber">{t('notificationsBlocked')}</Text>
        </Pressable>
      ) : problem === PushTokenResultEnum.Unavailable ? (
        <Text className="text-sm text-amber">{t('notificationsUnavailable')}</Text>
      ) : problem === PushTokenResultEnum.Denied ? (
        <Text className="text-sm text-amber">{t('notificationsDenied')}</Text>
      ) : null}
    </View>
  );
};
