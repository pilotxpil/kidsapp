import React, { useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { DocPage } from '../components/DocPage';
import { Dialog, Field, Sticker, ToyButton, Txt } from '../components/ui';
import { GoogleButton, useGoogleAvailable } from '../components/google/GoogleButton';
import { OrLine } from '../components/google/GoogleBits';
import { c } from '../lib/i18n';
import { CORAL_DARK, MINT_DARK } from '../constants/themes';

const SECTIONS = [
  {
    title: 'מה נמחק',
    body: 'כשההורה היחיד במשפחה מוחק את החשבון, נמחקים מיד: חשבון ההורה, כל פרופילי הילדים, משימות, פרסים, מטבעות, היסטוריה, התקדמות בלימוד וטוקני התראות. אם יש במשפחה הורה נוסף, נמחק רק החשבון שלכם והמשפחה ממשיכה אצלו.',
  },
  {
    title: 'מנוי פרימיום',
    body: 'מחיקת החשבון לא מבטלת מנוי בחנות. כדי להפסיק חיובים, בטלו את המנוי ב-Google Play > מנויים.',
  },
  {
    title: 'בלי גישה לחשבון?',
    body: 'כתבו ל-support@kids.synaboard.com מכתובת האימייל של החשבון ונמחק אותו תוך 7 ימים.',
  },
];

/** Public account-deletion page (linked from the Play Store listing). */
export default function DeleteAccountScreen() {
  const { user, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  /** Set by "Confirm with Google": the deletion is confirmed with this token instead of a password. */
  const [googleCredential, setGoogleCredential] = useState<string | null>(null);
  const googleOn = useGoogleAvailable();
  const signedInParent = user?.role === 'parent';
  // Signed-in Google-only parents have no password to type.
  const googleOnly = signedInParent && user?.hasPassword === false;

  const confirmWithGoogle = (credential: string) => {
    setError('');
    setGoogleCredential(credential);
    setConfirm(true);
  };

  const cancel = () => {
    setConfirm(false);
    setGoogleCredential(null);
  };

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      if (!signedInParent) {
        if (googleCredential) {
          const res = await api.googleAuth({ credential: googleCredential });
          if ('needsSignup' in res) throw new Error(c.google.noAccount);
          await api.saveToken(res.token);
        } else {
          const res = await api.parentLogin(email.trim(), password);
          await api.saveToken(res.token);
        }
      }
      await api.deleteAccount(googleCredential ? { googleCredential } : { password });
      setConfirm(false);
      setDone(true);
      if (signedInParent) await logout();
      else await api.clearToken();
    } catch (e) {
      setConfirm(false);
      if (!signedInParent) await api.clearToken();
      setError(e instanceof Error ? e.message : 'המחיקה נכשלה');
    } finally {
      setGoogleCredential(null);
      setBusy(false);
    }
  };

  return (
    <DocPage title="מחיקת חשבון" updated="20 בנובמבר 2026" sections={SECTIONS}>
      <Sticker tone="calm" pad={16}>
        {done ? (
          <Txt v="title" color={MINT_DARK}>
            החשבון נמחק. תודה שהייתם איתנו.
          </Txt>
        ) : (
          <View style={{ gap: 12 }}>
            <Txt v="title">{signedInParent ? `מחובר/ת כ-${user?.email}` : 'כניסה לאישור המחיקה'}</Txt>
            {googleOnly || (!signedInParent && user?.role !== 'kid') ? (
              <GoogleButton kind="confirm" onCredential={confirmWithGoogle} onError={setError} disabled={busy} />
            ) : null}
            {!signedInParent && user?.role !== 'kid' && googleOn ? <OrLine label={c.google.or} /> : null}
            {!googleOnly ? (
              <>
                {!signedInParent ? <Field label="אימייל" kind="email" value={email} onChangeText={setEmail} /> : null}
                <Field label="סיסמה" kind="password" value={password} onChangeText={setPassword} />
              </>
            ) : null}
            {error ? <Txt v="strong" color={CORAL_DARK}>{error}</Txt> : null}
            {!googleOnly ? (
              <ToyButton title="מחיקת החשבון" variant="danger" full onPress={() => setConfirm(true)} disabled={!password || (!signedInParent && !email)} />
            ) : null}
            {user?.role === 'kid' ? (
              <Txt v="caption" muted>
                רק הורה יכול למחוק חשבון. פרופיל ילד נמחק מתוך מסך "משפחה" של ההורה.
              </Txt>
            ) : null}
          </View>
        )}
      </Sticker>
      <Dialog
        visible={confirm}
        title="בטוחים?"
        message="אי אפשר לשחזר את המידע אחרי המחיקה."
        confirmLabel="כן, למחוק לתמיד"
        destructive
        loading={busy}
        onConfirm={run}
        onCancel={cancel}
      />
    </DocPage>
  );
}
