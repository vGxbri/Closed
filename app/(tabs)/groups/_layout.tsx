/**
 * Stack del módulo de grupos
 * Define la navegación entre lista de grupos, detalle, premios y pantallas modales del grupo.
 */
import { Stack } from "expo-router";
import { useTheme } from "react-native-paper";

export default function GroupsStackLayout() {
  const theme = useTheme();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
        headerTitleStyle: { fontWeight: "700", fontSize: 20 },
        headerShadowVisible: true,
        animation: "default",
        gestureEnabled: true,
        contentStyle: { backgroundColor: theme.colors.background },
      }}
    >
      {/* En los modales la cabecera se fija aquí: ocultarla desde la propia pantalla
          hace que iOS la remonte una y otra vez */}
      <Stack.Screen
        name="index"
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen name="group/[id]" options={{ headerShown: false }} />
      <Stack.Screen
        name="group/widgets"
        options={{ headerShown: false, presentation: "modal" }}
      />
      <Stack.Screen name="group/settings" options={{ headerShown: false }} />
      <Stack.Screen name="group/gallery" options={{ headerShown: false }} />
      <Stack.Screen
        name="group/sharedExpenses"
        options={{ headerShown: false }}
      />
      <Stack.Screen name="group/awards" options={{ headerShown: false }} />
      <Stack.Screen
        name="group/createExpense"
        options={{ headerShown: false, presentation: "modal" }}
      />
      <Stack.Screen name="group/flashback" options={{ headerShown: false }} />
      <Stack.Screen
        name="group/flashbackCamera"
        options={{ headerShown: false, animation: "fade" }}
      />
      <Stack.Screen
        name="group/flashbackParty"
        options={{ headerShown: false }}
      />
      <Stack.Screen name="group/calendar" options={{ headerShown: false }} />
      <Stack.Screen name="group/eventDetail" options={{ headerShown: false }} />
      <Stack.Screen
        name="group/createEvent"
        options={{ headerShown: false, presentation: "modal" }}
      />
      <Stack.Screen name="group/bloc" options={{ headerShown: false }} />
      <Stack.Screen name="group/noteEditor" options={{ headerShown: false }} />
      <Stack.Screen name="group/bucketList" options={{ headerShown: false }} />
      <Stack.Screen
        name="group/createBucketItem"
        options={{ headerShown: false, presentation: "modal" }}
      />
    </Stack>
  );
}
