import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { ReceiptLineSuggestions } from '@/components/lists/receipt-line-suggestions/receipt-line-suggestions.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatQty } from '@/utils/helpers/format.helpers';

import type { IReceiptLineCardProps } from './receipt-line-card.types';

export const ReceiptLineCard = ({ line, receiptId, canMatch, isSelected, onToggleSelected }: IReceiptLineCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Receipts');
  const tFollow = useTranslations('Follow');

  const [isPicking, setIsPicking] = useState(false);
  // a register cuts long names short; the user can pick which listing it was,
  // or change a wrong match
  const pickLabel = line.goldProductId ? t('changeProduct') : t('chooseProduct');

  return (
    <View className="border-b border-ink-2 py-3">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-0.5">
          {/* the matched product's name when there is one, the printed text otherwise */}
          <Text className="text-base text-foreground">{line.productName ?? line.rawString}</Text>
          {line.productName ? <Text className="text-xs text-slate">{line.rawString}</Text> : null}
          <Text className="text-sm text-slate">
            {formatQty(line.qty, locale)} × {formatDenars(line.unitPrice, locale)}
          </Text>
          {canMatch ? (
            <Pressable onPress={() => setIsPicking((open) => !open)} hitSlop={8}>
              <Text className={`text-sm font-medium ${line.goldProductId ? 'text-slate underline' : 'text-teal'}`}>
                {isPicking ? t('closeChoice') : pickLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <View className="items-end gap-2">
          <Text className="text-base font-medium text-foreground">{formatDenars(line.lineTotal, locale)}</Text>
          {line.goldProductId && (
            <ProductActions
              details={{ name: line.productName, nameEn: line.productNameEn, imageUrl: line.productImageUrl }}
              goldProductId={line.goldProductId}
              name={line.productName ?? line.rawString}
            />
          )}
          {onToggleSelected && line.goldProductId ? (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={tFollow('follow')}
              accessibilityState={{ checked: isSelected }}
              onPress={onToggleSelected}
              hitSlop={8}
              className={`size-10 items-center justify-center rounded-control border ${isSelected ? 'border-teal' : 'border-line'}`}
            >
              <AppIcon
                name={isSelected ? AppIconEnum.HeartSolid : AppIconEnum.Heart}
                token={isSelected ? 'teal' : 'slate'}
                size={20}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      {canMatch && isPicking ? (
        <ReceiptLineSuggestions
          receiptId={receiptId}
          lineId={line.id}
          currentProductId={line.goldProductId}
          onMatched={() => setIsPicking(false)}
        />
      ) : null}
    </View>
  );
};
