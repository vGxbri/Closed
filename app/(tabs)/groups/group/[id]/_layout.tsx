/**
 * Pestañas del grupo
 * Barra inferior con inicio, mensajes y perfil del grupo privado.
 */
import { Ionicons } from "@expo/vector-icons";
import { BottomTabBarProps } from "expo-router/js-tabs";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { Platform, Pressable, StyleSheet, View, ViewStyle } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { useTheme } from "react-native-paper";
import Animated, {
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { t } from "@/lib/i18n";

type AnimatedIconProps = {
  focused: boolean;
  iconName: any;
  color: string;
  theme: any;
};

function AnimatedTabIcon({
  focused,
  iconName,
  color,
  theme,
}: AnimatedIconProps) {
  const animatedBgStyle = useAnimatedStyle(() => {
    return {
      opacity: withTiming(focused ? 1 : 0, { duration: 100 }),
      transform: [{ scaleX: withTiming(focused ? 1 : 0.4, { duration: 100 }) }],
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      borderRadius: 100,
      backgroundColor: `${theme.colors.primaryContainer}`,
      borderWidth: 1,
      borderColor: `${theme.colors.primary}90`,
    };
  }, [focused, theme]);

  return (
    <View
      style={{
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 28,
        paddingVertical: 10,
      }}
    >
      <Animated.View style={animatedBgStyle} collapsable={false} />
      <Ionicons name={iconName} size={24} color={color} />
    </View>
  );
}

function FloatingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
}: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  const bottomMargin = insets.bottom > 0 ? insets.bottom + 12 : 36;
  const gradientHeight = bottomMargin + 64 + 60;

  const currentRoute = state.routes[state.index];
  const currentOptions = descriptors[currentRoute.key].options;
  const isHidden =
    (StyleSheet.flatten(currentOptions.tabBarStyle) as ViewStyle)?.display ===
    "none";

  if (isHidden) return null;

  const isMessagesScreen = currentRoute.name === "messages";

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {!isMessagesScreen && (
        <View
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: gradientHeight,
          }}
          pointerEvents="none"
        >
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
                <Stop
                  offset="0"
                  stopColor={theme.colors.background}
                  stopOpacity="0"
                />
                <Stop
                  offset="0.4"
                  stopColor={theme.colors.background}
                  stopOpacity="0.7"
                />
                <Stop
                  offset="1"
                  stopColor={theme.colors.background}
                  stopOpacity="1"
                />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#grad)" />
          </Svg>
        </View>
      )}

      <SquircleView
        style={[
          styles.tabBarContainer,
          {
            bottom: bottomMargin,
            backgroundColor: theme.colors.surface,
          },
        ]}
        cornerSmoothing={1}
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];

          if (!options.tabBarIcon) return null;

          const isFocused = state.index === index;
          const color = theme.colors.onSurface;

          const onPress = () => {
            const event = emitter.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: "tabLongPress",
              target: route.key,
            });
          };

          const icon = options.tabBarIcon?.({
            focused: isFocused,
            color,
            size: 24,
          });

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.tabItem}
            >
              {icon}
            </Pressable>
          );
        })}
      </SquircleView>
    </View>
  );
}

const styles = StyleSheet.create({
  tabBarContainer: {
    position: "absolute",
    flexDirection: "row",
    marginHorizontal: 16,
    left: 0,
    right: 0,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "space-evenly",
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
  },
});

// En iOS se usa la barra de pestañas del sistema (Liquid Glass en iOS 26+).
// Las pantallas gestionan sus propios márgenes con el área segura.
function NativeGroupTabs() {
  const theme = useTheme();

  return (
    <NativeTabs tintColor={theme.colors.primary}>
      <NativeTabs.Trigger
        name="index"
        accessibilityLabel={t("tabs.feed")}
        disableAutomaticContentInsets
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: "house", selected: "house.fill" }}
        />
        <NativeTabs.Trigger.Label hidden>
          {t("tabs.feed")}
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="messages"
        accessibilityLabel={t("tabs.messages")}
        disableAutomaticContentInsets
      >
        <NativeTabs.Trigger.Icon
          sf={{
            default: "bubble.left.and.bubble.right",
            selected: "bubble.left.and.bubble.right.fill",
          }}
        />
        <NativeTabs.Trigger.Label hidden>
          {t("tabs.messages")}
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="profile"
        accessibilityLabel={t("tabs.profile")}
        disableAutomaticContentInsets
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: "person", selected: "person.fill" }}
        />
        <NativeTabs.Trigger.Label hidden>
          {t("tabs.profile")}
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

export default function GroupTabLayout() {
  const theme = useTheme();

  if (Platform.OS === "ios") return <NativeGroupTabs />;

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        tabBarShowLabel: false,
        animation: "fade",
        tabBarHideOnKeyboard: true,
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabs.feed"),
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon
              focused={focused}
              iconName={focused ? "home" : "home-outline"}
              // Nuestra barra siempre pasa un color de tema en texto
              color={color as string}
              theme={theme}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: t("tabs.messages"),
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon
              focused={focused}
              iconName={focused ? "chatbubbles" : "chatbubbles-outline"}
              // Nuestra barra siempre pasa un color de tema en texto
              color={color as string}
              theme={theme}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tabs.profile"),
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon
              focused={focused}
              iconName={focused ? "person" : "person-outline"}
              // Nuestra barra siempre pasa un color de tema en texto
              color={color as string}
              theme={theme}
            />
          ),
        }}
      />
    </Tabs>
  );
}
