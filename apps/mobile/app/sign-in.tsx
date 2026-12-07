import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useTimeout } from "@rakazo/chat-ui/hooks";
import type { SignInProvider } from "@rakazo/contracts";
import { signInProviders } from "@rakazo/contracts";
import {
  credentialIssue,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_RULES,
  suggestEmailCorrection,
} from "@rakazo/core";
import { fetchFresh } from "@rakazo/core/query";
import { botColors } from "@rakazo/ui-tokens";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useContext, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  I18nManager,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { SparkMorphAvatar } from "../components/bots/spark-morph-avatar";
import { NativeActionButton } from "../components/native/native-action-button";
import { NativeProviderButton } from "../components/native/native-provider-button";
import { NativeSymbol } from "../components/native/native-symbol";
import { SocialSignInButtons } from "../components/settings/social-sign-in-buttons";
import { currentApiBase } from "../lib/api/api";
import { displayApiHost, usesCustomApiBase } from "../lib/api/endpoint";
import { settledSessionToken } from "../lib/api/session";
import { credentialIssueText, errorText } from "../lib/api/user-error";
import type { PasswordResetCapabilities } from "../lib/auth/api-auth";
import {
  checkPasswordResetCode,
  EmailVerificationRequired,
  passwordResetCapabilities,
  requestPasswordReset,
  resetPasswordWithCode,
  sendEmailVerificationCode,
  sendPasswordResetCode,
  sendSignInCode,
  signIn,
  signInWithCode,
  signUp,
  verifyEmailCode,
} from "../lib/auth/api-auth";
import { signInWithApple } from "../lib/auth/apple-sign-in";
import type { AuthMode } from "../lib/auth/auth-routing";
import { initialAuthMode } from "../lib/auth/auth-routing";
import { passkeysAvailable, signInWithPasskey } from "../lib/auth/passkey";
import type { SignInField } from "../lib/auth/sign-in-gaze";
import { signInGaze } from "../lib/auth/sign-in-gaze";
import { continueWithSso } from "../lib/auth/sso";
import { CallKeyboardContext } from "../lib/calls/call-keyboard-context";
import { hasIncomingShare } from "../lib/composer/incoming-share";
import { FORM_COLUMN_WIDTH } from "../lib/layout/adaptive-layout";
import { useMobileTokens } from "../lib/native/native";
import { loadOnboardingDraft } from "../lib/onboarding/onboarding-draft";
import { hrefAfterAuth } from "../lib/onboarding/onboarding-gate";
import { queryClient, rpcQuery } from "../lib/query/query";
import { showSignupSurvey, sparkProductEnabled } from "../lib/spark/product";
import { confirmUnsentSendLoss } from "../lib/thread/send/unsent-send-warning";

const CODE_LENGTH = 6;
const SPARK_APPLE = { id: "apple", name: "Apple" } as const satisfies SignInProvider;

export default function SignIn() {
  const call = useContext(CallKeyboardContext);
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const spark = sparkProductEnabled();
  const router = useRouter();
  const { mode: requestedMode } = useLocalSearchParams<{ mode?: string | string[] }>();
  const [mode, setMode] = useState<AuthMode>(() => initialAuthMode(requestedMode));
  const [name, setName] = useState("");
  const [agentColor, setAgentColor] = useState<string>(botColors[4]);
  const [email, setEmail] = useState("");
  const [emailBlurred, setEmailBlurred] = useState(false);
  const [warnedEmail, setWarnedEmail] = useState<string | null>(null);
  const emailSuggestion = mode === "up" ? suggestEmailCorrection(email) : null;
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [focused, setFocused] = useState<SignInField | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [apiBase, setApiBase] = useState(() => currentApiBase());
  const [reset, setReset] = useState<PasswordResetCapabilities | null>(null);
  const [capabilityError, setCapabilityError] = useState(false);
  const [capabilityAttempt, setCapabilityAttempt] = useState(0);
  const [resetSent, setResetSent] = useState(false);
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [verifyAccount, setVerifyAccount] = useState(false);
  const [resetWithCode, setResetWithCode] = useState(false);
  const [resetOtp, setResetOtp] = useState<string | null>(null);
  const [nextPassword, setNextPassword] = useState("");
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [emailStep, setEmailStep] = useState(false);
  useTimeout(
    () => setResendAt(null),
    resendAt === null ? null : Math.max(0, resendAt - Date.now()),
    resendAt,
  );
  const [passkeys, setPasskeys] = useState(false);

  useEffect(() => {
    setPasswordVisible(false);
  }, [mode, apiBase]);

  useEffect(() => {
    setEmailStep(false);
  }, [apiBase]);

  // The name and agent color chosen during onboarding carry into the sign-up form.
  useEffect(() => {
    if (!spark) return;
    let active = true;
    void loadOnboardingDraft().then((draft) => {
      if (!active || !draft) return;
      const saved = draft.answers.name.trim();
      if (saved) setName((current) => current || saved);
      setAgentColor(draft.color);
    });
    return () => {
      active = false;
    };
  }, [spark]);

  useFocusEffect(
    useCallback(() => {
      setApiBase(currentApiBase());
    }, []),
  );

  // A switch on the Server screen can bring back a session kept for the server chosen.
  useEffect(() => {
    let active = true;
    void settledSessionToken().then((token) => {
      if (!active) return;
      setHasSession(Boolean(token));
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [apiBase]);

  useEffect(() => {
    let active = true;
    setReset(null);
    setCapabilityError(false);
    // A code belongs to the server that sent it.
    setCodeSent(false);
    setCode("");
    setVerifyAccount(false);
    setResetWithCode(false);
    setResetOtp(null);
    setNextPassword("");
    setResendAt(null);
    void passwordResetCapabilities()
      .then((capabilities) => {
        if (active) setReset(capabilities);
      })
      .catch(() => {
        if (active) setCapabilityError(true);
      });
    return () => {
      active = false;
    };
  }, [apiBase, capabilityAttempt]);

  useEffect(() => {
    let active = true;
    setPasskeys(false);
    void passkeysAvailable(reset).then((available) => {
      if (active) setPasskeys(available);
    });
    return () => {
      active = false;
    };
  }, [reset]);

  useEffect(() => {
    if (resetSent || codeSent) AccessibilityInfo.announceForAccessibility(t`Check your email`);
  }, [resetSent, codeSent, t]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: tokens.background,
          justifyContent: "center",
          padding: 24,
        }}
      >
        <ActivityIndicator color={tokens.mutedForeground} accessibilityLabel={t`Loading…`} />
      </View>
    );
  }
  if (hasSession) return <Redirect href={hasIncomingShare() ? "/share" : "/"} />;

  const providers = reset ? signInProviders(reset) : [];
  // A SparkAI account always gets a password: sign-up never falls back to an emailed code.
  const passwordNeeded = spark && mode === "up";
  const codeFlow = Boolean(
    reset?.passwordAuth && reset.emailCode && mode !== "forgot" && !passwordNeeded,
  );
  // A blank password asks for an emailed code, so code-only accounts need no toggle.
  const usingCode = codeFlow && (codeSent || !password);
  const codeStep = codeSent && (codeFlow || verifyAccount || (resetWithCode && !resetOtp));
  const chooser = Boolean(
    reset?.passwordAuth && providers.length > 0 && !emailStep && mode !== "forgot" && !codeStep,
  );
  const presented = Boolean(
    reset?.passwordAuth && providers.length > 0 && mode !== "forgot" && !codeStep && !resetSent,
  );

  async function submit(enteredCode = code) {
    if (pending || !reset?.passwordAuth) return;
    const issue = credentialIssue({
      email,
      password: mode === "forgot" || usingCode ? undefined : password,
    });
    if (issue) {
      setError(credentialIssueText(issue));
      return;
    }
    if (passwordNeeded && !verifyAccount && password.length < MIN_PASSWORD_LENGTH) {
      const min = MIN_PASSWORD_LENGTH;
      setError(t`Use at least ${min} characters for your password`);
      return;
    }
    if (emailSuggestion && warnedEmail !== email) {
      setWarnedEmail(email);
      setEmailBlurred(true);
      AccessibilityInfo.announceForAccessibility(
        t`Did you mean ${ph({ email: emailSuggestion })}?`,
      );
      return;
    }
    // An unfinished code would spend one of the code's three attempts.
    if (codeStep && enteredCode.length !== CODE_LENGTH) return;
    setPending(true);
    setError(null);
    try {
      if (mode === "forgot") {
        if (!reset?.passwordReset || !reset.resetUrl) {
          throw new Error(t`Password recovery is not configured for this server`);
        }
        if (spark) {
          if (!resetOtp) {
            await sendPasswordResetCode(email.trim());
            setCode("");
            setCodeSent(true);
            setResetWithCode(true);
            setResendAt(Date.now() + 60_000);
            return;
          }
          if (!(await confirmUnsentSendLoss("sign-in"))) return;
          await resetPasswordWithCode(email.trim(), resetOtp, nextPassword);
          await openApp();
          return;
        }
        await requestPasswordReset(email.trim(), reset.resetUrl);
        setResetSent(true);
        return;
      }
      if (usingCode && !codeSent) {
        const sentFrom = apiBase;
        await sendSignInCode(email.trim());
        if (currentApiBase() !== sentFrom) return;
        setCode("");
        setCodeSent(true);
        return;
      }
      // Everything past this point saves new credentials, which deletes the unsent
      // queue a server-rejected session kept; ask first, like a sign-out does.
      if (!(await confirmUnsentSendLoss("sign-in"))) return;
      if (verifyAccount) {
        await verifyEmailCode(email.trim(), enteredCode);
      } else if (usingCode) {
        const trimmedEmail = email.trim();
        await signInWithCode(
          trimmedEmail,
          enteredCode,
          // Only used when this creates the account.
          mode === "up" ? name.trim() || trimmedEmail.split("@")[0] || "User" : undefined,
        );
      } else if (mode === "up") {
        const trimmedEmail = email.trim();
        const result = await signUp(
          trimmedEmail,
          password,
          name.trim() || trimmedEmail.split("@")[0] || "User",
        );
        if (result.verificationRequired) {
          beginEmailVerification();
          return;
        }
      } else {
        await signIn(email.trim(), password);
      }
      await openApp();
    } catch (err) {
      if (err instanceof EmailVerificationRequired) {
        beginEmailVerification();
        return;
      }
      setError(errorText(err, t`Could not continue`));
    } finally {
      setPending(false);
    }
  }

  async function confirmResetCode(digits: string) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await checkPasswordResetCode(email.trim(), digits);
      setResetOtp(digits);
    } catch (err) {
      setCode("");
      setError(errorText(err, t`Could not continue`));
    } finally {
      setPending(false);
    }
  }

  function continueWithCode() {
    return resetWithCode ? confirmResetCode(code) : submit();
  }

  function beginEmailVerification() {
    setCode("");
    setError(null);
    setCodeSent(true);
    setVerifyAccount(true);
    setResendAt(Date.now() + 60_000);
  }

  async function resendVerification() {
    if (pending || resendAt !== null) return;
    setPending(true);
    setError(null);
    try {
      if (resetWithCode) {
        await sendPasswordResetCode(email.trim());
        setResetOtp(null);
        setCode("");
        setNextPassword("");
        setCodeSent(true);
      } else await sendEmailVerificationCode(email.trim());
      setResendAt(Date.now() + 60_000);
    } catch (err) {
      setError(errorText(err, t`Could not continue`));
      setResendAt(Date.now() + 60_000);
    } finally {
      setPending(false);
    }
  }

  // Any sign-in can create the account (a code, SSO), so ask the server rather than the form.
  async function openApp() {
    if (hasIncomingShare()) return router.replace("/share");
    const me = await fetchFresh(queryClient, rpcQuery("me")).catch(() => null);
    const draft = sparkProductEnabled() ? await loadOnboardingDraft() : null;
    if (draft) {
      router.replace(hrefAfterAuth({ spark: true, hasDraft: true }));
      return;
    }
    router.replace(showSignupSurvey() && me?.needsSignupSurvey ? "/signup-survey" : "/");
  }

  function startProvider(provider: (typeof providers)[number]) {
    return externalSignIn(() => continueWithSso("sign-in", provider.id));
  }

  async function externalSignIn(run: () => Promise<boolean>) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      // External sign-ins save credentials too, so the kept queue gets the same question;
      // pending is already set, so the wait for the queue check cannot double-open it.
      if (!(await confirmUnsentSendLoss("sign-in"))) return;
      if (await run()) await openApp();
    } catch (err) {
      setError(errorText(err, t`Could not continue`));
    } finally {
      setPending(false);
    }
  }

  const custom = usesCustomApiBase(apiBase);
  const offerApple =
    spark && Platform.OS === "ios" && !providers.some((provider) => provider.id === "apple");
  const appleButton = offerApple ? (
    <NativeProviderButton
      provider={SPARK_APPLE}
      disabled={pending}
      dark={false}
      fill
      onPress={() => void externalSignIn(signInWithApple)}
    >
      <NativeActionButton
        label={t`Continue with Apple`}
        disabled={pending}
        onPress={() => void externalSignIn(signInWithApple)}
      />
    </NativeProviderButton>
  ) : null;
  const typed = { name, email, password }[focused ?? "name"].length;
  const watching = signInGaze(focused, typed, passwordVisible, I18nManager.isRTL);
  const leaveField = (field: SignInField) =>
    setFocused((current) => (current === field ? null : current));
  // Inside the card, fields take the page color: the muted fill matches the card.
  const fieldBackground = presented ? tokens.background : tokens.muted;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: tokens.background }}>
      <KeyboardAvoidingView
        enabled={!call}
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={{ flex: 1 }}>
            <ScrollView
              contentContainerStyle={{
                flexGrow: 1,
                justifyContent: "center",
                width: "100%",
                maxWidth: FORM_COLUMN_WIDTH,
                alignSelf: "center",
                paddingHorizontal: 24,
                paddingVertical: 24,
              }}
              keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
              keyboardShouldPersistTaps="handled"
            >
              <View
                style={
                  presented
                    ? {
                        marginTop: 8,
                        borderWidth: 1,
                        borderColor: tokens.border,
                        backgroundColor: tokens.card,
                        borderRadius: 20,
                        paddingHorizontal: 20,
                        paddingVertical: 24,
                      }
                    : undefined
                }
              >
                {presented && emailStep ? (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => {
                      setError(null);
                      setEmailStep(false);
                    }}
                    style={{
                      alignSelf: "flex-start",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 2,
                      minHeight: 32,
                      marginBottom: 8,
                    }}
                  >
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M15 6 9 12l6 6"
                        stroke={tokens.mutedForeground}
                        strokeWidth={1.8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                    <Text
                      style={{ color: tokens.mutedForeground, fontSize: 15, fontWeight: "500" }}
                    >
                      {t`Back`}
                    </Text>
                  </Pressable>
                ) : null}
                {spark ? (
                  <View style={{ alignItems: "center", marginBottom: 12 }}>
                    <SparkMorphAvatar
                      shape="blob"
                      color={agentColor}
                      size={88}
                      watching={watching}
                    />
                  </View>
                ) : null}
                <Text
                  accessibilityRole="header"
                  style={{
                    color: tokens.foreground,
                    fontSize: 32,
                    fontWeight: "500",
                    textAlign: "center",
                  }}
                >
                  {resetSent || codeStep
                    ? t`Check your email`
                    : chooser
                      ? spark
                        ? t`Welcome to SparkAI`
                        : t`Welcome to SparkAI`
                      : presented && mode === "in"
                        ? t`Welcome back`
                        : presented && mode === "up"
                          ? t`Create your account`
                          : mode === "in"
                            ? spark
                              ? t`Sign in to SparkAI`
                              : t`Sign in to SparkAI`
                            : mode === "up"
                              ? spark
                                ? t`Create your account`
                                : t`Sign up for SparkAI`
                              : t`Reset your password`}
                </Text>
                {chooser ? (
                  <Text
                    style={{
                      color: tokens.mutedForeground,
                      fontSize: 15,
                      textAlign: "center",
                      marginTop: 8,
                    }}
                  >
                    {t`Persistent AI teammates that do real work`}
                  </Text>
                ) : null}
                {resetOtp ? (
                  <>
                    <TextInput
                      accessibilityLabel={t`New password`}
                      autoComplete="new-password"
                      textContentType="newPassword"
                      passwordRules={PASSWORD_RULES}
                      maxLength={MAX_PASSWORD_LENGTH}
                      placeholder={t`New password`}
                      placeholderTextColor={tokens.mutedForeground}
                      secureTextEntry
                      value={nextPassword}
                      onChangeText={setNextPassword}
                      onSubmitEditing={() => void submit()}
                      style={{
                        marginTop: 28,
                        backgroundColor: fieldBackground,
                        borderRadius: 13,
                        padding: 16,
                        color: tokens.foreground,
                      }}
                    />
                    {error ? (
                      <Text style={{ color: tokens.destructive, marginTop: 12 }}>{error}</Text>
                    ) : null}
                    <NativeActionButton
                      disabled={pending || nextPassword.length < 1}
                      label={pending ? t`Working…` : t`Reset password`}
                      onPress={() => void submit()}
                      style={{ marginTop: 16 }}
                    />
                    <NativeActionButton
                      label={t`Request a new code`}
                      prominence="quiet"
                      disabled={pending || resendAt !== null}
                      onPress={() => void resendVerification()}
                      style={{ alignSelf: "center", marginTop: 8 }}
                    />
                    <NativeActionButton
                      label={t`Back`}
                      prominence="quiet"
                      disabled={pending}
                      onPress={() => {
                        setResetOtp(null);
                        setCode("");
                        setNextPassword("");
                        setError(null);
                      }}
                      style={{ alignSelf: "center", marginTop: 8 }}
                    />
                  </>
                ) : resetSent ? (
                  <View style={{ alignItems: "center", marginTop: 28 }}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setMode("in");
                        setResetSent(false);
                        setCodeSent(false);
                      }}
                    >
                      <Text style={{ color: tokens.foreground, fontSize: 15, fontWeight: "600" }}>
                        {t`Back to sign in`}
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <>
                    {capabilityError ? (
                      <View accessibilityRole="alert">
                        <Text style={{ color: tokens.destructive }}>
                          {t`Could not load sign-in options`}
                        </Text>
                        <NativeActionButton
                          label={t`Retry`}
                          onPress={() => setCapabilityAttempt((value) => value + 1)}
                        />
                      </View>
                    ) : !reset ? (
                      <ActivityIndicator
                        color={tokens.mutedForeground}
                        accessibilityLabel={t`Loading…`}
                        style={{ marginTop: 16 }}
                      />
                    ) : null}
                    {!reset?.passwordAuth && mode !== "forgot" ? (
                      <SocialSignInButtons
                        providers={providers}
                        disabled={pending}
                        onPress={(providerId) => {
                          const provider = providers.find((item) => item.id === providerId);
                          if (provider) void startProvider(provider);
                        }}
                      />
                    ) : null}
                    {error && !reset?.passwordAuth ? (
                      <Text
                        accessibilityRole="alert"
                        style={{ color: tokens.destructive, marginTop: 12 }}
                      >
                        {error}
                      </Text>
                    ) : null}
                    {reset?.passwordAuth && codeStep ? (
                      <>
                        <TextInput
                          accessibilityLabel={t`Code`}
                          autoComplete="one-time-code"
                          autoFocus
                          keyboardType="number-pad"
                          maxLength={CODE_LENGTH}
                          placeholder={t`Code`}
                          placeholderTextColor={tokens.mutedForeground}
                          textContentType="oneTimeCode"
                          value={code}
                          onChangeText={(value) => {
                            const digits = value.replace(/\D/g, "").slice(0, CODE_LENGTH);
                            setCode(digits);
                            // iOS offers the code from Mail; a complete code signs in at once.
                            // SparkAI waits for Continue, so a mistyped code is never sent.
                            if (digits.length === CODE_LENGTH && !spark) {
                              if (resetWithCode) void confirmResetCode(digits);
                              else void submit(digits);
                            }
                          }}
                          onSubmitEditing={() => void continueWithCode()}
                          style={{
                            marginTop: 28,
                            backgroundColor: fieldBackground,
                            borderRadius: 13,
                            padding: 16,
                            color: tokens.foreground,
                          }}
                        />
                        {error ? (
                          <Text style={{ color: tokens.destructive, marginTop: 12 }}>{error}</Text>
                        ) : null}
                        <NativeActionButton
                          disabled={pending || code.length < CODE_LENGTH}
                          label={pending ? t`Working…` : t`Continue`}
                          onPress={() => void continueWithCode()}
                          style={{ marginTop: 16 }}
                        />
                        {verifyAccount || resetWithCode ? (
                          <NativeActionButton
                            label={t`Request a new code`}
                            prominence="quiet"
                            disabled={pending || resendAt !== null}
                            onPress={() => void resendVerification()}
                            style={{ alignSelf: "center", marginTop: 8 }}
                          />
                        ) : null}
                        <NativeActionButton
                          label={t`Back`}
                          prominence="quiet"
                          disabled={pending}
                          onPress={() => {
                            setCodeSent(false);
                            setVerifyAccount(false);
                            setResetWithCode(false);
                            setResetOtp(null);
                            setResendAt(null);
                            setCode("");
                            setError(null);
                          }}
                          style={{ alignSelf: "center", marginTop: 16 }}
                        />
                      </>
                    ) : chooser ? (
                      <>
                        <SocialSignInButtons
                          providers={providers}
                          disabled={pending}
                          onEmail={() => {
                            setError(null);
                            setEmailStep(true);
                          }}
                          onPasskey={
                            passkeys ? () => void externalSignIn(signInWithPasskey) : undefined
                          }
                          onPress={(providerId) => {
                            const provider = providers.find((item) => item.id === providerId);
                            if (provider) void startProvider(provider);
                          }}
                        />
                        {error ? (
                          <Text
                            accessibilityRole="alert"
                            style={{ color: tokens.destructive, marginTop: 12 }}
                          >
                            {error}
                          </Text>
                        ) : null}
                      </>
                    ) : reset?.passwordAuth ? (
                      <>
                        {mode === "up" ? (
                          <TextInput
                            autoComplete="name"
                            placeholder={t`Name`}
                            placeholderTextColor={tokens.mutedForeground}
                            value={name}
                            onChangeText={setName}
                            onFocus={() => setFocused("name")}
                            onBlur={() => leaveField("name")}
                            style={{
                              marginTop: presented ? 20 : 28,
                              backgroundColor: fieldBackground,
                              borderRadius: 13,
                              padding: 16,
                              color: tokens.foreground,
                            }}
                          />
                        ) : null}
                        <TextInput
                          autoCapitalize="none"
                          autoComplete="email"
                          keyboardType="email-address"
                          placeholder={t`Email`}
                          placeholderTextColor={tokens.mutedForeground}
                          value={email}
                          onChangeText={(value) => {
                            setEmail(value);
                            setEmailBlurred(false);
                          }}
                          onFocus={() => setFocused("email")}
                          onBlur={() => {
                            setEmailBlurred(true);
                            leaveField("email");
                          }}
                          style={{
                            marginTop: mode === "up" ? 12 : presented ? 20 : 28,
                            backgroundColor: fieldBackground,
                            borderRadius: 13,
                            padding: 16,
                            color: tokens.foreground,
                          }}
                        />
                        {emailSuggestion && emailBlurred ? (
                          <Pressable
                            accessibilityRole="button"
                            hitSlop={8}
                            onPress={() => setEmail(emailSuggestion)}
                            style={{ marginTop: 8, paddingHorizontal: 4 }}
                          >
                            <Text style={{ color: tokens.warning, fontSize: 14 }}>
                              {t`Did you mean ${ph({ email: emailSuggestion })}?`}
                            </Text>
                          </Pressable>
                        ) : null}
                        {mode !== "forgot" ? (
                          <View
                            style={{
                              marginTop: 12,
                              flexDirection: "row",
                              alignItems: "center",
                              backgroundColor: fieldBackground,
                              borderRadius: 13,
                            }}
                          >
                            <TextInput
                              autoComplete={mode === "in" ? "current-password" : "new-password"}
                              textContentType={mode === "in" ? "password" : "newPassword"}
                              passwordRules={mode === "in" ? undefined : PASSWORD_RULES}
                              maxLength={MAX_PASSWORD_LENGTH}
                              placeholder={t`Password`}
                              placeholderTextColor={tokens.mutedForeground}
                              returnKeyType="go"
                              autoCapitalize="none"
                              autoCorrect={false}
                              secureTextEntry={!passwordVisible}
                              value={password}
                              onChangeText={setPassword}
                              onFocus={() => setFocused("password")}
                              onBlur={() => leaveField("password")}
                              onSubmitEditing={() => void submit()}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                padding: 16,
                                color: tokens.foreground,
                              }}
                            />
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={
                                passwordVisible ? t`Hide password` : t`Show password`
                              }
                              hitSlop={8}
                              onPress={() => setPasswordVisible((visible) => !visible)}
                              style={{
                                width: 44,
                                height: 44,
                                alignItems: "center",
                                justifyContent: "center",
                                marginEnd: 4,
                              }}
                            >
                              <NativeSymbol
                                ios={passwordVisible ? "eye.slash" : "eye"}
                                android={passwordVisible ? "eye-off-outline" : "eye-outline"}
                                size={20}
                                color={tokens.mutedForeground}
                              />
                            </Pressable>
                          </View>
                        ) : null}
                        {error ? (
                          <Text style={{ color: tokens.destructive, marginTop: 12 }}>{error}</Text>
                        ) : null}
                        <NativeActionButton
                          disabled={pending}
                          label={
                            pending
                              ? t`Working…`
                              : usingCode
                                ? t`Continue`
                                : mode === "in"
                                  ? t`Sign in`
                                  : mode === "up"
                                    ? t`Sign up`
                                    : spark
                                      ? t`Continue`
                                      : t`Send reset link`
                          }
                          onPress={() => void submit()}
                          style={{ marginTop: 16 }}
                        />
                        {passkeys && mode === "in" && !presented ? (
                          <NativeActionButton
                            label={t`Sign in with passkey`}
                            icon={{ ios: "key.fill", android: "key-outline" }}
                            prominence="secondary"
                            fill
                            disabled={pending}
                            onPress={() => void externalSignIn(signInWithPasskey)}
                            style={{ marginTop: 12 }}
                          />
                        ) : null}
                        {mode === "in" && reset?.passwordReset && reset.resetUrl ? (
                          <Pressable
                            accessibilityRole="button"
                            hitSlop={8}
                            onPress={() => {
                              setMode("forgot");
                              setError(null);
                            }}
                            style={{ alignSelf: "center", marginTop: 16 }}
                          >
                            <Text
                              style={{ color: tokens.foreground, fontSize: 14, fontWeight: "600" }}
                            >
                              {t`Forgot password?`}
                            </Text>
                          </Pressable>
                        ) : null}
                        <View
                          style={{
                            flexDirection: "row",
                            justifyContent: "center",
                            alignItems: "center",
                            marginTop: 24,
                          }}
                        >
                          <Text style={{ color: tokens.mutedForeground, fontSize: 15 }}>
                            {mode === "in"
                              ? t`Don’t have an account?`
                              : mode === "up"
                                ? t`Already have an account?`
                                : ""}
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            hitSlop={8}
                            onPress={() => {
                              setMode((current) => (current === "in" ? "up" : "in"));
                              setError(null);
                            }}
                            style={{ marginLeft: 5 }}
                          >
                            <Text
                              style={{ color: tokens.foreground, fontSize: 15, fontWeight: "600" }}
                            >
                              {mode === "in"
                                ? t`Sign up`
                                : mode === "up"
                                  ? t`Sign in`
                                  : t`Back to sign in`}
                            </Text>
                          </Pressable>
                        </View>
                        {appleButton ? <View style={{ marginTop: 20 }}>{appleButton}</View> : null}
                      </>
                    ) : null}
                  </>
                )}
              </View>
            </ScrollView>
            {spark ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  custom
                    ? t`Custom server ${ph({ host: displayApiHost(apiBase) })}`
                    : t`Use a custom server`
                }
                hitSlop={12}
                onPress={() => router.push("/server")}
                style={{
                  alignItems: "center",
                  paddingHorizontal: 24,
                  paddingBottom: 12,
                  paddingTop: 8,
                }}
              >
                {custom ? (
                  <>
                    <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>
                      {t`Custom server`}
                    </Text>
                    <Text style={{ color: tokens.mutedForeground, fontSize: 13, marginTop: 2 }}>
                      {displayApiHost(apiBase)}
                    </Text>
                  </>
                ) : (
                  <Text style={{ color: tokens.mutedForeground, fontSize: 13 }}>
                    {t`Use a custom server`}
                  </Text>
                )}
              </Pressable>
            )}
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
