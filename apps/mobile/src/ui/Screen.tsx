import { layout, spacing, walls } from '@ghayarly/tokens';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useContext, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOnline } from '@/lib/network';
import { useI18n } from '@/providers/i18n';
import { useTheme, WallTheme } from '@/providers/theme';
import { InsideTabs, useBottomInset } from './bottomInset';
import { Wall, Wordmark } from './brand';
import { DemoBanner } from './DemoBanner';
import { Icon } from './Icon';
import { InsideScreen } from './insideScreen';
import { useRise, ViewportContext, type Viewport } from './motion';
import { Notice } from './Notice';
import { PressableScale } from './Pressable';
import { Text } from './Text';

type ScreenProps = {
  children: ReactNode;
  scroll?: boolean;
  /** Content of the role's wall at the top (home screens). It scrolls with the page; the system bar keeps its colour. */
  wall?: ReactNode;
  wallStyle?: StyleProp<ViewStyle>;
  /** `corner`: the gauze stays in the far corner, for a wall with a portrait and more text. */
  wallSweep?: 'corner';
  header?: ReactNode;
  footer?: ReactNode;
  /** Why the footer's action failed. Shown right above it, so it is in view wherever the page is scrolled. */
  error?: string | null;
  errorTestID?: string;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

/** Page container: safe areas, ivory background, centred max-width column on large screens. */
export function Screen({ children, scroll = true, wall, wallStyle, wallSweep, header, footer, error, errorTestID, refreshing, onRefresh, contentStyle, testID }: ScreenProps) {
  const { colors, role, base } = useTheme();
  const focused = useIsFocused();
  const online = useOnline();
  const material = wall ? walls[role][base] : null;
  const insideTabs = useContext(InsideTabs);
  const bottomInset = useBottomInset();
  const bottom = insideTabs ? 0 : bottomInset;
  // How far down the window this screen starts (the offline banner pushes it), for the keyboard sum.
  const root = useRef<View>(null);
  const [top, setTop] = useState(0);
  const hasFooter = Boolean(footer || error);
  // The moving pictures on this page wait until they are scrolled into view.
  const [looking] = useState(() => new Set<() => void>());
  const [viewport] = useState<Viewport>(() => ({
    watch: (look) => {
      looking.add(look);
      return () => looking.delete(look);
    },
  }));
  const content = (
    // Without page scrolling the content takes the remaining height, so an inner list (e.g. a chat)
    // scrolls within it instead of running under the footer.
    <View style={[{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', paddingHorizontal: layout.screenPadding, gap: spacing.xl, paddingTop: wall ? spacing.xxl : 0, paddingBottom: (scroll ? spacing['4xl'] : 0) + (hasFooter ? 0 : bottom) }, scroll ? null : { flex: 1, minHeight: 0 }, contentStyle]}>
      <InsideScreen.Provider value>{children}</InsideScreen.Provider>
    </View>
  );
  return (
    <SafeAreaView
      ref={root}
      testID={testID}
      edges={['top']}
      onLayout={() => root.current?.measureInWindow((_x, y) => setTop(y))}
      style={{ flex: 1, backgroundColor: material?.base ?? colors.background }}
    >
      {material && material.ink !== 'page' && focused && online ? <StatusBar style={material.ink === 'hero' ? 'light' : 'dark'} /> : null}
      {/* Android too: edge to edge, the system no longer shrinks the window for the keyboard. */}
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior="padding" keyboardVerticalOffset={top}>
        {material ? (
          <WallTheme>
            <DemoBanner background={material.base} />
          </WallTheme>
        ) : (
          <DemoBanner />
        )}
        {header ? <View style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', paddingHorizontal: layout.screenPadding }}>{header}</View> : null}
        {scroll ? (
          <ScrollView
            // In a browser the page can be scrolled from the keyboard, also when nothing on it can be pressed.
            {...(Platform.OS === 'web' ? { tabIndex: 0 as const } : {})}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingTop: wall ? 0 : spacing.sm }}
            onScroll={() => looking.forEach((look) => look())}
            scrollEventThrottle={80}
            refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}
          >
            {wall ? <Wall style={wallStyle} sweep={wallSweep}>{wall}</Wall> : null}
            <ViewportContext.Provider value={viewport}>{content}</ViewportContext.Provider>
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>{content}</View>
        )}
        {hasFooter ? (
          <View style={{ borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.backgroundElevated }}>
            <View style={{ width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', padding: layout.screenPadding, paddingBottom: layout.screenPadding + bottom, gap: spacing.md }}>
              {error ? <Notice tone="danger" body={error} testID={errorTestID} /> : null}
              {footer}
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** `brand`: shows the official wordmark above the title (entry screens: sign in, sign up). */
type HeaderProps = { title: string; subtitle?: string; back?: boolean; right?: ReactNode; large?: boolean; eyebrow?: string; brand?: boolean };

export function BackButton() {
  const router = useRouter();
  const { t } = useI18n();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      testID="header-back"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={{ width: 44, height: 44, flexShrink: 0, justifyContent: 'center' }}
    >
      {/* The arrow has empty room around it: pulled to the edge, it lines up with the title below. */}
      <View style={{ width: 26, marginStart: -8 }}>
        <Icon name="chevron-left" size={26} />
      </View>
    </PressableScale>
  );
}

export function Header({ title, subtitle, back, right, large = true, eyebrow, brand }: HeaderProps) {
  const rise = useRise();
  return (
    <View style={{ paddingTop: spacing.md, paddingBottom: spacing.md, gap: spacing.md }}>
      {back ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <BackButton />
          {right ?? <View />}
        </View>
      ) : null}
      {brand ? <Wordmark width={148} /> : null}
      <Animated.View style={[{ gap: spacing.xs }, rise]}>
        {eyebrow ? (
          <Text variant="footnote" color="textTertiary">
            {eyebrow}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
          <Text variant={large ? 'title1' : 'title2'} accessibilityRole="header" style={{ flexShrink: 1 }}>
            {title}
          </Text>
          {back ? null : right}
        </View>
        {subtitle ? (
          <Text variant="callout" color="textSecondary">
            {subtitle}
          </Text>
        ) : null}
      </Animated.View>
    </View>
  );
}

export function Section({ title, action, children, testID }: { title?: string; action?: ReactNode; children: ReactNode; testID?: string }) {
  return (
    <Animated.View style={[{ gap: spacing.md }, useRise()]} testID={testID}>
      {title || action ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {title ? (
            <Text variant="title3" accessibilityRole="header" style={{ flexShrink: 1 }}>
              {title}
            </Text>
          ) : (
            <View />
          )}
          {action}
        </View>
      ) : null}
      {children}
    </Animated.View>
  );
}
