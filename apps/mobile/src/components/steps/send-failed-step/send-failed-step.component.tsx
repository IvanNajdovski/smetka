import { ScrollView } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScannedText } from '@/components/lists/scanned-text/scanned-text.component';

import type { ISendFailedStepProps } from './send-failed-step.types';

// The receipt didn't reach the server, or Gemini couldn't read it right then:
// sending it again needs no new photo
export const SendFailedStep = ({ error, lines, onRetry, onRetake }: ISendFailedStepProps) => {
  const t = useTranslations('Capture');

  return (
    <ScrollView contentContainerClassName="gap-4 px-5 py-4">
      <FormBanner tone="error">{t(`errors.${error}`)}</FormBanner>
      <ActionButton label={t('tryAgain')} onPress={onRetry} />
      <ActionButton label={t('retake')} variant="secondary" onPress={onRetake} />
      {lines.length > 0 ? <ScannedText lines={lines} /> : null}
    </ScrollView>
  );
};
