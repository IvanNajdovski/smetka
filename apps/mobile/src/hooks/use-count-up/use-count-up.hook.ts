import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

/** A figure that runs to its new value instead of jumping; at once under reduced motion. */
export const useCountUp = (value: number, durationMs: number): number => {
  const isStill = useReducedMotion();
  const [shown, setShown] = useState(value);
  // where the next run starts, also when one is cut short by the next tap
  const current = useRef(value);

  useEffect(() => {
    if (isStill || current.current === value) return;
    const from = current.current;
    let frame = 0;
    let startedAt: number | undefined;
    const step = (now: number) => {
      startedAt ??= now;
      const progress = Math.min(1, (now - startedAt) / durationMs);
      // fast first, then settling
      current.current = progress === 1 ? value : from + (value - from) * (1 - (1 - progress) ** 3);
      setShown(current.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs, isStill]);

  return isStill ? value : shown;
};
