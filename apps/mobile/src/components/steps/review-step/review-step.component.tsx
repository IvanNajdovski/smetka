import { FlatList, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';

import type { IReviewStepProps } from './review-step.types';

// Shows exactly what will be sent. No editing: the server does all parsing
// and checks the items against the printed total, so a bad read is fixed by
// retaking the photo, not by hand.
export const ReviewStep = ({ lines, error, isUploading, onUpload, onRetake }: IReviewStepProps) => {
  const t = useTranslations('Capture');

  return (
    <View className="flex-1 gap-4 px-5 pb-4">
      <View className="gap-1">
        <Text className="text-xl font-semibold text-foreground">{t('reviewTitle')}</Text>
        <Text className="text-base text-slate">{t('reviewText', { count: lines.length })}</Text>
      </View>
      {error ? <FormBanner tone="error">{t(`errors.${error}`)}</FormBanner> : null}
      <FlatList
        className="flex-1 rounded-2xl border border-ink-2"
        contentContainerClassName="px-4 py-3"
        data={lines}
        keyExtractor={(_, index) => String(index)}
        renderItem={({ item }) => <Text className="py-0.5 text-sm text-foreground">{item}</Text>}
      />
      <View className="gap-3">
        <ActionButton label={t('send')} loadingLabel={t('sending')} loading={isUploading} onPress={onUpload} />
        <ActionButton label={t('retake')} variant="secondary" disabled={isUploading} onPress={onRetake} />
      </View>
    </View>
  );
};
