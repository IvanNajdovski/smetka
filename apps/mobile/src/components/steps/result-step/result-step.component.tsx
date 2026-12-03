import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { IResultStepProps } from './result-step.types';


// Only `ok` is presented as saved. total_mismatch/manual receipts are stored
// server-side but left out of spending, and a retake replaces them — so the
// UI asks for the retake instead of showing numbers as if they were real.
export const ResultStep = ({ receipt, onViewReceipt, onScanAnother, onRetake, onClose }: IResultStepProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Capture');
  const tCommon = useTranslations('Common');

  if (receipt.parseStatus === ReceiptParseStatusEnum.Ok) {
    return (
      <View className="flex-1 justify-center gap-6 px-5 pb-4">
        <View className="items-center gap-2">
          <Text className="text-sm font-medium uppercase tracking-wide text-teal">{t('saved')}</Text>
          <Text className="text-4xl font-semibold text-foreground">{formatDenars(receipt.total, locale)}</Text>
          <Text className="text-center text-base text-slate">{t('addsUp')}</Text>
        </View>
        <View className="gap-3">
          <ActionButton label={t('viewReceipt')} onPress={onViewReceipt} />
          <ActionButton label={t('scanAnother')} variant="secondary" onPress={onScanAnother} />
        </View>
      </View>
    );
  }

  const message =
    receipt.parseStatus === ReceiptParseStatusEnum.TotalMismatch
      ? t('mismatch')
      : t('manual');

  return (
    <View className="flex-1 justify-center gap-6 px-5 pb-4">
      <View className="gap-3">
        <Text className="text-2xl font-semibold text-foreground">{t('notSaved')}</Text>
        <FormBanner tone="warning">{message}</FormBanner>
      </View>
      <View className="gap-3">
        <ActionButton label={t('retake')} onPress={onRetake} />
        <ActionButton label={tCommon('close')} variant="secondary" onPress={onClose} />
      </View>
    </View>
  );
};
