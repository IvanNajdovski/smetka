import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { MatchingProgress } from '@/components/indicators/matching-progress/matching-progress.component';
import { StepProgress } from '@/components/indicators/step-progress/step-progress.component';
import { ReceiptReadingLoader } from '@/components/indicators/receipt-reading-loader/receipt-reading-loader.component';
import { ResultStep } from '@/components/steps/result-step/result-step.component';
import { SavedStep } from '@/components/steps/saved-step/saved-step.component';
import { ScanStep } from '@/components/steps/scan-step/scan-step.component';
import { SendFailedStep } from '@/components/steps/send-failed-step/send-failed-step.component';
import { useCaptureFlow } from '@/hooks/use-capture-flow/use-capture-flow.hook';
import { readOnPhone } from '@/hooks/use-capture-flow/use-capture-flow.helpers';
import { CaptureStepEnum } from '@/hooks/use-capture-flow/use-capture-flow.types';

const CaptureScreen = () => {
  const t = useTranslations('Capture');
  const tCommon = useTranslations('Common');
  const { state, isSaving, saveError, onQrScanned, onPhotoTaken, onSendAgain, onSave, onRetakePhoto, onRestart } =
    useCaptureFlow();

  const handleClose = () => router.back();

  // the three steps people see; reading and matching belong to Scan
  const currentStep =
    state.step === CaptureStepEnum.Saved ? 2 : state.step === CaptureStepEnum.Result ? 1 : 0;

  const renderStep = () => {
    switch (state.step) {
      // one element for both, so the camera stays open between them
      case CaptureStepEnum.ScanQr:
      case CaptureStepEnum.Photo:
        return (
          <ScanStep
            hasCode={state.step === CaptureStepEnum.Photo}
            error={state.error}
            onCodeScanned={onQrScanned}
            onPhotoTaken={(photo) => void onPhotoTaken(photo)}
          />
        );
      case CaptureStepEnum.Recognizing:
        return <ReceiptReadingLoader label={t('reading')} />;
      case CaptureStepEnum.Uploading:
        return (
          <ReceiptReadingLoader label={'photoJpegBase64' in state.input ? t('readingGemini') : t('reading')} />
        );
      case CaptureStepEnum.SendFailed:
        return (
          <SendFailedStep
            error={state.error}
            lines={readOnPhone(state.input)}
            onRetry={() => void onSendAgain()}
            onRetake={onRetakePhoto}
          />
        );
      case CaptureStepEnum.Matching:
        return (
          <MatchingProgress label={t('matching')} done={state.done} total={state.total} current={state.current} />
        );
      case CaptureStepEnum.Result:
        return (
          <ResultStep
            receipt={state.receipt}
            scannedLines={readOnPhone(state.input)}
            isSaving={isSaving}
            hasSaveError={Boolean(saveError)}
            onSave={(notFollowed) => void onSave(notFollowed)}
            onRetake={onRetakePhoto}
          />
        );
      case CaptureStepEnum.Saved: {
        const id = state.receiptId;
        return (
          <SavedStep
            receiptId={id}
            addedCount={state.addedCount}
            onView={() => router.replace({ pathname: '/receipts/[id]', params: { id } })}
            onOpenMine={() => router.replace('/followed')}
            onScanAnother={onRestart}
          />
        );
      }
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-5 py-3">
        {/* not while it saves: leaving then would only hide whether it did */}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isSaving }}
          disabled={isSaving}
          onPress={handleClose}
          className={isSaving ? 'opacity-40' : ''}
        >
          <Text className="text-base text-teal">{tCommon('close')}</Text>
        </Pressable>
        {state.step !== CaptureStepEnum.ScanQr && state.step !== CaptureStepEnum.Saved ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isSaving }}
            disabled={isSaving}
            onPress={onRestart}
            className={isSaving ? 'opacity-40' : ''}
          >
            <Text className="text-base text-slate">{t('startOver')}</Text>
          </Pressable>
        ) : null}
      </View>
      <StepProgress steps={[t('stepScan'), t('stepReview'), t('stepSaved')]} current={currentStep} />
      {renderStep()}
    </SafeAreaView>
  );
};

export default CaptureScreen;
