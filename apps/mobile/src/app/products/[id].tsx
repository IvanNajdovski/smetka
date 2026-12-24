import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProductDetails } from '@/components/layouts/product-details/product-details.component';

const ProductScreen = () => {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ProductDetails goldProductId={id} />
    </SafeAreaView>
  );
};

export default ProductScreen;
