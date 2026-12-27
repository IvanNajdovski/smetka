import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';
import { useTranslations } from 'use-intl';
import { useUnstableNativeVariable } from 'nativewind';
import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';
import { circleEnds, project, unproject, viewport, viewportAround, type Point, type StorePin } from './route.helpers';

interface MapProps {
  stops: StorePin[];
  start?: Point;
  path?: [number, number][];
  nearby: StorePin[];
  connect?: boolean;
  /** opens with `start` in the middle, wide enough for this many of the stops */
  aroundStart?: number;
  /** a picture of the map: no dragging, no zoom buttons */
  still?: boolean;
  /** an area drawn around `start` (or the pin of `pick`), and kept in view */
  radiusKm?: number;
  /** a pin fixed in the middle to choose a point with: the map moves under
   *  it, a tap brings that spot to it. Opens on `from`. */
  pick?: { from: Point[]; onMove: (centre: Point, zoom: number) => void };
}
/** a finger that moved less than this tapped */
const TAP_PX = 8;
/** a tap while choosing a point goes this much closer, up to PICK_ZOOM */
const PICK_ZOOM_STEP = 3;
const PICK_ZOOM = 10;
const tile = 256;
// OSM requires app identification and tile reuse. React Native's Android
// Image loader sends no-store by default, so keep this on expo-image.
const headers = { 'User-Agent': `Smetka/1.0.0 (${Platform.OS === 'android' ? 'Android' : 'iOS'}; mk.smetka.app)` };

// Apply the color matrix once to the visible basemap. Keep the route,
// markers and attribution outside it so their theme colors stay exact.
const tileStyles = StyleSheet.create({
  light: { filter: Platform.OS === 'android' ? [{ saturate: 0.32 }, { brightness: 1.025 }] : undefined },
  dark: { filter: Platform.OS === 'android' ? [{ saturate: 0.13 }, { invert: 0.96 }] : [{ brightness: 0.46 }] },
});

export function RouteMap(props: MapProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View className="flex-1 overflow-hidden bg-teal-soft" onLayout={(e) => setSize(e.nativeEvent.layout)}>
      {size.width > 100 && size.height > 110 && (
        // another size fits the stops again; while choosing a point the map stays where it was moved
        <Canvas
          {...props}
          {...size}
          key={props.pick ? 'pick' : size.width + '-' + size.height + '-' + props.path?.length}
        />
      )}
    </View>
  );
}

function Canvas({
  stops,
  start,
  path,
  nearby,
  width,
  height,
  connect = true,
  aroundStart,
  still = false,
  pick,
  radiusKm,
}: MapProps & { width: number; height: number }) {
  const t = useTranslations('Route');
  const { theme } = useTheme();
  const dark = theme === ThemeEnum.Dark;
  const teal = useUnstableNativeVariable('--teal') ?? (dark ? '#34c39a' : '#0c6b5a');
  const surface = useUnstableNativeVariable('--surface') ?? (dark ? '#1a201c' : '#ffffff');
  const line = path?.length ? path.map(([lng, lat]) => ({ lng, lat })) : [...(start ? [start] : []), ...stops];
  const middle = pick?.from.length === 1 ? pick.from[0] : pick ? undefined : start;
  const fit = middle && radiusKm
    ? viewportAround(middle, circleEnds(middle, radiusKm), width, height)
    : pick
    ? viewport(pick.from, width, height)
    : start && aroundStart
      ? viewportAround(start, stops.slice(0, aroundStart), width, height)
      : viewport([...line, ...stops, ...(start ? [start] : [])], width, height);
  const [view, setView] = useState(fit);
  const [drag, setDrag] = useState<{ x: number; y: number; pageX: number; pageY: number }>();
  const [failed, setFailed] = useState(false);
  // another distance: the same middle, as near or far as the area needs
  const [shownKm, setShownKm] = useState(radiusKm);
  if (shownKm !== radiusKm) {
    setShownKm(radiusKm);
    const around = pick ? unproject(view) : start;
    if (around && radiusKm && (!pick || view.z >= PICK_ZOOM))
      setView(viewportAround(around, circleEnds(around, radiusKm), width, height));
    else if (!pick) setView(fit);
  }
  useEffect(() => {
    pick?.onMove(unproject(view), view.z);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const scale = tile * 2 ** view.z;
  const left = view.x * scale - width / 2,
    top = view.y * scale - height / 2;
  const pixel = (point: Point) => {
    const p = project(point);
    return { left: p.x * scale - left, top: p.y * scale - top };
  };
  const areaAt = pick ? (view.z >= PICK_ZOOM ? unproject(view) : undefined) : start;
  const area =
    areaAt && radiusKm
      ? { ...pixel(areaAt), r: pixel(areaAt).top - pixel(circleEnds(areaAt, radiusKm)[0]).top }
      : undefined;
  const tiles = [];
  for (let x = Math.floor(left / tile); x * tile < left + width; x++) {
    for (let y = Math.floor(top / tile); y * tile < top + height; y++) {
      const key = view.z + '/' + x + '/' + y;
      tiles.push(
        <Image
          key={key}
          source={{ uri: 'https://tile.openstreetmap.org/' + key + '.png', headers }}
          onError={() => setFailed(true)}
          cachePolicy="memory-disk"
          style={{ position: 'absolute', width: tile, height: tile, left: x * tile - left, top: y * tile - top }}
        />,
      );
    }
  }
  // only the ones in view: there can be hundreds, redrawn on every move
  const dots = nearby
    .map((p) => ({ ...pixel(p), isOpen: p.isClosed === false }))
    .filter((pos) => pos.left > -6 && pos.left < width + 6 && pos.top > -6 && pos.top < height + 6);
  const points = line
    .map((p) => {
      const pos = pixel(p);
      return pos.left + ',' + pos.top;
    })
    .join(' ');
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{ flex: 1 }}
        onStartShouldSetResponder={() => !still}
        onResponderGrant={({ nativeEvent: e }) =>
          setDrag({ x: view.x + e.pageX / scale, y: view.y + e.pageY / scale, pageX: e.pageX, pageY: e.pageY })
        }
        onResponderMove={({ nativeEvent: e }) => {
          if (drag) setView({ ...view, x: drag.x - e.pageX / scale, y: drag.y - e.pageY / scale });
        }}
        onResponderRelease={({ nativeEvent: e }) => {
          if (!pick || !drag || Math.hypot(e.pageX - drag.pageX, e.pageY - drag.pageY) > TAP_PX) return;
          setView({
            x: (left + e.locationX) / scale,
            y: (top + e.locationY) / scale,
            z: view.z < PICK_ZOOM ? Math.min(PICK_ZOOM, view.z + PICK_ZOOM_STEP) : view.z,
          });
        }}
      >
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, tileStyles[theme]]}>
          {tiles}
        </View>
        <View pointerEvents="none" className="absolute inset-0 bg-teal-soft" style={{ opacity: dark ? 0.32 : 0.19 }} />
        {area ? (
          <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
            <Circle cx={area.left} cy={area.top} r={area.r} fill={teal} fillOpacity={0.1} stroke={teal} strokeWidth={2} />
          </Svg>
        ) : null}
        {connect && line.length > 1 && (
          <Svg width={width} height={height} style={{ position: 'absolute' }}>
            <Polyline points={points} fill="none" stroke={surface} strokeWidth={8} strokeLinejoin="round" />
            <Polyline
              points={points}
              fill="none"
              stroke={teal}
              strokeWidth={4.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={path?.length ? undefined : '7 5'}
            />
          </Svg>
        )}
        {dots.map(({ isOpen, ...pos }, i) => (
          <View
            key={i}
            className={`${isOpen ? 'bg-teal' : 'bg-slate'} border-surface`}
            style={{
              position: 'absolute',
              ...pos,
              marginLeft: -6,
              marginTop: -6,
              width: 12,
              height: 12,
              borderRadius: 6,
              borderWidth: 2,
            }}
          />
        ))}
        {start && (
          <>
            <View
              pointerEvents="none"
              className="absolute h-10 w-10 rounded-full bg-teal"
              style={{ ...pixel(start), marginLeft: -20, marginTop: -20, opacity: 0.25 }}
            />
            <View
              accessible
              accessibilityLabel={t('you')}
              className="bg-foreground border-surface"
              style={{
                position: 'absolute',
                ...pixel(start),
                marginLeft: -10,
                marginTop: -10,
                width: 20,
                height: 20,
                borderRadius: 10,
                borderWidth: 3,
              }}
            />
          </>
        )}
        {stops.map((p, i) => (
          <View
            key={i}
            className={`${p.isClosed ? 'bg-slate' : 'bg-teal'} border-surface`}
            style={{
              position: 'absolute',
              ...pixel(p),
              marginLeft: -16,
              marginTop: -16,
              width: 32,
              height: 32,
              borderRadius: 16,
              borderWidth: 2,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <Text className="font-bold text-surface">{i + 1}</Text>
          </View>
        ))}
        {pick ? (
          // the tip, at the drawing's bottom, is the point
          <View
            pointerEvents="none"
            style={{ position: 'absolute', left: width / 2 - 18, top: height / 2 - 44 }}
          >
            <Svg width={36} height={45} viewBox="0 0 36 45">
              <Path
                d="M18 44C18 44 34 28.5 34 17.5A16 16 0 1 0 2 17.5C2 28.5 18 44 18 44Z"
                fill={teal}
                stroke={surface}
                strokeWidth={2}
              />
              <Circle cx={18} cy={17.5} r={6} fill={surface} />
            </Svg>
          </View>
        ) : null}
      </View>
      {still ? null : (
        <View className="absolute right-3 top-3 overflow-hidden rounded-card border border-line bg-surface shadow-sm">
          {[1, -1, 0].map((d) => (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={t(d === 1 ? 'in' : d === -1 ? 'out' : 'fit')}
              className="h-11 w-11 items-center justify-center active:bg-teal-soft"
              onPress={() => {
                setFailed(false);
                setView(d ? { ...view, z: Math.max(6, Math.min(18, view.z + d)) } : fit);
              }}
            >
              <Text className="text-xl font-medium text-teal">{d === 1 ? '+' : d === -1 ? '−' : '◎'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {failed && (
        <Text className="absolute bottom-7 left-1 bg-background p-1 text-xs text-foreground">{t('tiles')}</Text>
      )}
      <Text
        className="absolute bottom-0 right-0 bg-background px-1 text-xs text-slate"
        onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}
      >
        © OpenStreetMap contributors
      </Text>
    </View>
  );
}
