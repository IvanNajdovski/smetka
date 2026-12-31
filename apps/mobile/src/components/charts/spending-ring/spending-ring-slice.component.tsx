import { useUnstableNativeVariable } from 'nativewind';
import { useEffect } from 'react';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { Path } from 'react-native-svg';

import { RING_GAP, RING_MOVE_MS, RING_PICK_MS, RING_STROKE, RING_STROKE_PICKED } from './spending-ring.constants';
import type { ISpendingRingSliceProps } from './spending-ring.types';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const MOVE = { duration: RING_MOVE_MS, easing: Easing.out(Easing.cubic) };
const PICK = { duration: RING_PICK_MS, easing: Easing.out(Easing.quad) };

// One part of the ring, on the UI thread: it slides to its new place and
// size, swells when picked and fades while another one is. (A phone's
// "reduce motion" makes every step jump.)
export const SpendingRingSlice = ({ d, length, token, start, share, from, isPicked, isDimmed }: ISpendingRingSliceProps) => {
  // SVG shapes take colors as props, so each part reads its theme token
  const color = String(useUnstableNativeVariable(`--${token}`) ?? '');
  const at = useSharedValue(0);
  const size = useSharedValue(0);
  const width = useSharedValue(RING_STROKE);
  const opacity = useSharedValue(1);

  useEffect(() => {
    // unfolds out of the part that was tapped
    if (from && share > 0) {
      at.value = from.start + start * from.share;
      size.value = share * from.share;
    }
    at.value = withTiming(start, MOVE);
    size.value = withTiming(share, MOVE);
  }, [at, size, start, share, from]);

  useEffect(() => {
    width.value = withTiming(isPicked ? RING_STROKE_PICKED : RING_STROKE, PICK);
    opacity.value = withTiming(isDimmed ? 0.3 : 1, PICK);
  }, [width, opacity, isPicked, isDimmed]);

  const animatedProps = useAnimatedProps(() => {
    // the whole ring has no gap to leave
    const drawn = size.value > 0.999 ? length : Math.max(0, size.value * length - RING_GAP);
    return {
      strokeDasharray: [drawn, length - drawn],
      strokeDashoffset: -at.value * length,
      strokeWidth: width.value,
      // a dash of nothing can still leave a hairline
      opacity: drawn > 0 ? opacity.value : 0,
    };
  });

  return <AnimatedPath d={d} fill="none" stroke={color} animatedProps={animatedProps} />;
};
