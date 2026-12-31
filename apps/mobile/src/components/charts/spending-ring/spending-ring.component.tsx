import { Pressable, View } from 'react-native';
import Svg from 'react-native-svg';

import { SpendingRingSlice } from './spending-ring-slice.component';
import { RING_RADIUS, RING_SIZE, RING_STROKE_PICKED, RING_TOKENS } from './spending-ring.constants';
import { ringPath, ringPosition, sliceAt, sliceSpan } from './spending-ring.helpers';
import type { ISpendingRingProps } from './spending-ring.types';

// room for a picked part to swell inside the drawing
const { d, length } = ringPath(RING_SIZE, RING_STROKE_PICKED, RING_RADIUS);

// A whole split into parts round a rounded square, its figures in the
// middle. A tap picks the part under the finger, the middle picks none.
export const SpendingRing = ({ slices, from, selectedId, label, onPick, children }: ISpendingRingProps) => (
  <Pressable
    accessibilityRole="image"
    accessibilityLabel={label}
    style={{ width: RING_SIZE, height: RING_SIZE }}
    className="self-center"
    onPress={({ nativeEvent }) => {
      const at = ringPosition(nativeEvent.locationX, nativeEvent.locationY, RING_SIZE, RING_STROKE_PICKED, RING_RADIUS);
      onPick(at === undefined ? undefined : sliceAt(slices, at)?.id);
    }}
  >
    {/* out of the way, so the touch is measured on the ring itself */}
    <View pointerEvents="none" className="absolute inset-0">
      <Svg width={RING_SIZE} height={RING_SIZE}>
        {RING_TOKENS.map((token) => {
          const slice = slices.find((s) => s.token === token);
          // a color not in use shrinks away at the ring's end
          const span = (slice && sliceSpan(slices, slice.id)) ?? { start: 1, share: 0 };
          return (
            <SpendingRingSlice
              key={token}
              d={d}
              length={length}
              token={token}
              start={span.start}
              share={span.share}
              from={from}
              isPicked={slice !== undefined && slice.id === selectedId}
              isDimmed={selectedId !== undefined && slice?.id !== selectedId}
            />
          );
        })}
      </Svg>
    </View>
    <View pointerEvents="none" style={{ padding: RING_STROKE_PICKED + 10 }} className="flex-1 items-center justify-center">
      {children}
    </View>
  </Pressable>
);
