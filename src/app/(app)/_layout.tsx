import Constants from "expo-constants";
import { Stack } from "expo-router";
import { useEffect } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { useAppConfig } from "@/db/hooks";
import { t } from "@/i18n";
import { Button } from "@/ui/controls";
import { useContentReady } from "@/ui/animated-splash";
import { AppHeader, HeaderTitle, TabsHeaderTitle } from "@/ui/header";
import { PhoneRequired } from "@/ui/phone-required";
import { T } from "@/ui/text";
import { colors, space } from "@/ui/theme";

function versionBelow(current: string, min: string) {
  const a = current.split(".").map(Number);
  const b = min.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}

/** Full-screen stop when app_config says this APK is too old for the server. */
function useUpdateRequired() {
  const cfg = useAppConfig();
  const current = Constants.expoConfig?.version ?? "0.0.0";
  if (
    !cfg?.min_supported_version ||
    !versionBelow(current, cfg.min_supported_version)
  )
    return null;
  return cfg;
}

function title(t: string, scoped = true) {
  return function Title() {
    return <HeaderTitle title={t} scoped={scoped} />;
  };
}

export default function AppLayout() {
  const required = useUpdateRequired();
  // The root gate only lets this layout mount once boot is done; lifting the splash
  // from here (rather than there) means the first frame the user sees is the app, not sign-in.
  const contentReady = useContentReady();
  useEffect(() => {
    contentReady();
  }, [contentReady]);
  if (required) {
    return (
      <View style={styles.blocked}>
        <T variant="h1">{t.update.required}</T>
        <T>{t.update.requiredBody}</T>
        {required.latest_apk_url ? (
          <Button
            label={t.update.download}
            onPress={() => Linking.openURL(required.latest_apk_url!)}
          />
        ) : null}
      </View>
    );
  }

  return (
    <>
      <Stack
        screenOptions={{
          header: (props) => <AppHeader {...props} />,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen
          name="(tabs)"
          options={{ headerTitle: () => <TabsHeaderTitle /> }}
        />
        <Stack.Screen
          name="project/[id]"
          options={{ headerTitle: title(t.project.title) }}
        />
        <Stack.Screen
          name="project-workers"
          options={{ headerTitle: title(t.dashboard.workersOnProject) }}
        />
        <Stack.Screen
          name="project-form"
          options={{ headerTitle: title(t.project.title, false) }}
        />
        <Stack.Screen
          name="add-worker"
          options={{ headerTitle: title(t.action.addWorker) }}
        />
        <Stack.Screen
          name="worker-form"
          options={{ headerTitle: title(t.worker.edit, false) }}
        />
        <Stack.Screen
          name="account"
          options={{ headerTitle: title(t.settings.myAccount, false) }}
        />
        <Stack.Screen
          name="team"
          options={{ headerTitle: title(t.settings.team, false) }}
        />
        <Stack.Screen
          name="team-member"
          options={{ headerTitle: title(t.team.add, false) }}
        />
        <Stack.Screen
          name="member-details"
          options={{ headerTitle: title(t.team.details, false) }}
        />
        <Stack.Screen
          name="expense"
          options={{ headerTitle: title(t.expense.add) }}
        />
        <Stack.Screen
          name="project-expenses"
          options={{ headerTitle: title(t.expense.title) }}
        />
        <Stack.Screen
          name="expense-category"
          options={{ headerTitle: title(t.expense.title) }}
        />
        <Stack.Screen
          name="expense-categories"
          options={{ headerTitle: title(t.expense.categories, false) }}
        />
        <Stack.Screen
          name="trades"
          options={{ headerTitle: title(t.trades.title, false) }}
        />
        <Stack.Screen
          name="assign"
          options={{ headerTitle: title(t.assignment.title) }}
        />
        <Stack.Screen
          name="worker/[id]"
          options={{ headerTitle: title(t.ledger.title, false) }}
        />
        <Stack.Screen
          name="worker-days"
          options={{ headerTitle: title(t.workerDays.title, false) }}
        />
        <Stack.Screen
          name="attendance"
          options={{ headerTitle: title(t.attendance.title) }}
        />
        <Stack.Screen
          name="attendance-day"
          options={{ headerTitle: title(t.attendance.title) }}
        />
        <Stack.Screen
          name="entry"
          options={{ headerTitle: title(t.entry.new) }}
        />
        <Stack.Screen
          name="receipt/[id]"
          options={{ headerTitle: title(t.receipt.title, false) }}
        />
      </Stack>
      <PhoneRequired />
    </>
  );
}

const styles = StyleSheet.create({
  blocked: {
    flex: 1,
    justifyContent: "center",
    padding: space.xl,
    gap: space.lg,
    backgroundColor: colors.bg,
  },
});
