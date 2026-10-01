import { Text, View } from 'react-native';

import { PARSE_STATUS_CLASSES, PARSE_STATUS_LABEL } from './parse-status-badge.constants';
import type { IParseStatusBadgeProps } from './parse-status-badge.types';

export const ParseStatusBadge = ({ status }: IParseStatusBadgeProps) => {
  return (
    <View className={`self-start rounded-full border px-2.5 py-0.5 ${PARSE_STATUS_CLASSES[status].container}`}>
      <Text className={`text-xs font-medium ${PARSE_STATUS_CLASSES[status].text}`}>{PARSE_STATUS_LABEL[status]}</Text>
    </View>
  );
};
