import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import type { IImagePreviewModalProps } from './image-preview-modal.types';

// A product photo at full size (ui-components.md, "Product rows"): the name
// as its title and a way on to the product page
export const ImagePreviewModal = ({ isOpen, onClose, imageUrl, title, productId }: IImagePreviewModalProps) => {
  const t = useTranslations();

  const handleOpenProduct = () => {
    onClose();
    if (productId) router.push({ pathname: '/products/[id]', params: { id: productId } });
  };

  return (
    <Modal visible={isOpen} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between gap-4 px-5 py-3">
          <Text numberOfLines={2} className="flex-1 text-base font-medium text-foreground">
            {title}
          </Text>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text className="text-base text-teal">{t('Common.close')}</Text>
          </Pressable>
        </View>
        <View className="mx-5 flex-1 overflow-hidden rounded-card bg-photo">
          <Image source={{ uri: imageUrl }} style={{ flex: 1 }} contentFit="contain" accessibilityLabel={title} />
        </View>
        {isOpen && productId && (
          <View className="p-3">
            <ProductActions goldProductId={productId} name={title} details={{imageUrl}} />
          </View>
        )}
        {productId ? (
          <Pressable accessibilityRole="link" onPress={handleOpenProduct} className="items-center px-5 py-4">
            <Text className="text-base text-teal">{t('Photo.openProduct')}</Text>
          </Pressable>
        ) : (
          <View className="h-4" />
        )}
      </SafeAreaView>
    </Modal>
  );
};
