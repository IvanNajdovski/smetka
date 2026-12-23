import { Alert, Linking, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { legalUrl, LegalPageEnum } from '@/utils/helpers/site-url.helpers';

// More's last line: the site's privacy policy and terms, in the app's
// language. Google Play wants the policy reachable inside the app.
export const LegalLinks = () => {
  const { locale } = useLocale();
  const t = useTranslations('Me');
  const today = useTranslations('Today');
  const links = [
    { page: LegalPageEnum.Privacy, label: t('privacy') },
    { page: LegalPageEnum.Terms, label: t('terms') },
  ];

  const open = (page: LegalPageEnum) =>
    void Linking.openURL(legalUrl(page, locale)).catch(() => Alert.alert(today('shareFailed')));

  return (
    <View className="flex-row flex-wrap justify-center gap-x-6">
      {links.map(({ page, label }) => (
        <Pressable key={page} accessibilityRole="link" hitSlop={8} onPress={() => open(page)} className="py-2">
          <Text className="text-sm text-slate">{label}</Text>
        </Pressable>
      ))}
    </View>
  );
};
