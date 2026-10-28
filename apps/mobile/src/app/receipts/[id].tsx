import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ReceiptLineCard } from '@/components/cards/receipt-line-card/receipt-line-card.component';
import { ParseStatusBadge } from '@/components/indicators/parse-status-badge/parse-status-badge.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { RECEIPT_CARD_UNKNOWN_STORE } from '@/components/cards/receipt-card/receipt-card.constants';
import { formatDate, formatDenars } from '@/utils/helpers/format.helpers';

const ReceiptDetailScreen = () => {
  const { id } = useLocalSearchParams<{ id: string }>();
  const receiptQuery = useReceiptQuery(id);

  const receipt = receiptQuery.data;

  if (receiptQuery.isLoading) {
    return <ScreenLoader />;
  }

  if (!receipt) {
    return (
      <View className="flex-1 bg-background px-5 py-6">
        <FormBanner tone="error">Couldn&apos;t load this receipt.</FormBanner>
      </View>
    );
  }

  const isOk = receipt.parseStatus === ReceiptParseStatusEnum.Ok;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <FlatList
        data={receipt.lines}
        keyExtractor={(line) => line.id}
        contentContainerClassName="px-5 pb-6"
        ListHeaderComponent={
          <View className="gap-3 py-5">
            <View className="gap-1">
              <Text className="text-lg font-medium text-foreground">
                {receipt.storeName
                  ? [receipt.chainName, receipt.storeName].filter(Boolean).join(' · ')
                  : RECEIPT_CARD_UNKNOWN_STORE}
              </Text>
              <Text className="text-sm text-slate">
                {formatDate(receipt.purchasedAt)} · receipt {receipt.receiptNumber}
              </Text>
            </View>
            <View className="flex-row items-end justify-between">
              <View className="gap-1">
                <Text className="text-xs uppercase tracking-wide text-slate">
                  {isOk ? 'Total' : 'Printed total (not checked)'}
                </Text>
                <Text className="text-3xl font-semibold text-foreground">{formatDenars(receipt.total)}</Text>
                <Text className="text-xs text-slate">incl. VAT {formatDenars(receipt.vatTotal)}</Text>
              </View>
              <ParseStatusBadge status={receipt.parseStatus} />
            </View>
            {!isOk ? (
              <View className="gap-3">
                <FormBanner tone="warning">
                  This receipt didn&apos;t pass the total check, so it isn&apos;t counted in your spending. Scan it
                  again to replace it.
                </FormBanner>
                <ActionButton label="Scan again" variant="secondary" onPress={() => router.push('/capture')} />
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <ReceiptLineCard line={item} receiptId={receipt.id} canMatch={Boolean(receipt.storeId)} />
        )}
        ListEmptyComponent={<Text className="py-6 text-center text-base text-slate">No items were read.</Text>}
      />
    </SafeAreaView>
  );
};

export default ReceiptDetailScreen;
