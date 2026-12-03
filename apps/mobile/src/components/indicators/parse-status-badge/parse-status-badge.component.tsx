import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { PARSE_STATUS_CLASSES } from './parse-status-badge.constants';
import type { IParseStatusBadgeProps } from './parse-status-badge.types';

export const ParseStatusBadge = ({ status }: IParseStatusBadgeProps) => {
  const t = useTranslations('Receipts');

  return (
    <View className={`self-start rounded-chip border px-2.5 py-0.5 ${PARSE_STATUS_CLASSES[status].container}`}>
      <Text className={`text-xs font-medium ${PARSE_STATUS_CLASSES[status].text}`}>{t(`status.${status}`)}</Text>
    </View>
  );
};
