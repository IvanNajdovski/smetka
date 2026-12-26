import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { ReceiptLineSuggestions } from '@/components/lists/receipt-line-suggestions/receipt-line-suggestions.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatQty } from '@/utils/helpers/format.helpers';

import type { IReceiptLineCardProps } from './receipt-line-card.types';

export const ReceiptLineCard = ({ line, receiptId, canMatch, picking, selection }: IReceiptLineCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Receipts');

  const [isOwnPicking, setIsOwnPicking] = useState(false);
  const isPicking = picking?.isOpen ?? isOwnPicking;
  // a register cuts long names short; the user can pick which listing it was,
  // or change a wrong match
  const pickLabel = line.goldProductId ? t('changeProduct') : t('chooseProduct');

  const name = line.productName ?? line.rawString;

  return (
    <View className="border-b border-line py-3">
      <View className="flex-row items-start justify-between gap-3">
        {line.goldProductId ? (
          <ProductPhotoButton imageUrl={line.productImageUrl} name={name} productId={line.goldProductId} size={48} />
        ) : null}
        <View className="flex-1 gap-0.5">
          {/* the matched product's name when there is one, the printed text otherwise */}
          <Text className="text-base text-foreground">{name}</Text>
          {line.productName ? <Text className="text-xs text-slate">{line.rawString}</Text> : null}
          <Text className="text-sm text-slate">
            {formatQty(line.qty, locale)} × {formatDenars(line.unitPrice, locale)}
          </Text>
          {line.packUnits ? <Text className="text-xs text-slate">{t('soldLoose', { count: line.packUnits })}</Text> : null}
          {canMatch ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isPicking }}
              onPress={picking?.onToggle ?? (() => setIsOwnPicking((open) => !open))}
              hitSlop={8}
            >
              <Text className={`text-sm font-medium ${line.goldProductId ? 'text-slate underline' : 'text-teal'}`}>
                {isPicking ? t('closeChoice') : pickLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <View className="items-end gap-2">
          <Text className="text-base font-medium text-foreground">{formatDenars(line.lineTotal, locale)}</Text>
          {line.goldProductId && !selection ? (
            <ProductActions
              details={{ name: line.productName, nameEn: line.productNameEn, imageUrl: line.productImageUrl }}
              goldProductId={line.goldProductId}
              name={name}
            />
          ) : null}
          {selection ? (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={t('addToMineOf', { name })}
              accessibilityState={{ checked: selection.isSelected }}
              onPress={selection.onToggle}
              hitSlop={10}
              className={`size-7 items-center justify-center rounded-md border-2 ${selection.isSelected ? 'border-teal bg-teal' : 'border-slate'}`}
            >
              {selection.isSelected ? <AppIcon name={AppIconEnum.Check} token="paper" size={18} /> : null}
            </Pressable>
          ) : null}
        </View>
      </View>
      {canMatch && isPicking ? (
        <ReceiptLineSuggestions
          receiptId={receiptId}
          lineId={line.id}
          currentProductId={line.goldProductId}
          onMatched={() => setIsOwnPicking(false)}
        />
      ) : null}
    </View>
  );
};
