# Closed

App de grupos de amigos hecha con Expo Router y React Native. Responde siempre en español.

## Entorno

- Expo SDK 58, React Native 0.88, expo-router 58, Reanimated 4.7, Gesture Handler 3, TypeScript 6, pnpm, Supabase. Se compila con Xcode 27 (SDK de iOS 27, obligatorio en App Store Connect desde abril de 2027).
- expo-router 58 no usa `@react-navigation`: se importa de `expo-router/react-navigation`, `expo-router/js-tabs` y `expo-router/native-tabs`.
- React Native 0.88: las refs se tipan con los tipos de instancia (`TextInputInstance`, `ScrollViewInstance`, `HostInstance` para `View`), no con el componente.
- Se desarrolla en Windows, sin Mac y con Apple ID gratuito. Dispositivo de pruebas: iPhone 15 Pro, iOS 27, modo oscuro. Android está sin probar desde la subida de SDK y los rediseños.
- Build de iOS: `.github/workflows/ios-dev-build.yml` genera un `.ipa` de dev client sin firmar que se instala con SideStore. Se lanza a mano o al tocar el workflow, `app.json` o `pnpm-lock.yaml`.
- Cambiar dependencias nativas o `app.json` exige recompilar y reinstalar; los cambios solo de JS llegan por Fast Refresh.
- No hay `gh` CLI: las ejecuciones de Actions se consultan por la API pública de GitHub (repo `vGxbri/Closed`).
- Web pública (soporte, términos y privacidad para App Store Connect): `docs/`, servida por GitHub Pages en `https://vgxbri.github.io/Closed/`. El HTML se genera desde `constants/legal.ts` con `node scripts/build-legal-site.mjs`: tras cambiar los textos legales, regenerarla.

## Flujo de trabajo

1. Cada cambio va en una rama propia creada desde `main`.
2. Gabriel prueba en el iPhone con Fast Refresh. No se hace commit hasta que lo pide ("haz commit y fusiona").
3. Entonces: commits lógicos en español, fast-forward de `main`, push y borrar la rama.

Antes de dar un cambio por terminado:

```bash
npx prettier@3 --end-of-line auto --write <archivos>
npx tsc --noEmit
npx expo lint <archivos>
npx expo export --platform ios --platform android --output-dir <carpeta temporal>
```

`tsc` tiene 4 errores conocidos en `circle-loader` y el lint arrastra errores antiguos (`set-state-in-effect`, mutaciones de `.value` de Reanimated). No se tocan salvo que se pida.

Los archivos usan CRLF.

## Lenguaje de diseño

iOS primero; Android se mejora donde ayude. Accesibilidad en todo: roles, etiquetas, un único encabezado por título, áreas táctiles de 44 px.

- Verde de marca `#2A8A70`. Tipografía Archivo (`Archivo-Bold/SemiBold/Medium/Regular`) y acentos en `InstrumentSerif-Italic`.
- Tarjetas con `SquircleView`, radio 22–24, borde fino `outlineVariant` sobre `surface`.
- Listas en bloques agrupados, con separadores que empiezan después del icono o avatar. Los roles van como texto gris, no como pastillas de color.
- Fichas tintadas con `${color}1F`. Botones en cápsula. Relleno neutro: `theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)"`.
- Widgets: tarjeta neutra, icono grande translúcido y girado de fondo en el color del widget, contenido real encima (`components/widgets/visuals.tsx`).
- El desenfoque de fondo de diálogos y hojas se queda: gusta tal como está.
- Al rediseñar, conservar lo que ya funciona y listar siempre lo que se quita.

### Liquid Glass

- `GlassView` de `expo-glass-effect`, siempre tras `isLiquidGlassAvailable() && isGlassEffectAPIAvailable()`, con alternativa opaca.
- Cristal para controles y barras, no para tarjetas de contenido.
- Nunca animar la opacidad de un `GlassView` ni de sus padres: animar `transform` y desvanecer solo el contenido interior.
- El `Pressable` va dentro del `GlassView` interactivo.

## Trampas de iOS ya resueltas

- **Cabecera en modales**: la visibilidad de la cabecera se fija en el layout. Cambiarla desde la pantalla con `<Stack.Screen options={{ headerShown: false }} />` provoca un bucle de remontado en pantallas `presentation: "modal"`.
- **Capas sobre modales nativos**: diálogos, avisos y hojas se montan en `FullWindowOverlay` de `react-native-screens`; si no, quedan debajo del modal.
- **expo-image**: recarga la imagen en cada cambio de props. No aplicarle estilos animados; envolverla en `Animated.View`.
- **Teclado**: se gestiona con `react-native-keyboard-controller` (`KeyboardProvider` en el layout raíz), igual en iOS y Android. Pie fijo con el botón principal: `components/ui/KeyboardFooter`. Formularios con scroll: `KeyboardAwareScrollView` con `bottomOffset`. Animaciones propias: `useReanimatedKeyboardAnimation` (la altura llega en negativo). No usar el `KeyboardAvoidingView` de React Native (calcula mal si no está en lo alto de la ventana) ni `keyboardDismissMode="on-drag"`.
- **Borde discontinuo** en `SquircleView`: no se dibuja.
- **`Intl.NumberFormat.formatToParts`**: Hermes no lo implementa en iOS y cierra la app al llamarlo, sin error de JS (en Android sí funciona). Usar `format` y mirar el texto, como en `lib/format.ts`.

## Componentes compartidos

En `components/ui/`: `CircleButton`, `FloatingTopBar`, `StepTitle`, `GroupCover`, `StatusView`, `GroupedFields`, `CTAButton`, `ConfirmDialog`, `SnackbarContext`, `BottomSheetModal`, `OptionsMenu`, `KeyboardDismissButton`, `KeyboardFooter`, `SegmentedControl`, `UserAvatar`. Reutilizarlos antes de crear otros.

Los nombres de miembro son distintos en cada grupo: usar `getMemberDisplayName` de `lib/memberProfile`.

## Carga de datos

- Pintar lo último conocido y refrescar por detrás: `useCachedState` / `readCache` de `lib/queryCache` (caché en memoria, se vacía al cerrar sesión). El esqueleto solo sale si no hay nada guardado; nunca volver a poner `isLoading` a `true` al refrescar.
- Refresco al volver a una pantalla: `hooks/useRefreshOnFocus` (salta el primer foco, que ya cubre la carga inicial).
- Tiempo real: crear canales con `realtimeChannel` de `lib/realtime`. Con `supabase.channel` y un nombre fijo, salir y volver rápido reutiliza el canal que se está cerrando y la suscripción se queda muerta.
- Las pestañas del grupo leen el id con `hooks/useGroupRouteId`: los parámetros globales cambian al abrir encima una pantalla con otro `id` (un premio).

## Pendiente

- Eliminar cuenta desde la app (requisito 5.1.1 del App Store).
- Iniciar sesión con Apple: necesita cuenta de desarrollador de pago.
- Probar Android.
- Pantallas internas del grupo aún con el diseño antiguo (`createExpense` y otras).
