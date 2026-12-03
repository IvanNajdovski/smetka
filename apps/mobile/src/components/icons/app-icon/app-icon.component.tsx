import { useUnstableNativeVariable } from 'nativewind';
import Svg, { Path } from 'react-native-svg';

import { APP_ICON_PATHS, SOLID_ICONS } from './app-icon.constants';
import type { IAppIconProps } from './app-icon.types';

// SVG strokes take a color prop, so the theme token is read from
// global.css (light/dark) the same way indicators/receipt-reading-loader does
export const AppIcon = ({ name, token, size = 24 }: IAppIconProps) => {
  const color = String(useUnstableNativeVariable(`--${token}`) ?? '');

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
      {APP_ICON_PATHS[name].map((d) =>
        SOLID_ICONS.has(name) ? (
          <Path key={d} d={d} fill={color} fillRule="evenodd" />
        ) : (
          <Path key={d} d={d} stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        ),
      )}
    </Svg>
  );
};
