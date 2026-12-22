import { Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useConnection } from '@/context/connection/useConnection.hook';
import { formatClock, formatDate } from '@/utils/helpers/format.helpers';

interface IProps {
  /** when the prices on this screen were loaded (ms), where one answer has them all */
  pricesAt?: number;
}
// No connection: what's shown is what the phone kept. A screen that knows
// says when its own prices are from; the others when the app was last online.
export const OfflineNotice = ({ pricesAt }: IProps) => {
  const { isOffline, lastOnlineAt } = useConnection();
  const t = useTranslations('Offline');
  if (!isOffline) return null;
  const ms = pricesAt ?? lastOnlineAt;
  const at = ms ? new Date(ms).toISOString() : undefined;
  const isToday = at && formatDate(at) === formatDate(new Date().toISOString());
  const time = at && { date: formatDate(at), time: formatClock(at) };

  return (
    <Text accessibilityRole="alert" className="bg-amber-soft px-5 py-2 text-sm text-foreground">
      {!time
        ? t('none')
        : pricesAt
          ? t(isToday ? 'pricesToday' : 'pricesSince', time)
          : t(isToday ? 'today' : 'since', time)}
    </Text>
  );
};
