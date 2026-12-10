/**
 * Inicio de sesión
 * Permite entrar con email/contraseña, Apple (solo iOS) o Google y redirige al flujo principal tras autenticarse.
 */
import { CTAButton } from "@/components/ui/CTAButton";
import { GroupedField, GroupedFields } from "@/components/ui/GroupedFields";
import { Ionicons } from "@expo/vector-icons";
import {
  GoogleSignin,
  statusCodes,
} from "@react-native-google-signin/google-signin";
import * as AppleAuthentication from "expo-apple-authentication";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useRef, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput as NativeTextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, TextInput, useTheme } from "react-native-paper";
import Animated, {
  FadeInDown,
  FadeInUp,
  useReducedMotion,
} from "react-native-reanimated";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { GrainyGradient } from "@/components/premade/organisms/grainy-gradient";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { useAuth } from "@/hooks";
import { supabase } from "@/lib/supabase";

// En iOS los campos van en una tarjeta agrupada y el botón de Google es de cristal (iOS 26+)
const isIOS = Platform.OS === "ios";
const glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

// Un ID de cliente de iOS mal formado hace que el SDK de Google cierre la app al
// iniciar sesión (no encuentra su esquema de URL), así que se comprueba antes
const googleConfigOk =
  !isIOS ||
  /^[\w-]+\.apps\.googleusercontent\.com$/.test(
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "",
  );

// Amplía la zona táctil de los enlaces de texto hasta el mínimo recomendado
const LINK_HIT_SLOP = { top: 12, bottom: 12, left: 8, right: 8 };

// Los iconos de la izquierda son adorno: el lector de pantalla los salta
const DECORATIVE_ICON = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

export default function LoginScreen() {
  const router = useRouter();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string | string[] }>();
  const theme = useTheme();
  const { signIn, updateProfile } = useAuth();
  const { showSnackbar } = useSnackbar();

  const postLoginPath = Array.isArray(returnTo) ? returnTo[0] : returnTo;
  const navigateAfterLogin = () => {
    if (postLoginPath?.startsWith("/join/")) {
      router.replace(postLoginPath as never);
      return;
    }
    router.replace("/");
  };

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Sign in with Apple solo se ofrece en iOS y si el dispositivo lo admite
  const [appleAvailable, setAppleAvailable] = useState(false);

  const passwordRef = useRef<NativeTextInput>(null);
  const reduceMotion = useReducedMotion();

  React.useEffect(() => {
    try {
      GoogleSignin.configure({
        webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
        scopes: ["email", "profile"],
      });
    } catch {}
  }, []);

  React.useEffect(() => {
    if (!isIOS) return;
    AppleAuthentication.isAvailableAsync()
      .then(setAppleAvailable)
      .catch(() => setAppleAvailable(false));
  }, []);

  const handleGoogleLogin = async () => {
    if (!googleConfigOk) {
      showSnackbar(
        "El inicio de sesión con Google no está disponible ahora mismo",
        "error",
      );
      return;
    }
    try {
      setLoading(true);
      await GoogleSignin.hasPlayServices();
      const userInfo: any = await GoogleSignin.signIn();

      if (userInfo.type === "cancelled") {
        return;
      }

      const idToken = userInfo.data?.idToken || userInfo.idToken;

      if (idToken) {
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token: idToken,
        });
        if (error) throw error;
        navigateAfterLogin();
      } else {
        throw new Error("No token found");
      }
    } catch (error: any) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) {
        return;
      }
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        showSnackbar("Google Play Services no disponible", "error");
      } else {
        showSnackbar(error.message || "Error Google Login", "error");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAppleLogin = async () => {
    try {
      setLoading(true);
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      if (!credential.identityToken) {
        throw new Error("Apple no ha devuelto el token de acceso");
      }

      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: "apple",
        token: credential.identityToken,
      });
      if (error) throw error;

      // Apple solo da el nombre la primera vez que se autoriza la app y no va
      // en el token: se guarda ahora para que el perfil no quede con el correo
      const fullName = credential.fullName
        ? AppleAuthentication.formatFullName(credential.fullName).trim()
        : "";
      if (fullName && !data.user?.user_metadata?.full_name) {
        try {
          await updateProfile({ display_name: fullName });
          await supabase.auth.updateUser({
            data: {
              full_name: fullName,
              given_name: credential.fullName?.givenName ?? undefined,
              family_name: credential.fullName?.familyName ?? undefined,
            },
          });
        } catch {
          // El nombre se puede cambiar luego en el perfil: no bloquea la entrada
        }
      }

      navigateAfterLogin();
    } catch (error: any) {
      if (error?.code === "ERR_REQUEST_CANCELED") {
        return;
      }
      showSnackbar("No se ha podido iniciar sesión con Apple", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      showSnackbar("Por favor ingresa email y contraseña", "error");
      return;
    }

    try {
      setLoading(true);
      await signIn(email.trim(), password);
      navigateAfterLogin();
    } catch (err: any) {
      let friendlyMessage = "Error al iniciar sesión";
      const errorMessage = err?.message || "";
      const errorMsgLower = errorMessage.toLowerCase();

      if (
        errorMsgLower.includes("invalid login credentials") ||
        errorMsgLower.includes("invalid email or password") ||
        errorMsgLower.includes("invalid credentials")
      ) {
        friendlyMessage = "Correo o contraseña incorrectos";
      } else if (errorMsgLower.includes("email not confirmed")) {
        friendlyMessage = "Debes confirmar tu correo antes de iniciar sesión";
      } else if (
        errorMsgLower.includes("user not found") ||
        errorMsgLower.includes("no user with that email")
      ) {
        friendlyMessage = "No existe una cuenta con este correo";
      } else if (
        errorMsgLower.includes("network") ||
        errorMsgLower.includes("fetch")
      ) {
        friendlyMessage = "Error de conexión. Verifica tu internet.";
      } else if (errorMessage) {
        friendlyMessage = errorMessage;
      }

      showSnackbar(friendlyMessage, "error");
    } finally {
      setLoading(false);
    }
  };

  const isFormValid = email.trim().length > 0 && password.length > 0;

  // Lo que comparten los campos de iOS y los de Android
  const emailField = {
    accessibilityLabel: "Correo electrónico",
    value: email,
    onChangeText: setEmail,
    keyboardType: "email-address",
    autoCapitalize: "none",
    autoCorrect: false,
    spellCheck: false,
    autoComplete: "email",
    textContentType: "username",
    returnKeyType: "next",
    submitBehavior: "submit",
    onSubmitEditing: () => passwordRef.current?.focus(),
  } satisfies TextInputProps;

  const passwordField = {
    accessibilityLabel: "Contraseña",
    value: password,
    onChangeText: setPassword,
    autoCapitalize: "none",
    autoCorrect: false,
    autoComplete: "current-password",
    textContentType: "password",
    returnKeyType: "go",
    onSubmitEditing: handleLogin,
  } satisfies TextInputProps;

  // En claro, el verde terciario no llega al contraste mínimo sobre el fondo
  const linkColor = theme.dark
    ? theme.colors.tertiary
    : theme.colors.onPrimaryContainer;

  return (
    <View
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <Animated.View
        entering={FadeInUp.duration(600)}
        style={styles.backgroundContainer}
      >
        <GrainyGradient
          colors={
            theme.dark
              ? ["#121212", "#1E3A34", "#121212", "#121212"]
              : ["#FAFAFA", "#E0F2EF", "#FAFAFA", "#FAFAFA"]
          }
          intensity={0.08}
          speed={1.5}
          animated={!reduceMotion}
        />
      </Animated.View>

      <SafeAreaView style={styles.safeArea} edges={["left", "right"]}>
        <View style={styles.keyboardView}>
          <KeyboardAwareScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            bottomOffset={24}
            showsVerticalScrollIndicator={false}
            bounces={false}
            overScrollMode="never"
          >
            <Animated.View
              entering={FadeInUp.duration(600)}
              style={styles.header}
            >
              <SquircleView
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.logoContainer,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.outlineVariant,
                    borderWidth: 1,
                  },
                ]}
                cornerSmoothing={1}
              >
                <Image
                  source={
                    theme.dark
                      ? require("../../assets/images/logo_light.png")
                      : require("../../assets/images/logo_dark.png")
                  }
                  style={styles.logo}
                  contentFit="contain"
                />
              </SquircleView>
              <Text
                accessibilityRole="header"
                maxFontSizeMultiplier={1.4}
                style={[styles.title, { color: theme.colors.primary }]}
              >
                ¡Hola de nuevo!
              </Text>
              <View
                style={[
                  styles.divider,
                  { backgroundColor: theme.colors.outlineVariant },
                ]}
              />
              <Text
                style={[
                  styles.subtitle,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                Inicia sesión para continuar
              </Text>
            </Animated.View>

            <Animated.View
              entering={FadeInDown.duration(600).delay(200)}
              style={styles.form}
            >
              {isIOS ? (
                <GroupedFields>
                  <GroupedField
                    icon="envelope"
                    placeholder="Correo electrónico"
                    {...emailField}
                  />
                  <GroupedField
                    ref={passwordRef}
                    icon="lock"
                    placeholder="Contraseña"
                    secure
                    {...passwordField}
                  />
                </GroupedFields>
              ) : (
                <>
                  <TextInput
                    label="Correo electrónico"
                    placeholder="tu@email.com"
                    {...emailField}
                    mode="outlined"
                    left={
                      <TextInput.Icon
                        icon="email-outline"
                        {...DECORATIVE_ICON}
                      />
                    }
                    style={styles.input}
                    outlineStyle={{
                      borderColor: theme.colors.outlineVariant,
                      borderRadius: 20,
                      borderWidth: 1,
                    }}
                    contentStyle={styles.inputContent}
                  />

                  <TextInput
                    ref={passwordRef}
                    label="Contraseña"
                    placeholder="••••••••"
                    {...passwordField}
                    secureTextEntry={!showPassword}
                    mode="outlined"
                    left={
                      <TextInput.Icon
                        icon="lock-outline"
                        {...DECORATIVE_ICON}
                      />
                    }
                    right={
                      <TextInput.Icon
                        icon={showPassword ? "eye-off-outline" : "eye-outline"}
                        onPress={() => setShowPassword(!showPassword)}
                        forceTextInputFocus={false}
                        accessibilityLabel={
                          showPassword
                            ? "Ocultar contraseña"
                            : "Mostrar contraseña"
                        }
                      />
                    }
                    style={styles.input}
                    outlineStyle={{
                      borderColor: theme.colors.outlineVariant,
                      borderRadius: 20,
                      borderWidth: 1,
                    }}
                    contentStyle={styles.inputContent}
                  />
                </>
              )}

              <CTAButton
                title="Iniciar Sesión"
                loadingText="Iniciando..."
                onPress={handleLogin}
                disabled={!isFormValid}
                loading={loading}
                style={{ marginTop: 14 }}
              />

              <View style={styles.socialDivider}>
                <View
                  style={[
                    styles.dividerLine,
                    { backgroundColor: theme.colors.outlineVariant },
                  ]}
                />
                <Text
                  style={[
                    styles.socialDividerText,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  o continúa con
                </Text>
                <View
                  style={[
                    styles.dividerLine,
                    { backgroundColor: theme.colors.outlineVariant },
                  ]}
                />
              </View>

              {appleAvailable && (
                <SocialButton
                  icon="logo-apple"
                  label="Continuar con Apple"
                  onPress={handleAppleLogin}
                  disabled={loading}
                />
              )}
              <SocialButton
                icon="logo-google"
                label="Continuar con Google"
                onPress={handleGoogleLogin}
                disabled={loading}
              />

              <Text
                style={[
                  styles.legalText,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                Al continuar aceptas los{" "}
                <Text
                  accessibilityRole="link"
                  onPress={() => router.push("/legal/terminos" as never)}
                  style={[styles.legalLink, { color: theme.colors.primary }]}
                >
                  Términos de uso
                </Text>{" "}
                y la{" "}
                <Text
                  accessibilityRole="link"
                  onPress={() => router.push("/legal/privacidad" as never)}
                  style={[styles.legalLink, { color: theme.colors.primary }]}
                >
                  Política de privacidad
                </Text>
              </Text>
            </Animated.View>

            <Animated.View
              entering={FadeInDown.duration(400).delay(200)}
              style={styles.footer}
              renderToHardwareTextureAndroid={true}
            >
              <Text style={{ color: theme.colors.onSurfaceVariant }}>
                ¿No tienes cuenta?
              </Text>
              <TouchableOpacity
                onPress={() => router.push("/auth/register")}
                accessibilityRole="link"
                hitSlop={LINK_HIT_SLOP}
              >
                <Text style={[styles.registerLink, { color: linkColor }]}>
                  Regístrate
                </Text>
              </TouchableOpacity>
            </Animated.View>
          </KeyboardAwareScrollView>
        </View>
      </SafeAreaView>
    </View>
  );
}

// Botón de acceso con un proveedor: cápsula de cristal en iOS 26+ y opaca en el resto
function SocialButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  const content = (
    <>
      <Ionicons
        name={icon}
        size={20}
        color={theme.colors.onSurface}
        {...DECORATIVE_ICON}
      />
      <Text
        style={[styles.socialButtonText, { color: theme.colors.onSurface }]}
      >
        {label}
      </Text>
    </>
  );

  if (isIOS && glassAvailable) {
    return (
      <GlassView style={styles.socialCapsule} isInteractive>
        <Pressable
          onPress={onPress}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled, busy: disabled }}
          style={styles.socialCapsuleContent}
        >
          {content}
        </Pressable>
      </GlassView>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: disabled }}
      style={({ pressed }) => [
        styles.socialButtonContainer,
        { opacity: disabled ? 0.6 : pressed ? 0.9 : 1 },
      ]}
    >
      <SquircleView
        style={[
          styles.socialButton,
          {
            backgroundColor: theme.colors.surface,
            borderColor: "rgba(255,255,255,0.1)",
            borderWidth: 1,
          },
        ]}
        cornerSmoothing={1}
      >
        <View style={styles.socialButtonContent}>{content}</View>
      </SquircleView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  backgroundContainer: {
    ...StyleSheet.absoluteFill,
  },
  safeArea: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  header: {
    alignItems: "center",
    marginBottom: 24,
  },
  logoContainer: {
    width: 88,
    height: 88,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
    borderRadius: 24,
  },
  logo: {
    width: 50,
    height: 50,
  },
  title: {
    fontFamily: "InstrumentSerif-Italic",
    fontSize: 42,
    letterSpacing: 1,
    textAlign: "center",
    paddingVertical: 5,
  },
  divider: {
    width: "60%",
    height: 1,
    marginTop: 0,
    marginBottom: 0,
  },
  subtitle: {
    fontSize: 16,
    letterSpacing: 0.5,
    textAlign: "center",
    lineHeight: 22,
  },
  form: {
    width: "100%",
  },
  input: {
    marginBottom: 8,
    backgroundColor: "transparent",
  },
  inputContent: {
    fontFamily: "Archivo-Medium",
  },
  ctaContainer: {
    marginTop: 14,
    width: "100%",
  },
  ctaCard: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 20,
    borderColor: "rgba(255,255,255,0.3)",
    borderWidth: 1,
  },
  ctaContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ctaText: {
    fontFamily: "Archivo-Bold",
    fontSize: 18,
    letterSpacing: 0.5,
  },
  ctaIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  socialDivider: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 32,
    marginBottom: 16,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  socialDividerText: {
    paddingHorizontal: 12,
    fontSize: 13,
    fontFamily: "Archivo-Medium",
  },
  socialCapsule: {
    width: "100%",
    height: 52,
    borderRadius: 26,
    marginBottom: 16,
  },
  socialCapsuleContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  socialButtonContainer: {
    width: "100%",
    marginBottom: 16,
  },
  socialButton: {
    paddingVertical: 14,
    borderRadius: 100,
  },
  socialButtonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  socialButtonText: {
    fontFamily: "Archivo-Bold",
    fontSize: 16,
  },
  legalText: {
    fontFamily: "Archivo-Regular",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    paddingHorizontal: 16,
  },
  legalLink: {
    fontFamily: "Archivo-SemiBold",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 20,
  },
  registerLink: {
    fontFamily: "Archivo-Bold",
    fontSize: 15,
  },
});
