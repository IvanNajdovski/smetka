import { Alert, Linking } from 'react-native';
import { useTranslations } from 'use-intl';

import { SettingsGroup } from '@/components/layouts/settings-group/settings-group.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { legalUrl, LegalPageEnum } from '@/utils/helpers/site-url.helpers';

// Profile > About: the site's privacy policy and terms, in the app's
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
    <SettingsGroup
      title={t('about')}
      rows={links.map(({ page, label }) => ({ label, onPress: () => open(page) }))}
    />
  );
};
