import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useWorker, useWorkerAssignments, useWorkerAttendance } from '@/db/hooks';
import type { Attendance } from '@/db/schema';
import { dayStatus, type DayStatus, latestMonth, marksByDay } from '@/lib/attendance';
import { attendanceEarning } from '@/lib/balance';
import { formatDay, today, weekday } from '@/lib/dates';
import { lang, t } from '@/i18n';
import { STATUS_ICON, STATUS_STYLE, statusLabel } from '@/ui/attendance';
import { Card, Empty, Row, Screen } from '@/ui/controls';
import { MonthGrid, MonthNav, monthOf, type YearMonth } from '@/ui/month-grid';
import { CodePlate } from '@/ui/site-board';
import { Money, Num, T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

const STATUSES: DayStatus[] = ['full', 'half', 'absent'];

const monthKey = (ym: YearMonth) => `${ym.y}-${String(ym.m).padStart(2, '0')}`;

/**
 * One worker's haazri as a month calendar, across every project he has been on: which
 * days were full, half or absent, and on which project. Opened from the counts on his
 * page, already filtered to the count that was tapped. Filters dim the other days
 * instead of hiding them, so the calendar never pretends a marked day was empty.
 */
export default function WorkerDays() {
  const params = useLocalSearchParams<{ id: string; status?: string; projectId?: string }>();
  const worker = useWorker(params.id);
  const assignments = useWorkerAssignments(params.id);
  const rows = useWorkerAttendance(params.id);

  const [status, setStatus] = useState<DayStatus | null>(dayStatus(params.status ?? ''));
  const [projectId, setProjectId] = useState<string | null>(params.projectId ?? null);
  // null until the user moves: then the calendar follows the data to its newest month.
  const [picked, setPicked] = useState<YearMonth | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const now = today();
  const byAssignment = new Map(assignments.map((a) => [a.id, a]));
  const onProject = (m: Attendance) => !projectId || byAssignment.get(m.assignment_id)?.project_id === projectId;
  const matches = (m: Attendance) => onProject(m) && (!status || dayStatus(m.status) === status);

  const opening = latestMonth(rows.filter(matches)) ?? latestMonth(rows);
  const ym = picked ?? (opening ? monthOf(`${opening}-01`) : monthOf(now));
  const prefix = monthKey(ym);

  const byDay = marksByDay(rows);
  const monthRows = rows.filter((r) => r.date.startsWith(prefix) && onProject(r));
  const counts: Record<DayStatus, number> = { full: 0, half: 0, absent: 0 };
  for (const r of monthRows) {
    const s = dayStatus(r.status);
    if (s) counts[s]++;
  }
  const monthWages = monthRows.reduce((sum, r) => sum + attendanceEarning(r), 0);
  const listed = monthRows.filter(matches).sort((a, b) => b.date.localeCompare(a.date));

  // A rejoin is a second assignment on the same project: one chip per project.
  const projects = [...new Map(assignments.map((a) => [a.project_id, a])).values()];

  function changeMonth(next: YearMonth) {
    setPicked(next);
    setSelected(null);
  }

  if (!worker) return <Empty text={t.worker.notFound} />;

  const selectedMarks = selected ? (byDay.get(selected) ?? []) : [];

  return (
    <Screen>
      <T variant="h1">{worker.name_ur}</T>

      {/* Two equal columns, each label filling its button: shrink-wrapped chips clip the
          last Nastaliq word on Android ("آدھا دن" → "آدھا"). */}
      <View style={styles.filters}>
        <FilterButton label={t.workerDays.all} selected={!status} onPress={() => setStatus(null)} />
        {STATUSES.map((s) => (
          <FilterButton
            key={s}
            label={statusLabel(s)}
            status={s}
            count={counts[s]}
            selected={status === s}
            onPress={() => setStatus(status === s ? null : s)}
          />
        ))}
      </View>

      {projects.length > 1 ? (
        <View style={styles.filters}>
          <FilterButton label={t.workerDays.allProjects} selected={!projectId} onPress={() => setProjectId(null)} />
          {projects.map((a) => (
            <FilterButton
              key={a.project_id}
              label={a.project_code}
              selected={projectId === a.project_id}
              onPress={() => setProjectId(projectId === a.project_id ? null : a.project_id)}
            />
          ))}
        </View>
      ) : null}

      <Card style={{ padding: space.md, gap: space.sm }}>
        <MonthNav value={ym} onChange={changeMonth} canGoForward={prefix < now.slice(0, 7)} />
        <MonthGrid
          value={ym}
          renderDay={(day) => {
            const marks = byDay.get(day) ?? [];
            const isSelected = day === selected;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${formatDay(day, lang)} ${marks.map((m) => statusLabel(dayStatus(m.status) ?? 'absent')).join(' ')}`}
                onPress={() => setSelected(isSelected ? null : day)}
                style={[styles.day, day > now && { opacity: 0.3 }, isSelected && styles.daySelected]}>
                {/* Half a day on two projects splits the cell in two. */}
                <View style={styles.fill}>
                  {marks.map((m) => {
                    const s = dayStatus(m.status);
                    return (
                      <View
                        key={m.id}
                        style={{ flex: 1, backgroundColor: s ? STATUS_STYLE[s].bg : colors.bg, opacity: matches(m) ? 1 : 0.3 }}
                      />
                    );
                  })}
                </View>
                <Num bold={marks.length > 0} style={{ fontSize: 16, lineHeight: 22, color: colors.text }}>
                  {Number(day.slice(8))}
                </Num>
                <View style={styles.icons}>
                  {marks.map((m) => {
                    const s = dayStatus(m.status);
                    return s ? (
                      <MaterialCommunityIcons
                        key={m.id}
                        name={STATUS_ICON[s]}
                        size={14}
                        color={STATUS_STYLE[s].fg}
                        style={{ opacity: matches(m) ? 1 : 0.3 }}
                      />
                    ) : null;
                  })}
                </View>
              </Pressable>
            );
          }}
        />
      </Card>

      {selected ? (
        <Card style={{ gap: space.sm, borderWidth: 2, borderColor: colors.brand }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="bodyBold">{formatDay(selected, lang)}</T>
            <T variant="small">{weekday(selected, lang)}</T>
          </Row>
          {selectedMarks.length === 0 ? <T variant="small">{t.workerDays.notMarked}</T> : null}
          {selectedMarks.map((m) => (
            <MarkRow key={m.id} mark={m} project={byAssignment.get(m.assignment_id)} />
          ))}
        </Card>
      ) : null}

      <Card style={{ gap: space.xs }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="small" style={{ flex: 1 }}>
            {t.workerDays.monthWages}
          </T>
          <Money paisa={monthWages} size={20} />
        </Row>
        {listed.length === 0 ? (
          <T variant="small">{monthRows.length === 0 ? t.workerDays.none : t.workerDays.noneOfKind}</T>
        ) : null}
        {listed.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            onPress={() => setSelected(m.date)}
            style={({ pressed }) => [styles.listItem, pressed && { backgroundColor: colors.brandSoft }]}>
            <Row>
              <T variant="bodyBold">{formatDay(m.date, lang)}</T>
              <T variant="small" style={{ flex: 1 }}>
                {weekday(m.date, lang)}
              </T>
            </Row>
            <MarkRow mark={m} project={byAssignment.get(m.assignment_id)} />
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}

function FilterButton({
  label,
  status,
  count,
  selected,
  onPress,
}: {
  label: string;
  status?: DayStatus;
  count?: number;
  selected: boolean;
  onPress: () => void;
}) {
  const fg = selected ? colors.white : status ? STATUS_STYLE[status].fg : colors.brand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.filter, selected && { backgroundColor: colors.brand }]}>
      {status ? <MaterialCommunityIcons name={STATUS_ICON[status]} size={20} color={fg} /> : null}
      <T variant="bodyBold" numberOfLines={1} style={{ flex: 1, color: fg }}>
        {label}
      </T>
      {count !== undefined ? (
        <Num bold style={{ fontSize: 18, color: fg }}>
          {count}
        </Num>
      ) : null}
    </Pressable>
  );
}

/** Status pill, project and the wage that day earned. */
function MarkRow({ mark, project }: { mark: Attendance; project?: { project_code: string; project_name: string } }) {
  const s = dayStatus(mark.status);
  const style = s ? STATUS_STYLE[s] : { fg: colors.muted, bg: colors.bg };
  return (
    <View style={{ flex: 1, gap: space.xs }}>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {/* Fixed width with the label filling it: Android mis-measures shrink-wrapped
            Nastaliq and drops the last word. */}
        <View style={[styles.pill, { backgroundColor: style.bg }]}>
          {s ? <MaterialCommunityIcons name={STATUS_ICON[s]} size={16} color={style.fg} /> : null}
          <T variant="small" numberOfLines={1} style={{ flex: 1, color: style.fg }}>
            {s ? statusLabel(s) : mark.status}
          </T>
        </View>
        {project ? <CodePlate code={project.project_code} size={14} /> : null}
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="small" numberOfLines={1} style={{ flex: 1 }}>
          {project?.project_name ?? ''}
        </T>
        <Money paisa={attendanceEarning(mark)} size={15} />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  filter: {
    flexBasis: '45%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.brand,
    paddingHorizontal: space.md,
  },
  day: { flex: 1, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  daySelected: { borderWidth: 2, borderColor: colors.brand },
  fill: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, flexDirection: 'row' },
  icons: { flexDirection: 'row', height: 14 },
  pill: {
    width: 120,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: space.sm,
  },
  listItem: {
    gap: space.xs,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
