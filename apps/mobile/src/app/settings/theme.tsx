import { ScrollView } from 'react-native';

import { OptionList } from '@/components/inputs/option-list/option-list.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useThemeChoice } from '@/hooks/use-theme-choice/use-theme-choice.hook';

const ThemeScreen = () => {
  const { options, choice, setChoice } = useThemeChoice();

  return (
    <ScreenShell edges={['bottom']}>
      <ScrollView contentContainerClassName="px-5 py-4">
        <OptionList options={options} value={choice} onChange={setChoice} />
      </ScrollView>
    </ScreenShell>
  );
};

export default ThemeScreen;
