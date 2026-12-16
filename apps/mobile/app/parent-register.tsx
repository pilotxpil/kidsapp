import React, { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  GOOGLE_TOKEN_INVALID_CODE,
  HEARD_FROM_OPTIONS,
  MIN_PASSWORD_LENGTH,
  type HeardFrom,
  type SignupAttribution,
} from '@kidsapp/shared';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme-context';
import { c } from '../lib/i18n';
import { haptic } from '../lib/haptics';
import { setNextRoute } from '../lib/next-route';
import { AuthLayout } from '../components/AuthLayout';
import { ChoiceChip, Field, Sticker, ToyButton, Txt, Row, Segmented } from '../components/ui';
import { readAttribution } from '../lib/attribution';
import { GoogleButton, useGoogleAvailable } from '../components/google/GoogleButton';
import { GoogleLogo, OrLine } from '../components/google/GoogleBits';
import { peekPendingGoogleSignup, setPendingGoogleSignup, type PendingGoogleSignup } from '../lib/google-signup';
import { CORAL } from '../constants/themes';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ParentRegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ invite?: string }>();
  const { login } = useAuth();
  const { world } = useTheme();
  const [mode, setMode] = useState<'new' | 'join'>(params.invite ? 'join' : 'new');
  const [step, setStep] = useState<1 | 2>(1);
  // Set when "Continue with Google" on the login screen found no account: step 2 then only
  // confirms the Google account instead of asking for an email and password.
  const [google, setGoogle] = useState<PendingGoogleSignup | null>(peekPendingGoogleSignup);
  const [name, setName] = useState(() => peekPendingGoogleSignup()?.name ?? '');
  const [familyName, setFamilyName] = useState('');
  const [invite, setInvite] = useState(params.invite ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [heard, setHeard] = useState<HeardFrom | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const familyRef = useRef<TextInput>(null);
  const passRef = useRef<TextInput>(null);
  const googleOn = useGoogleAvailable();

  useEffect(() => setPendingGoogleSignup(null), []);

  const fail = (msg: string) => {
    setError(msg);
    haptic.warn();
  };

  /** Only a new family records where it came from (a second parent joins an existing one). */
  const attribution = async (): Promise<SignupAttribution | undefined> => {
    if (mode !== 'new') return undefined;
    const tags = await readAttribution();
    const a: SignupAttribution = { ...(tags ?? {}), ...(heard ? { heardFrom: heard } : {}) };
    return Object.keys(a).length ? a : undefined;
  };

  const next = () => {
    if (mode === 'new' && (!name.trim() || !familyName.trim())) return fail(c.register.nameMissing);
    if (mode === 'join' && !name.trim()) return fail(c.register.nameMissingJoin);
    if (mode === 'join' && !invite.trim()) return fail(c.register.codeMissing);
    setError('');
    setStep(2);
  };

  const submit = async () => {
    if (!EMAIL_RE.test(email.trim())) return fail(c.register.emailBad);
    if (password.length < MIN_PASSWORD_LENGTH) return fail(c.register.passwordShort);
    setLoading(true);
    setError('');
    try {
      const res = await api.parentRegister(
        email.trim(),
        password,
        name.trim(),
        mode === 'new' ? familyName.trim() : undefined,
        mode === 'join' ? invite.trim() : undefined,
        await attribution()
      );
      haptic.success();
      setNextRoute(mode === 'new' ? '/(parent)/onboarding' : '/(parent)');
      await login(res.token, res.user);
    } catch (e) {
      haptic.error();
      setError(e instanceof Error ? e.message : 'ההרשמה נכשלה');
    } finally {
      setLoading(false);
    }
  };

  const submitGoogle = async (credential: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.googleAuth({
        credential,
        displayName: name.trim(),
        familyName: mode === 'new' ? familyName.trim() : undefined,
        inviteCode: mode === 'join' ? invite.trim() : undefined,
        attribution: await attribution(),
      });
      if ('needsSignup' in res) throw new Error(c.google.failed);
      haptic.success();
      // An existing account (same Google user or email) just signs in.
      setNextRoute(res.created && mode === 'new' ? '/(parent)/onboarding' : '/(parent)');
      await login(res.token, res.user);
    } catch (e) {
      haptic.error();
      // Token expired (they're valid for an hour): fall back to the Google button.
      if (e instanceof ApiError && e.code === GOOGLE_TOKEN_INVALID_CODE) setGoogle(null);
      setError(e instanceof Error ? e.message : 'ההרשמה נכשלה');
    } finally {
      setLoading(false);
    }
  };

  const terms = (
    <>
      <Row justify="center" wrap gap={4}>
        <Txt v="caption" muted align="center">
          {c.register.accept}
        </Txt>
      </Row>
      <Row justify="center" gap={20}>
        <Pressable onPress={() => router.push('/terms')} hitSlop={8}>
          <Txt v="caption" color={world.accentDark}>{c.welcome.terms}</Txt>
        </Pressable>
        <Pressable onPress={() => router.push('/privacy')} hitSlop={8}>
          <Txt v="caption" color={world.accentDark}>{c.welcome.privacy}</Txt>
        </Pressable>
      </Row>
    </>
  );

  return (
    <AuthLayout
      title={c.register.title}
      sub={step === 1 ? c.register.step1Sub : c.register.step2Sub}
      mood={step === 1 ? 'happy' : 'cheer'}
      onBack={step === 2 ? () => setStep(1) : undefined}
    >
      <Sticker tone="calm" pad={18}>
        <View style={{ gap: 14 }}>
          {step === 1 ? (
            <>
              <Txt v="h2">{c.register.step1}</Txt>
              <Segmented
                value={mode}
                onChange={(v) => {
                  setMode(v);
                  setError('');
                }}
                options={[
                  { value: 'new', label: c.register.joinNo },
                  { value: 'join', label: c.register.join },
                ]}
              />
              <Field
                label={c.register.yourName}
                kind="name"
                value={name}
                onChangeText={setName}
                returnKeyType="next"
                onSubmitEditing={() => familyRef.current?.focus()}
              />
              {mode === 'new' ? (
                <Field
                  ref={familyRef}
                  label={c.register.familyName}
                  placeholder={c.register.familyNamePh}
                  value={familyName}
                  onChangeText={setFamilyName}
                  returnKeyType="next"
                  onSubmitEditing={next}
                />
              ) : (
                <Field
                  ref={familyRef}
                  label={c.register.joinCode}
                  kind="code"
                  hint={c.register.joinHint}
                  value={invite}
                  onChangeText={(v) => setInvite(v.replace(/\D/g, ''))}
                  returnKeyType="next"
                  onSubmitEditing={next}
                />
              )}
              {mode === 'new' ? (
                <View style={{ gap: 8 }}>
                  <Txt v="strong">{c.register.heardTitle}</Txt>
                  <Row wrap gap={8}>
                    {HEARD_FROM_OPTIONS.map((id) => (
                      <ChoiceChip
                        key={id}
                        label={c.heardFrom[id]}
                        selected={heard === id}
                        onPress={() => setHeard(heard === id ? null : id)}
                      />
                    ))}
                  </Row>
                  <Txt v="caption" muted>
                    {c.register.heardHint}
                  </Txt>
                </View>
              ) : null}
              {error ? <Txt v="strong" color={CORAL}>{error}</Txt> : null}
              <ToyButton title={c.register.next} onPress={next} full icon="forward" />
            </>
          ) : google ? (
            <>
              <Txt v="h2">{c.google.signingUpAs}</Txt>
              <Row gap={10}>
                <GoogleLogo size={24} />
                <Txt v="title" style={{ flex: 1 }} numberOfLines={1}>
                  {google.email}
                </Txt>
              </Row>
              {error ? <Txt v="strong" color={CORAL}>{error}</Txt> : null}
              <ToyButton
                title={mode === 'new' ? c.register.create : c.register.joinSubmit}
                onPress={() => submitGoogle(google.credential)}
                loading={loading}
                full
                variant="success"
                sound="cheer"
              />
              {terms}
              <Pressable
                onPress={() => {
                  setGoogle(null);
                  setError('');
                }}
                accessibilityRole="link"
                hitSlop={8}
              >
                <Txt v="strong" align="center" color={world.accentDark}>
                  {c.google.useEmailInstead}
                </Txt>
              </Pressable>
            </>
          ) : (
            <>
              <Txt v="h2">{c.register.step2}</Txt>
              <GoogleButton kind="signup" onCredential={submitGoogle} onError={fail} disabled={loading} />
              {googleOn ? <OrLine label={c.google.or} /> : null}
              <Field
                label={c.parentLogin.email}
                kind="email"
                icon="mail"
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.com"
                returnKeyType="next"
                onSubmitEditing={() => passRef.current?.focus()}
              />
              <Field
                ref={passRef}
                label={c.parentLogin.password}
                kind="newPassword"
                icon="key"
                hint={c.register.passwordHint}
                value={password}
                onChangeText={setPassword}
                returnKeyType="go"
                onSubmitEditing={submit}
              />
              {error ? <Txt v="strong" color={CORAL}>{error}</Txt> : null}
              <ToyButton
                title={mode === 'new' ? c.register.create : c.register.joinSubmit}
                onPress={submit}
                loading={loading}
                full
                variant="success"
                sound="cheer"
              />
              {terms}
            </>
          )}
        </View>
      </Sticker>
      <Row justify="center">
        <Pressable onPress={() => router.replace('/parent-login')} accessibilityRole="link" hitSlop={8}>
          <Txt v="title" color={world.accentDark}>
            {c.register.haveAccount}
          </Txt>
        </Pressable>
      </Row>
    </AuthLayout>
  );
}
