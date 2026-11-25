import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useUnstableNativeVariable } from 'nativewind';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

import {
  LINE_DIM_OPACITY,
  LINE_FADE,
  LINE_RISE,
  RECEIPT_LINES,
  RECEIPT_PAPER_PATH,
  SCAN_BAND_HEIGHT,
  SCAN_BAND_START_Y,
  SCAN_LOOP_MS,
  SCAN_MOVE_END,
  SCAN_TRAVEL,
} from './receipt-reading-loader.constants';
import type { IReceiptLine, IReceiptReadingLoaderProps, TReceiptToken } from './receipt-reading-loader.types';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedG = Animated.createAnimatedComponent(G);

// SVG shapes take colors as props, so read the theme tokens (global.css,
// light/dark) instead of using className.
const useToken = (name: TReceiptToken): string => String(useUnstableNativeVariable(`--${name}`) ?? '');

const ScanLine = ({ line, progress, still }: { line: IReceiptLine; progress: SharedValue<number>; still: boolean }) => {
  const stroke = useToken(line.token);
  const animatedProps = useAnimatedProps(() => ({
    opacity: still
      ? 1
      : interpolate(
          progress.value,
          [0, line.litAt, line.litAt + LINE_RISE, line.litAt + LINE_FADE, 1],
          [LINE_DIM_OPACITY, LINE_DIM_OPACITY, 1, LINE_DIM_OPACITY, LINE_DIM_OPACITY],
          'clamp',
        ),
  }));
  return (
    <AnimatedPath
      animatedProps={animatedProps}
      d={line.d}
      stroke={stroke}
      strokeWidth={line.strokeWidth}
      strokeDasharray={line.strokeDasharray}
      strokeLinecap={line.strokeDasharray ? 'butt' : 'round'}
      fill="none"
    />
  );
};

// The receipt mark with a band sweeping down it, each line lighting up as
// the band passes: shown while a receipt is being read. With the OS's
// "reduce motion" setting on, it is the still logo.
export const ReceiptReadingLoader = ({ label }: IReceiptReadingLoaderProps) => {
  const still = useReducedMotion();
  const surface = useToken('surface');
  const foreground = useToken('foreground');
  const teal = useToken('teal');
  const progress = useSharedValue(0);

  useEffect(() => {
    if (still) return;
    progress.value = withRepeat(withTiming(1, { duration: SCAN_LOOP_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(progress);
  }, [still, progress]);

  const bandGroupProps = useAnimatedProps(() => ({
    opacity: interpolate(progress.value, [0, 0.06, SCAN_MOVE_END, SCAN_MOVE_END + 0.06, 1], [0, 1, 1, 0, 0], 'clamp'),
  }));
  const bandProps = useAnimatedProps(() => ({
    y: SCAN_BAND_START_Y + interpolate(progress.value, [0, SCAN_MOVE_END], [0, SCAN_TRAVEL], 'clamp'),
  }));
  const beamProps = useAnimatedProps(() => ({
    y: SCAN_BAND_START_Y + SCAN_BAND_HEIGHT - 0.6 + interpolate(progress.value, [0, SCAN_MOVE_END], [0, SCAN_TRAVEL], 'clamp'),
  }));

  return (
    <View className="flex-1 items-center justify-center gap-5 bg-background px-8">
      <Svg width={72} height={96} viewBox="0 0 48 64" accessibilityRole="progressbar" accessibilityLabel={label}>
        <Defs>
          <ClipPath id="receipt-paper">
            <Path d={RECEIPT_PAPER_PATH} />
          </ClipPath>
        </Defs>
        <Path d={RECEIPT_PAPER_PATH} fill={surface} stroke={foreground} strokeWidth={3} strokeLinejoin="round" />
        {still ? null : (
          <AnimatedG animatedProps={bandGroupProps} clipPath="url(#receipt-paper)">
            <AnimatedRect animatedProps={bandProps} x={9} width={30} height={SCAN_BAND_HEIGHT} fill={teal} fillOpacity={0.18} />
            <AnimatedRect animatedProps={beamProps} x={9} width={30} height={1.2} fill={teal} />
          </AnimatedG>
        )}
        {RECEIPT_LINES.map((line) => (
          <ScanLine key={line.d} line={line} progress={progress} still={still} />
        ))}
      </Svg>
      {label ? <Text className="text-center text-base text-slate">{label}</Text> : null}
    </View>
  );
};
