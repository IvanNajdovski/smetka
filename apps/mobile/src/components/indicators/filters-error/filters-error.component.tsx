import { Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

interface IProps {
  onRetry: () => void;
}
// In the place of filter chips that didn't load: the products under them may
// have, so it's one line
export const FiltersError = ({ onRetry }: IProps) => {
  const t = useTranslations('Search');
  return (
    <Pressable accessibilityRole="button" hitSlop={8} onPress={onRetry} className="self-start px-5 py-1">
      <Text className="text-sm text-slate">
        {t('filtersError')} <Text className="font-medium text-teal">{t('retry')}</Text>
      </Text>
    </Pressable>
  );
};
