/**
 * Tabs layout with the DESIGN.md §5 floating pill tab bar:
 * Liquid Glass container (c467) radius 28, inset 12 horizontal / 8 bottom.
 * iOS 26 layout: equal-width tabs, icon + label on every tab, selected tab in a
 * lighter glass capsule tinted gold (dark) / accent (light). Tabs: Home, Chirps, Messages, Orgs, Profile
 * (route dirs stay feed/chirps/messages/chapter/profile for backend parity).
 */

import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { Redirect, Tabs } from "expo-router";
import { Feather } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { requireOptionalNativeModule } from "expo";
import Animated, { interpolate, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useSession } from "@/auth";
import { AppText, Button, EmptyState, LoadingScreen, Screen } from "@/components";
import { TabBarVisibilityProvider, useTabBarVisibility } from "@/nav/TabBarVisibility";
import { cardShadow, metrics, radii, spacing, typography, useAppearance, useTheme, withAlpha } from "@/theme";
import type { Palette } from "@/theme/colors";

type FeatherIconName = ComponentProps<typeof Feather>["name"];

/** Route name → tab label + Feather icon (DESIGN §7: home/radio/message-circle/grid/user). */
const TAB_META: Record<string, { label: string; icon: FeatherIconName }> = {
  feed: { label: "Home", icon: "home" },
  chirps: { label: "Chirps", icon: "radio" },
  messages: { label: "Messages", icon: "message-circle" },
  chapter: { label: "Orgs", icon: "grid" },
  profile: { label: "Profile", icon: "user" },
};

/**
 * c467: the bar's glass comes from one of two NATIVE modules, and an EAS build is
 * a snapshot of the native modules that existed when it was cut (CLAUDE.md, c166).
 * Both libraries resolve their native view when first evaluated and red-screen on
 * render if the binary lacks it, so each is required only once the binary is
 * known to have it. Every build cut before c467 keeps working and gets the
 * near-opaque fallback fill.
 *
 * 1. Apple's own Liquid Glass (iOS 26+): expo-glass-effect's GlassView is the real
 *    UIGlassEffect material - refraction, specular rim and adaptive tint all come
 *    from the OS, so none of the hand-drawn glass below is layered on top of it.
 * 2. iOS < 26 and web: an expo-blur approximation of it. Web has no native side;
 *    expo-blur renders CSS backdrop-filter there.
 * 3. Android: no blur at all. expo-blur's Android default does not blur, it only
 *    tints, and a 5% tint with nothing behind it leaves icons on bare content -
 *    so Android takes the near-opaque fallback fill.
 */
type GlassViewType = typeof import("expo-glass-effect").GlassView;
const LiquidGlassView: GlassViewType | null = (() => {
  if (Platform.OS !== "ios" || requireOptionalNativeModule("ExpoGlassEffect") === null) return null;
  const glassEffect = require("expo-glass-effect") as typeof import("expo-glass-effect");
  return glassEffect.isLiquidGlassAvailable() ? glassEffect.GlassView : null;
})();

type BlurViewType = typeof import("expo-blur").BlurView;
const NativeBlurView: BlurViewType | null =
  LiquidGlassView === null &&
  (Platform.OS === "web" ||
    (Platform.OS === "ios" && requireOptionalNativeModule("ExpoBlurView") !== null))
    ? (require("expo-blur") as typeof import("expo-blur")).BlurView
    : null;

/**
 * Liquid Glass recipe (c467, braul Dec 2: "exactly how Apple does its glassy new
 * look"). Apple's CLEAR glass variant, because braul asked for clear glass first.
 * Because a clear bar lends icons no backing, the ICONS carry legibility: full
 * ink with a soft contrasting halo. Never drop the halo without re-checking icons
 * over a photo - a faint icon over live content is exactly the c310 complaint.
 */
function glassStyle(palette: Palette, accent: string, gold: string) {
  const dark = palette.mode === "dark";
  const real = LiquidGlassView !== null;
  const blurred = NativeBlurView !== null;
  return {
    dark,
    // Real Liquid Glass brings its own tint; the fallback needs a whisper of one
    // when blurred and a near-opaque one when it cannot blur at all.
    fill: real ? "transparent" : withAlpha(palette.surface, blurred ? (dark ? 0.05 : 0.1) : 0.94),
    blurIntensity: 14,
    // Hand-drawn specular rim + top highlight for the fallback only; the OS draws
    // its own on real Liquid Glass.
    edge: real ? "transparent" : dark ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.9)",
    outline: real ? "transparent" : palette.border,
    highlight: dark ? "rgba(255,255,255,0.28)" : "#FFFFFF",
    // iOS 26's selected tab is a lighter glass capsule behind the tinted item.
    lens: dark ? "rgba(255,255,255,0.14)" : "rgba(16,18,35,0.07)",
    // Selected tint: gold on dark glass (high contrast on near-black); the accent
    // on light glass, where gold on clear white glass fails.
    selected: dark ? gold : accent,
    iconShadow: {
      textShadowColor: dark ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.9)",
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    tint: (dark ? "dark" : "light") as "dark" | "light",
  };
}

function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const palette = useTheme();
  const { campusColors } = useAppearance();
  const insets = useSafeAreaInsets();

  const tabBar = useTabBarVisibility();
  const glass = glassStyle(palette, palette.accent, campusColors.secondary);

  // Slides the pill down past its own height plus the bottom inset and fades it,
  // driven by the shared value Screen's scroll handler writes. Kept as a
  // transform+opacity so it never affects layout — content clearance
  // (Screen's useOverlayClearance, theme/index.ts) stays constant whether the
  // bar is shown or hidden.
  const animatedStyle = useAnimatedStyle(() => {
    const shown = tabBar?.visible.value ?? 1;
    return {
      opacity: shown,
      transform: [{ translateY: interpolate(shown, [0, 1], [metrics.tabBarHiddenOffset, 0]) }],
    };
  });

  const tabs = state.routes.map((route, index) => {
    const focused = state.index === index;
    const { options } = descriptors[route.key];
    const meta = TAB_META[route.name] ?? {
      label: options.title ?? route.name,
      icon: "circle" as FeatherIconName,
    };
    // Unselected: full ink on dark glass. On light glass the accent (UNCG navy)
    // is nearly the same value as ink, so the selected tab would only differ by
    // its capsule; inkSecondary (the c310 legibility floor) restores the
    // selected/unselected contrast the way iOS 26's grey-vs-tint does.
    const color = focused ? glass.selected : glass.dark ? palette.ink : palette.inkSecondary;

    const onPress = () => {
      const event = navigation.emit({
        type: "tabPress",
        target: route.key,
        canPreventDefault: true,
      });
      if (!focused && !event.defaultPrevented) {
        navigation.navigate(route.name);
      }
    };

    return (
      <Pressable
        key={route.key}
        accessibilityRole="button"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={meta.label}
        onPress={onPress}
        style={{ flex: 1 }}
      >
        {/* iOS 26 layout: equal-width tabs, icon over a small sentence-case label
            on every tab, and a lighter glass capsule ("lens") behind the
            selected one. Height budget: 4 + 6 + 20 + 2 + 14 + 6 + 4 = 56, inside
            metrics.tabBarBoxHeight (64), so content clearance is unchanged. */}
        <View
          style={{
            alignItems: "center",
            gap: 2,
            paddingVertical: 6,
            marginHorizontal: 2,
            borderRadius: radii.pill,
            backgroundColor: focused ? glass.lens : "transparent",
          }}
        >
          <Feather name={meta.icon} size={typography.title.fontSize} color={color} style={glass.iconShadow} />
          <AppText
            variant="micro"
            numberOfLines={1}
            style={[{ color, textTransform: "none", letterSpacing: 0 }, glass.iconShadow]}
          >
            {meta.label}
          </AppText>
        </View>
      </Pressable>
    );
  });

  const rowStyle = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    borderRadius: radii.tabBar,
    overflow: "hidden" as const,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        {
          position: "absolute",
          left: metrics.tabBarInsetX,
          right: metrics.tabBarInsetX,
          bottom: Math.max(insets.bottom, metrics.tabBarInsetBottom),
          borderRadius: radii.tabBar,
          // Real Liquid Glass draws its own depth; our card shadow under it reads
          // as a solid white card in light mode (seen on the iOS 26 simulator).
          ...(LiquidGlassView ? {} : cardShadow(palette)),
        },
        animatedStyle,
      ]}
    >
      {LiquidGlassView ? (
        <LiquidGlassView
          glassEffectStyle="clear"
          isInteractive
          colorScheme={glass.dark ? "dark" : "light"}
          style={rowStyle}
        >
          {tabs}
        </LiquidGlassView>
      ) : (
        // Fallback glass. Shadow lives on the outer view and clipping on this
        // one: on iOS a view with overflow hidden drops its own shadow.
        <View
          pointerEvents="box-none"
          style={[
            rowStyle,
            { borderWidth: StyleSheet.hairlineWidth, borderColor: glass.dark ? glass.edge : glass.outline },
          ]}
        >
          {NativeBlurView ? (
            <NativeBlurView
              pointerEvents="none"
              intensity={glass.blurIntensity}
              tint={glass.tint}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: glass.fill }]} />
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              left: radii.tabBar,
              right: radii.tabBar,
              height: StyleSheet.hairlineWidth,
              backgroundColor: glass.highlight,
            }}
          />
          {tabs}
        </View>
      )}
    </Animated.View>
  );
}

export default function TabsLayout() {
  // Auth guard: with real Firebase config, the tabs are members-only — an
  // unauthenticated visitor is redirected to sign-in, and a signed-in-but-
  // unregistered one (bootstrap never finished, e.g. app killed mid-onboarding)
  // is sent back to account-type instead of stranding here. A suspended
  // account (c129/c126) is sent to its own screen rather than left to find
  // out the hard way — every tab underneath this guard hits a 403 on its
  // first real request. Demo/mock mode resolves straight to "ready" and never
  // gates. SessionProvider owns the loading timeout, so there's no local
  // fallback needed here.
  const { status, refresh, realtimeStatus, realtimeRetrying, retryRealtime } = useSession();
  const palette = useTheme();
  const insets = useSafeAreaInsets();

  if (status === "loading") return <LoadingScreen />;
  if (status === "recoverable") return (
    <Screen showBack={false}>
      <EmptyState title="Can't load your account" message="You're still signed in. Check your connection and try again."
        actionLabel="Try again" onAction={() => { void refresh(); }} />
    </Screen>
  );
  if (status === "signedOut") return <Redirect href="/sign-in" />;
  if (status === "unregistered") return <Redirect href="/account-type" />;
  if (status === "suspended") return <Redirect href="/suspended" />;
  if (status === "legalRequired") return <Redirect href="/legal-acceptance" />;

  return (
    // Provider sits ABOVE <Tabs> so one visibility value is shared by every tab
    // and every screen pushed inside it — otherwise each stack would animate its
    // own copy of the bar and they'd disagree.
    <TabBarVisibilityProvider>
      <View style={{ flex: 1 }}>
        {realtimeStatus === "paused" ? (
          <View style={{ paddingTop: insets.top, paddingHorizontal: spacing.gutter, backgroundColor: palette.surface }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <AppText variant="caption" tone="secondary">Live updates paused</AppText>
              <Button label={realtimeRetrying ? "Trying again..." : "Retry live updates"} variant="ghost"
                disabled={realtimeRetrying} onPress={() => { void retryRealtime(); }} />
            </View>
          </View>
        ) : null}
      <Tabs
        tabBar={(props) => <FloatingTabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tabs.Screen name="feed" options={{ title: "Home" }} />
        <Tabs.Screen name="chirps" options={{ title: "Chirps" }} />
        <Tabs.Screen name="messages" options={{ title: "Messages" }} />
        <Tabs.Screen name="chapter" options={{ title: "Orgs" }} />
        <Tabs.Screen name="profile" options={{ title: "Profile" }} />
      </Tabs>
      </View>
    </TabBarVisibilityProvider>
  );
}
