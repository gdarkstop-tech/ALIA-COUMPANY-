import { layout, radii, spacing } from '@ghayarly/tokens';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { View, type DimensionValue, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useI18n } from '@/providers/i18n';
import { useTheme } from '@/providers/theme';
import { StemClip } from './brand/Gauze';
import { DECORATIVE, useSvgId } from './brand/svg';
import { BrandLoader } from './BrandLoader';
import { InsideScreen } from './insideScreen';
import { play, Pop, useMotionOn, type Keyframes } from './motion';

const ACROSS: Keyframes = { from: { transform: [{ translateX: '-110%' }] }, to: { transform: [{ translateX: '210%' }] } };
const BREATHE: Keyframes = { from: { opacity: 1 }, to: { opacity: 0.6 } };

/** A light that goes there and back over the shapes while they wait for their content. One moving piece for the whole page. */
function Shine({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { colors } = useTheme();
  const on = useMotionOn();
  const id = useSvgId('s');
  return (
    <Animated.View style={[{ overflow: 'hidden' }, style, on ? null : play(BREATHE, { ms: 1200, ease: 'inOut', times: Infinity, back: true })]}>
      {children}
      {on ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '48%' }, play(ACROSS, { ms: 1250, ease: 'inOut', times: Infinity, back: true })]}>
          <Svg width="100%" height="100%" preserveAspectRatio="none" aria-hidden>
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={colors.background} stopOpacity={0} />
                <Stop offset="0.5" stopColor={colors.background} stopOpacity={0.72} />
                <Stop offset="1" stopColor={colors.background} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id})`} />
          </Svg>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function Block({ height = 14, width = '100%', radius = radii.sm, style }: { height?: DimensionValue; width?: DimensionValue; radius?: number; style?: ViewStyle }) {
  const { colors } = useTheme();
  return <View style={[{ height, width, borderRadius: radius, backgroundColor: colors.skeleton }, style]} />;
}

/** One waiting shape on its own, for a small part of a page. */
export function Skeleton({ height = 16, width = '100%', radius = radii.sm }: { height?: number; width?: DimensionValue; radius?: number }) {
  return (
    <Shine style={{ width, borderRadius: radius }}>
      <Block height={height} radius={radius} />
    </Shine>
  );
}

const row = { flexDirection: 'row', alignItems: 'center', gap: spacing.lg } as const;
const times = (n: number, draw: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => <View key={i}>{draw(i)}</View>);

/** The frame of a person or of a visit, with the slanted top of a letter. */
function Stem({ width, height }: { width: number; height: number }) {
  const { colors } = useTheme();
  return <StemClip width={width} height={height} foot={width * 0.12} back={colors.skeleton} />;
}

function Lines({ widths, height = 12 }: { widths: DimensionValue[]; height?: number }) {
  return (
    <View style={{ flex: 1, gap: 10 }}>
      {widths.map((w, i) => (
        <Block key={i} width={w} height={i ? height : height + 4} />
      ))}
    </View>
  );
}

const Row = ({ i }: { i: number }) => (
  <View style={[row, { minHeight: 64 }]}>
    <Block width={28} height={28} radius={radii.md} />
    <Lines widths={i % 2 ? ['46%', '78%'] : ['58%', '66%']} />
  </View>
);
const Person = ({ i }: { i: number }) => (
  <View style={[row, { paddingVertical: spacing.lg }]}>
    <Stem width={62} height={78} />
    <Lines widths={i % 2 ? ['64%', '44%', '34%'] : ['52%', '58%', '28%']} />
    <Block width={52} height={14} />
  </View>
);
const Panel = ({ lines }: { lines: DimensionValue[] }) => (
  <View style={{ gap: spacing.lg }}>
    <Block height={20} width="42%" />
    <Lines widths={lines} />
  </View>
);

/** The shape of each kind of page while its content is on the way, so nobody looks at an empty screen or loses their place. */
const SHAPES = {
  rows: () => <View style={{ gap: spacing.md }}>{times(7, (i) => <Row i={i} />)}</View>,
  people: () => <View>{times(6, (i) => <Person i={i} />)}</View>,
  /** The patient's home: three doors, their file, doctors. */
  home: () => (
    <View style={{ gap: spacing.xxl }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{times(3, () => <Stem width={104} height={100} />)}</View>
      <Panel lines={['100%', '86%', '92%', '64%']} />
      <View>{times(3, (i) => <Person i={i} />)}</View>
    </View>
  ),
  /** The desk of a doctor or a nurse: the week, the next visit, the rest. */
  desk: () => (
    <View style={{ gap: spacing.xxl }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{times(6, () => <Block width={46} height={62} />)}</View>
      <Panel lines={['70%', '52%']} />
      <Block height={52} radius={radii.md} />
      <View style={{ gap: spacing.md }}>{times(4, (i) => <Row i={i} />)}</View>
    </View>
  ),
  /** A health file: whose it is, the blood type, the lists. */
  file: () => (
    <View style={{ gap: spacing.xxl }}>
      <Panel lines={['56%', '34%']} />
      <View style={row}>
        <Stem width={74} height={92} />
        <Lines widths={['48%', '72%', '40%']} />
      </View>
      <View style={{ gap: spacing.md }}>{times(4, (i) => <Row i={i} />)}</View>
    </View>
  ),
  products: () => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.xl }}>
      {Array.from({ length: 6 }, (_, i) => (
        <View key={i} style={{ width: '47.5%', gap: 10 }}>
          <Block height={138} radius={radii.md} />
          <Block width="82%" />
          <Block width="46%" />
        </View>
      ))}
    </View>
  ),
  /** One thing in full: a person, a product, a visit, an order. */
  detail: () => (
    <View style={{ gap: spacing.xxl }}>
      <View style={row}>
        <Stem width={96} height={126} />
        <Lines widths={['78%', '56%', '64%']} height={14} />
      </View>
      <Panel lines={['100%', '94%', '88%', '52%']} />
      <Block height={52} radius={radii.md} />
      <Panel lines={['92%', '76%', '40%']} />
    </View>
  ),
  form: () => (
    <View style={{ gap: spacing.xl }}>
      {times(5, (i) => (
        <View style={{ gap: spacing.sm }}>
          <Block width={i % 2 ? '28%' : '38%'} height={12} />
          <Block height={52} radius={radii.md} />
        </View>
      ))}
    </View>
  ),
  cards: () => <View style={{ gap: spacing.lg }}>{times(3, () => <Block height={176} radius={radii.lg} />)}</View>,
  chat: () => (
    <View style={{ gap: spacing.lg }}>
      <Block width="72%" height={84} radius={radii.lg} />
      <Block width="54%" height={48} radius={radii.lg} style={{ alignSelf: 'flex-end' }} />
      <Block width="80%" height={128} radius={radii.lg} />
      <Block width="44%" height={48} radius={radii.lg} style={{ alignSelf: 'flex-end' }} />
    </View>
  ),
  /** The free times of a day. */
  times: () => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {Array.from({ length: 9 }, (_, i) => (
        <Block key={i} width="31%" height={44} radius={radii.md} />
      ))}
    </View>
  ),
} satisfies Record<string, () => ReactNode>;

export type SkeletonShape = keyof typeof SHAPES;

const LONG = 1200;
const VERY_LONG = 7000;

/** 0: just started. 1: it takes long. 2: the connection is slow. */
function useWait(): number {
  const [wait, setWait] = useState(0);
  useEffect(() => {
    const timers = [LONG, VERY_LONG].map((ms, i) => setTimeout(() => setWait(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, []);
  return wait;
}

const Title = () => (
  <View style={{ gap: spacing.md, paddingTop: spacing.lg }}>
    <Block width="52%" height={28} />
    <Block width="76%" />
  </View>
);

/**
 * A page that is loading: its own shape, waiting, with a light going there and back over it. When it takes longer the
 * tornado joins it, and on a bad connection it says so. `title`: this page also has its title still to come.
 */
export function LoadingScreen({ shape = 'rows', title }: { shape?: SkeletonShape; title?: boolean }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const inside = useContext(InsideScreen);
  const wait = useWait();
  const small = shape === 'times';
  const page = (
    <View testID="loading-screen" accessible accessibilityRole="progressbar" accessibilityLabel={t(wait > 1 ? 'common.loadingSlow' : 'common.loading')}>
      <View {...DECORATIVE}>
        <Shine style={{ gap: spacing.xxl }}>
          {title || !inside ? <Title /> : null}
          {SHAPES[shape]()}
        </Shine>
        {wait && !small ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: 120, left: 0, right: 0, alignItems: 'center' }}>
            <Pop style={{ alignItems: 'center', backgroundColor: colors.background, borderRadius: radii.xxl, padding: spacing.lg }}>
              <BrandLoader size={92} showLabel label={t(wait > 1 ? 'common.loadingSlow' : 'common.loading')} />
            </Pop>
          </View>
        ) : null}
      </View>
    </View>
  );
  if (inside) return page;
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', paddingHorizontal: layout.screenPadding }}>{page}</View>
    </SafeAreaView>
  );
}

/**
 * On the way from one part of the app to another: the tornado alone, in the middle. On a slow connection the shape of a
 * page comes in behind it, so it does not turn in an empty space.
 */
export function PassingScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const wait = useWait();
  return (
    <View testID="passing-screen" style={{ flex: 1, minHeight: 320, backgroundColor: colors.background, overflow: 'hidden' }}>
      {wait ? (
        <Pop ms={600} style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
          <View {...DECORATIVE}>
            <SafeAreaView edges={['top']} style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', paddingHorizontal: layout.screenPadding }}>
              <Shine style={{ gap: spacing.xxl }}>
                <Title />
                {SHAPES.home()}
              </Shine>
            </SafeAreaView>
          </View>
        </Pop>
      ) : null}
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ alignItems: 'center', padding: spacing.lg, borderRadius: radii.xxl, backgroundColor: colors.background }}>
          <BrandLoader size={132} showLabel={wait > 1} label={t(wait > 1 ? 'common.loadingSlow' : 'common.loading')} />
        </View>
      </View>
    </View>
  );
}
