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
import { isReadByGemini, readOnPhone } from '@/hooks/use-capture-flow/use-capture-flow.helpers';
import { CaptureStepEnum } from '@/hooks/use-capture-flow/use-capture-flow.types';

const CaptureScreen = () => {
  const t = useTranslations('Capture');
  const tCommon = useTranslations('Common');
  const {
    state,
    isLong,
    isSaving,
    saveError,
    onQrScanned,
    onPhotoTaken,
    onSendAgain,
    onReadOnPhone,
    onSave,
    onLongChange,
    onAddPhoto,
    onPhotosDone,
    onRetake,
    onKeepPhoto,
    onRemovePhoto,
    onRestart,
  } = useCaptureFlow();

  const handleClose = () => router.back();

  const isAtStart = state.step === CaptureStepEnum.Photo && state.pages.length === 0;

  // the three steps people see; reading and matching belong to Review, and
  // the saved screen is past them all
  const currentStep =
    state.step === CaptureStepEnum.Photo || state.step === CaptureStepEnum.Recognizing
      ? 0
      : state.step === CaptureStepEnum.ScanQr
        ? 1
        : 2;

  const renderStep = () => {
    switch (state.step) {
      // one element for all three, so the camera stays open between them
      case CaptureStepEnum.Photo:
      case CaptureStepEnum.Recognizing:
      case CaptureStepEnum.ScanQr:
        return (
          <ScanStep
            isCodeNext={state.step === CaptureStepEnum.ScanQr}
            isChecking={state.step === CaptureStepEnum.Recognizing}
            isLong={isLong}
            photoUris={state.pages.map((page) => page.uri)}
            retakeIndex={state.step === CaptureStepEnum.ScanQr ? undefined : state.retakeIndex}
            error={state.step === CaptureStepEnum.Recognizing ? undefined : state.error}
            onCodeScanned={(data) => void onQrScanned(data)}
            onPhotoTaken={(photo) => void onPhotoTaken(photo)}
            onAddPhoto={onAddPhoto}
            onLongChange={onLongChange}
            onPhotosDone={onPhotosDone}
            onRetake={onRetake}
            onKeepPhoto={onKeepPhoto}
            onRemovePhoto={onRemovePhoto}
          />
        );
      case CaptureStepEnum.Uploading:
        return (
          <ReceiptReadingLoader label={isReadByGemini(state.pages) ? t('readingGemini') : t('reading')} />
        );
      case CaptureStepEnum.SendFailed:
        return (
          <SendFailedStep
            error={state.error}
            lines={readOnPhone(state.pages)}
            onRetry={() => void onSendAgain()}
            onReadOnPhone={() => void onReadOnPhone()}
            onRetake={onRestart}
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
            photoUris={state.pages.map((page) => page.uri)}
            scannedLines={readOnPhone(state.pages)}
            isSaving={isSaving}
            hasSaveError={Boolean(saveError)}
            onSave={(notFollowed) => void onSave(notFollowed)}
            onRetake={onRestart}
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
        {!isAtStart && state.step !== CaptureStepEnum.Saved ? (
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
      {state.step === CaptureStepEnum.Saved ? null : (
        <StepProgress steps={[t('stepPhotos'), t('stepCode'), t('stepReview')]} current={currentStep} />
      )}
      {renderStep()}
    </SafeAreaView>
  );
};

export default CaptureScreen;
