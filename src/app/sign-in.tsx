import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { signInEmail } from '@/lib/phone';
import { useSession } from '@/state/session';
import { t } from '@/i18n';
import { Banner, Button, Field, Screen } from '@/ui/controls';
import { T } from '@/ui/text';
import { space } from '@/ui/theme';

export default function SignIn() {
  const { state, signIn } = useSession();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit() {
    // A number becomes its phone-login email; something that is neither can't succeed.
    const email = signInEmail(login);
    if (!email) return setFailed(true);
    setBusy(true);
    setFailed(false);
    const ok = await signIn(email, password);
    setBusy(false);
    if (!ok) setFailed(true);
  }

  return (
    <Screen>
      <View style={styles.hero}>
        <T variant="title" style={styles.title}>
          {t.app.name}
        </T>
        <T variant="small">{t.app.tagline}</T>
      </View>
      {state.status === 'noMembership' ? <Banner tone="recover" text={t.auth.noMembership} /> : null}
      {failed ? <Banner tone="recover" text={t.auth.failed} /> : null}
      <Field
        label={t.auth.login}
        value={login}
        onChangeText={setLogin}
        autoCapitalize="none"
        autoComplete="username"
        autoCorrect={false}
        testID="sign-in-login"
        style={styles.ltr}
      />
      <Field
        label={t.auth.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={styles.ltr}
      />
      <Button label={t.auth.signIn} onPress={submit} busy={busy} disabled={!login.trim() || !password} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: space.xl },
  title: { fontSize: 40, lineHeight: 96 },
  ltr: { writingDirection: 'ltr' },
});
