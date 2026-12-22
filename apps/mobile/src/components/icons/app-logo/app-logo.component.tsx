import { useUnstableNativeVariable } from 'nativewind';
import Svg, { Path } from 'react-native-svg';

import { APP_LOGO_PAPER_PATH, APP_LOGO_ROWS } from './app-logo.constants';

interface IProps {
  /** the mark is 3:4 */
  height: number;
}
// The Сметка mark (packages/ui's app-logo): a torn-off receipt with item
// lines and a teal total. Decorative: pair it with the name.
export const AppLogo = ({ height }: IProps) => {
  const foreground = String(useUnstableNativeVariable('--foreground') ?? '');
  const slate = String(useUnstableNativeVariable('--slate') ?? '');
  const teal = String(useUnstableNativeVariable('--teal') ?? '');
  return (
    <Svg width={height * 0.75} height={height} viewBox="0 0 48 64" fill="none" strokeLinecap="round">
      <Path d={APP_LOGO_PAPER_PATH} stroke={foreground} strokeWidth={3} strokeLinejoin="round" />
      {APP_LOGO_ROWS.map((d) => (
        <Path key={d} d={d} stroke={foreground} strokeWidth={3} strokeLinecap="round" />
      ))}
      <Path d="M15 37.5h18" stroke={slate} strokeWidth={1.4} strokeDasharray="1.6 1.6" strokeLinecap="butt" />
      <Path d="M15 45H33" stroke={teal} strokeWidth={3.6} strokeLinecap="round" />
    </Svg>
  );
};
