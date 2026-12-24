import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { MatchingProgress } from '@/components/indicators/matching-progress/matching-progress.component';
import { ReceiptReadingLoader } from '@/components/indicators/receipt-reading-loader/receipt-reading-loader.component';
import { PhotoStep } from '@/components/steps/photo-step/photo-step.component';
import { QrScanStep } from '@/components/steps/qr-scan-step/qr-scan-step.component';
import { ResultStep } from '@/components/steps/result-step/result-step.component';
import { ReviewStep } from '@/components/steps/review-step/review-step.component';
import { useCaptureFlow } from '@/hooks/use-capture-flow/use-capture-flow.hook';
import { CaptureStepEnum } from '@/hooks/use-capture-flow/use-capture-flow.types';

const CaptureScreen = () => {
  const t = useTranslations('Capture');
  const tCommon = useTranslations('Common');
  const { state, isSaving, saveError, onQrScanned, onPhotoTaken, onUpload, onSave, onRetakePhoto, onRestart } =
    useCaptureFlow();

  const handleClose = () => router.back();

  const renderStep = () => {
    switch (state.step) {
      case CaptureStepEnum.ScanQr:
        return <QrScanStep error={state.error} onScanned={onQrScanned} />;
      case CaptureStepEnum.Photo:
        return <PhotoStep error={state.error} onPhotoTaken={(uri) => void onPhotoTaken(uri)} />;
      case CaptureStepEnum.Recognizing:
        return <ReceiptReadingLoader label={t('reading')} />;
      case CaptureStepEnum.Review:
      case CaptureStepEnum.Uploading:
        return (
          <ReviewStep
            lines={state.lines}
            error={state.step === CaptureStepEnum.Review ? state.error : undefined}
            isUploading={state.step === CaptureStepEnum.Uploading}
            onUpload={() => void onUpload()}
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
            isSaving={isSaving}
            hasSaveError={Boolean(saveError)}
            onSave={onSave}
            onSaved={(hasFollowed) =>
              hasFollowed
                ? router.replace('/followed')
                : router.replace({ pathname: '/receipts/[id]', params: { id: state.receipt.id } })
            }
            onRetake={onRetakePhoto}
          />
        );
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
        {state.step !== CaptureStepEnum.ScanQr ? (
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
      {renderStep()}
    </SafeAreaView>
  );
};

export default CaptureScreen;
