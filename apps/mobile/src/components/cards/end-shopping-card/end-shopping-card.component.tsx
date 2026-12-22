import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

interface IProps {
  onEnd: () => Promise<void>;
  onKeep: () => void;
}
// "End this shopping?": what the banner's ✕ and Shopping's Cancel ask, in
// place (no system dialogs). `onEnd` rejects when it couldn't be ended.
export const EndShoppingCard = ({ onEnd, onKeep }: IProps) => {
  const t = useTranslations('Shop');
  const [isEnding, setIsEnding] = useState(false);
  const [isFailed, setIsFailed] = useState(false);

  const end = async () => {
    setIsEnding(true);
    setIsFailed(false);
    try {
      await onEnd();
    } catch {
      setIsFailed(true);
      setIsEnding(false);
    }
  };

  return (
    <View accessibilityRole="alert" className="gap-3 rounded-card border border-line bg-surface p-4">
      <View className="gap-0.5">
        <Text className="text-base font-semibold text-foreground">{t('endQuestion')}</Text>
        <Text className="text-sm text-slate">{t('endHint')}</Text>
        {isFailed ? <Text className="text-sm text-danger">{t('cancelFailed')}</Text> : null}
      </View>
      <View className={`flex-row gap-2 ${isEnding ? 'opacity-50' : ''}`}>
        <Pressable
          accessibilityRole="button"
          disabled={isEnding}
          onPress={onKeep}
          className="flex-1 items-center justify-center rounded-control border border-line px-3 py-3 active:bg-background"
        >
          <Text className="text-center text-sm font-medium text-foreground">{t('endNo')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={isEnding}
          onPress={() => void end()}
          className="flex-1 items-center justify-center rounded-control border border-danger px-3 py-3 active:bg-danger-soft"
        >
          <Text className="text-center text-sm font-medium text-danger">{t('endYes')}</Text>
        </Pressable>
      </View>
    </View>
  );
};
