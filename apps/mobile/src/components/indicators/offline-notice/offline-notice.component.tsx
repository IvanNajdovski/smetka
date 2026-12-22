import { Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useConnection } from '@/context/connection/useConnection.hook';
import { formatClock, formatDate } from '@/utils/helpers/format.helpers';

// No connection: what's shown is what the phone kept, and from when
export const OfflineNotice = () => {
  const { isOffline, lastOnlineAt } = useConnection();
  const t = useTranslations('Offline');
  if (!isOffline) return null;
  const at = lastOnlineAt ? new Date(lastOnlineAt).toISOString() : undefined;
  const isToday = at && formatDate(at) === formatDate(new Date().toISOString());

  return (
    <Text accessibilityRole="alert" className="bg-amber-soft px-5 py-2 text-sm text-foreground">
      {!at
        ? t('none')
        : isToday
          ? t('today', { time: formatClock(at) })
          : t('since', { date: formatDate(at), time: formatClock(at) })}
    </Text>
  );
};
