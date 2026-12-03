import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { useMemberProjects, useMembers, useProjects } from '@/db/hooks';
import { lang, t } from '@/i18n';
import { accessCount, accessOf } from '@/lib/access';
import { formatDay, toDay } from '@/lib/dates';
import { displayLogin, formatPhone } from '@/lib/phone';
import { revokeMunshi } from '@/lib/team';
import { useMember, useSession } from '@/state/session';
import { ChoiceDialog } from '@/ui/choice-dialog';
import { Button, Card, Empty, Row, Tool } from '@/ui/controls';
import { ListBanner, ListScreen } from '@/ui/list-screen';
import { Num, T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

type Member = ReturnType<typeof useMembers>[number];

/**
 * Owner's team: the munshi accounts of this business (the owner is on My account, not
 * here). Each card shows which projects the munshi works on (tap to change), and resets
 * their password or removes their access; the button at the bottom adds one. All go through the `team` Edge Function, so they need internet.
 * Removing access keeps everything the munshi entered.
 */
export default function TeamScreen() {
  const members = useMembers();
  const projectIds = useProjects().map((p) => p.id);
  const picks = useMemberProjects();
  const { role, businessId } = useMember();
  const { localMode } = useSession();
  const [removing, setRemoving] = useState<Member | null>(null);
  // The card whose removal is in flight, so its buttons can't be pressed twice.
  const [working, setWorking] = useState<string | null>(null);

  if (role !== 'owner' || localMode) {
    return (
      <ListScreen>
        <ListBanner text={t.team.errors.not_owner} />
      </ListScreen>
    );
  }

  const munshis = members.filter((m) => m.role === 'munshi');

  async function revoke(m: Member) {
    setWorking(m.user_id);
    const error = await revokeMunshi(businessId, m.user_id);
    setWorking(null);
    // On success the membership is gone and the card drops out of the list by itself.
    Alert.alert(error ? t.team.errors[error] : t.team.revoked);
  }

  return (
    <ListScreen
      footer={<Button icon="account-plus-outline" label={t.team.add} onPress={() => router.push('/team-member')} />}>
      <FlatList
        data={munshis}
        keyExtractor={(m) => m.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          munshis.length > 0 ? (
            <Row style={{ gap: space.xs }}>
              <Num bold>{munshis.length}</Num>
              <T variant="small" style={{ flex: 1 }}>
                {t.role.munshi}
              </T>
            </Row>
          ) : undefined
        }
        ListEmptyComponent={<Empty text={t.team.empty} />}
        renderItem={({ item: m }) => (
          <MunshiCard
            m={m}
            projects={accessCount(accessOf(m, picks), projectIds)}
            busy={working === m.user_id}
            onEdit={() => router.push({ pathname: '/member-details', params: { id: m.id } })}
            onReset={() =>
              router.push({
                pathname: '/team-member',
                params: { userId: m.user_id, email: m.email ?? '', name: m.name ?? '' },
              })
            }
            onRevoke={() => setRemoving(m)}
          />
        )}
      />

      <ChoiceDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={t.team.revoke}
        description={removing ? `${removing.name ?? displayLogin(removing.email) ?? ''}\n${t.team.revokeConfirm}` : undefined}
        actions={[{ label: t.team.revoke, tone: 'danger', onPress: () => removing && revoke(removing) }]}
        cancelLabel={t.action.cancel}
      />
    </ListScreen>
  );
}

function MunshiCard({
  m,
  projects,
  busy,
  onEdit,
  onReset,
  onRevoke,
}: {
  m: Member;
  /** How many projects they work on, or 'all'. */
  projects: number | 'all';
  busy: boolean;
  onEdit: () => void;
  onReset: () => void;
  onRevoke: () => void;
}) {
  const since = m.created_at ? formatDay(localDay(m.created_at), lang) : null;
  return (
    <Card style={{ gap: space.md }}>
      {/* Tapping the person edits their name and number. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.team.details}
        onPress={onEdit}
        style={({ pressed }) => [styles.head, pressed && { backgroundColor: colors.brandSoft }]}>
        <View style={styles.avatar}>
          <MaterialCommunityIcons name="account-hard-hat" size={28} color={colors.brand} />
        </View>
        <View style={{ flex: 1 }}>
          {m.name ? (
            <T variant="h2" numberOfLines={1}>
              {m.name}
            </T>
          ) : (
            <T variant="bodyBold" style={{ color: colors.pending }}>
              {t.team.noName}
            </T>
          )}
          {m.phone ? <Num style={styles.phone}>{formatPhone(m.phone)}</Num> : null}
          <Num numberOfLines={1} style={styles.email}>
            {displayLogin(m.email) ?? '—'}
          </Num>
          <Row style={{ gap: space.xs }}>
            <T variant="small">{t.role.munshi}</T>
            {since ? (
              <T variant="small">
                {'·'} {t.team.since} {since}
              </T>
            ) : null}
          </Row>
          <ProjectsLine projects={projects} />
        </View>
        {busy ? (
          <ActivityIndicator color={colors.brand} />
        ) : (
          <MaterialCommunityIcons name="pencil-outline" size={22} color={colors.brand} />
        )}
      </Pressable>
      <Row>
        <Tool icon="lock-reset" label={t.team.resetTitle} onPress={onReset} disabled={busy} />
        <Tool icon="account-cancel-outline" label={t.team.revoke} danger onPress={onRevoke} disabled={busy} />
      </Row>
    </Card>
  );
}

function ProjectsLine({ projects }: { projects: number | 'all' }) {
  const none = projects === 0;
  const color = none ? colors.pending : colors.brand;
  return (
    <Row style={{ gap: space.xs }}>
      <MaterialCommunityIcons name={none ? 'alert-circle-outline' : 'office-building-outline'} size={18} color={color} />
      {projects === 'all' ? (
        <T variant="small" style={{ color }}>
          {t.team.access.all}
        </T>
      ) : none ? (
        <T variant="small" style={{ color }}>
          {t.team.access.none}
        </T>
      ) : (
        <>
          <Num bold style={{ color, fontSize: 14 }}>
            {projects}
          </Num>
          <T variant="small" style={{ color, flex: 1 }}>
            {t.team.access.count}
          </T>
        </>
      )}
    </Row>
  );
}

/**
 * The phone's calendar day of a server timestamp ("2026-10-17 19:07:00+00" is the 18th
 * in Pakistan). Falls back to its UTC day if the format isn't one Date can read.
 */
function localDay(timestamp: string) {
  const d = new Date(timestamp.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  return Number.isNaN(d.getTime()) ? timestamp.slice(0, 10) : toDay(d);
}

const styles = StyleSheet.create({
  list: { padding: space.lg, gap: space.md, flexGrow: 1 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: 10 },
  phone: { fontSize: 16, lineHeight: 26 },
  email: { fontSize: 14, lineHeight: 22, color: colors.muted },
});
