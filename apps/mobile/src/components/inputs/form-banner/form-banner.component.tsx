import { Text, View } from 'react-native';

import { FORM_BANNER_CLASSES } from './form-banner.constants';
import type { IFormBannerProps } from './form-banner.types';

export const FormBanner = ({ tone, children }: IFormBannerProps) => {
  return (
    <View accessibilityRole="alert" className={`rounded-lg border px-3.5 py-2.5 ${FORM_BANNER_CLASSES[tone].container}`}>
      <Text className={`text-sm ${FORM_BANNER_CLASSES[tone].text}`}>{children}</Text>
    </View>
  );
};
