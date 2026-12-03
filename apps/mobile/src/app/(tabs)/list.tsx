import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

// filled in by step 3 of docs/tasks/mobile-app.md (shopping list, where to buy)
const ListScreen = () => {
  const t = useTranslations('List');

  return (
    <ScreenShell title={t('title')} edges={['top']}>
      <View className="px-5 py-4">
        <Text className="text-base text-slate">{t('comingText')}</Text>
      </View>
    </ScreenShell>
  );
};

export default ListScreen;
