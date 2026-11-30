// "Add your mobile number": every account is kept by its number now, so a signed-in
// member with none saved gets this before anything else, and it can't be dismissed (no
// cancel, and the back button does nothing). The number saves locally like any edit and
// syncs later, so it works offline. It waits for the member's own row to sync: until
// then there is nothing to check, and a phone that already has a number never sees it.
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, StyleSheet, View } from 'react-native';

import { useMembers } from '@/db/hooks';
import { setMemberPhone } from '@/db/mutations';
import { t } from '@/i18n';
import { memberPhone } from '@/lib/phone';
import { useMember, useSession } from '@/state/session';

import { Banner, Button, Field } from './controls';
import { T } from './text';
import { colors, fonts, space } from './theme';

export function PhoneRequired() {
  const member = useMember();
  const { localMode } = useSession();
  const me = useMembers().find((m) => m.user_id === member.userId && m.business_id === member.businessId);
  const [phone, setPhone] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);

  if (localMode || !me || me.phone) return null;

  async function save() {
    const p = memberPhone(phone);
    if (!p) return setInvalid(true);
    setBusy(true);
    await setMemberPhone(me!.id, p);
    setBusy(false);
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
      <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
        <View style={styles.content} accessibilityViewIsModal testID="phone-required">
          <View style={styles.head}>
            <T variant="h2" accessibilityRole="header">
              {t.team.phoneRequired.title}
            </T>
            <T variant="small">{t.team.phoneRequired.body}</T>
          </View>
          <Field
            label={t.team.phone}
            value={phone}
            onChangeText={(v) => {
              setPhone(v);
              setInvalid(false);
            }}
            numeric
            keyboardType="phone-pad"
            maxLength={20}
            autoFocus
            onSubmitEditing={save}
            testID="phone-required-input"
            style={styles.latin}
          />
          {invalid ? <Banner tone="recover" text={t.team.errors.invalid_phone} /> : null}
          <Button
            label={t.team.phoneRequired.save}
            onPress={save}
            busy={busy}
            disabled={!phone.trim()}
            testID="phone-required-save"
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,30,23,0.62)',
  },
  content: {
    width: '88%',
    maxWidth: 420,
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: space.xl,
    gap: space.lg,
  },
  head: { gap: space.xs },
  latin: { fontFamily: fonts.latin },
});
