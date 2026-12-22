import type { CollectionSlugEnum } from '@smetka/shared-types';
import { useUnstableNativeVariable } from 'nativewind';
import Svg, { Path } from 'react-native-svg';

import type { TAppIconToken } from '@/components/icons/app-icon/app-icon.types';

import { COLLECTION_ICON_PATHS } from './collection-icon.constants';

interface IProps {
  slug: CollectionSlugEnum;
  token: TAppIconToken;
  size?: number;
}
// A seasonal collection's line drawing, the same as on the site
export const CollectionIcon = ({ slug, token, size = 24 }: IProps) => {
  const color = String(useUnstableNativeVariable(`--${token}`) ?? '');
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {(COLLECTION_ICON_PATHS[slug] ?? COLLECTION_ICON_PATHS.posno).map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
};
