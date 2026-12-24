import { ScrollView } from 'react-native';

import { OptionList } from '@/components/inputs/option-list/option-list.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { APP_LOCALES } from '@/context/locale/Locale.context.constants';
import { useLocale } from '@/context/locale/useLocale.hook';
import { LANGUAGE_NAMES } from '@/utils/constants/settings.constants';

const LanguageScreen = () => {
  const { locale, setLocale } = useLocale();

  return (
    <ScreenShell edges={['bottom']}>
      <ScrollView contentContainerClassName="px-5 py-4">
        <OptionList
          options={APP_LOCALES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }))}
          value={locale}
          onChange={setLocale}
        />
      </ScrollView>
    </ScreenShell>
  );
};

export default LanguageScreen;
