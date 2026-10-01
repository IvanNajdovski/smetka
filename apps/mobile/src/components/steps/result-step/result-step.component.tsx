import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { Text, View } from 'react-native';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { IResultStepProps } from './result-step.types';

// Only `ok` is presented as saved. total_mismatch/manual receipts are stored
// server-side but left out of spending, and a retake replaces them — so the
// UI asks for the retake instead of showing numbers as if they were real.
export const ResultStep = ({ receipt, onViewReceipt, onScanAnother, onRetake, onClose }: IResultStepProps) => {
  if (receipt.parseStatus === ReceiptParseStatusEnum.Ok) {
    return (
      <View className="flex-1 justify-center gap-6 px-5 pb-4">
        <View className="items-center gap-2">
          <Text className="text-sm font-medium uppercase tracking-wide text-teal">Saved</Text>
          <Text className="text-4xl font-semibold text-foreground">{formatDenars(receipt.total)}</Text>
          <Text className="text-center text-base text-slate">The items add up to the printed total.</Text>
        </View>
        <View className="gap-3">
          <ActionButton label="View receipt" onPress={onViewReceipt} />
          <ActionButton label="Scan another" variant="secondary" onPress={onScanAnother} />
        </View>
      </View>
    );
  }

  const message =
    receipt.parseStatus === ReceiptParseStatusEnum.TotalMismatch
      ? "The items we read don't add up to the total printed on the receipt, so it isn't counted in your spending. Retake the photo with the whole item list in frame."
      : "We couldn't find the total or any items on the photo, so it isn't counted in your spending. Retake the photo, flat and in good light.";

  return (
    <View className="flex-1 justify-center gap-6 px-5 pb-4">
      <View className="gap-3">
        <Text className="text-2xl font-semibold text-foreground">Not saved yet</Text>
        <FormBanner tone="warning">{message}</FormBanner>
      </View>
      <View className="gap-3">
        <ActionButton label="Retake photo" onPress={onRetake} />
        <ActionButton label="Close" variant="secondary" onPress={onClose} />
      </View>
    </View>
  );
};
