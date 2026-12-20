import { resetDemo } from './data/database/initializeDatabase';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppDatabase } from './data/database/useAppDatabase';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { StudentsScreen } from './screens/StudentsScreen';
import { TodayScreen } from './screens/TodayScreen';
import { CalendarScreen } from './screens/CalendarScreen';
import { colors, spacing } from './theme';
import { StudentRepository } from './data/repositories/studentRepository';
import { createId } from './utils/createId';

type Tab = 'TODAY' | 'CALENDAR' | 'STUDENTS';

const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'TODAY', label: 'Hoje' },
  { id: 'CALENDAR', label: 'Calendário' },
  { id: 'STUDENTS', label: 'Alunos' },
];

export function MobileApp() {
  const [activeTab, setActiveTab] = useState<Tab>('TODAY');
  const [retentionCount, setRetentionCount] = useState(0);
  const [syncRevision, setSyncRevision] = useState(0);
  const insets = useSafeAreaInsets();
  const database = useAppDatabase();
  const studentRepository = useMemo(() => new StudentRepository(database, createId), [database]);
  const refreshRetentionCount = useCallback(async () => {
    const candidates = await studentRepository.listRetentionCandidates();
    setRetentionCount(candidates.length);
  }, [studentRepository]);

  useEffect(() => {
    void refreshRetentionCount();
  }, [activeTab, refreshRetentionCount]);

  function reset() {
    Alert.alert('Repor a demonstração?', 'Os registos locais desta demo serão substituídos.', [
      { text: 'Cancelar' },
      {
        text: 'Repor',
        onPress: async () => {
          try {
            await resetDemo(database);
            setSyncRevision((v) => v + 1);
            await refreshRetentionCount();
          } catch {
            Alert.alert('Não foi possível repor a demo.');
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <View style={styles.brandCopy}>
          <Text style={styles.eyebrow}>MAT CLUB JIU-JITSU</Text>
          <Text style={styles.title}>Demo local</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={reset} style={styles.signOutButton}>
            <Text style={styles.signOutText}>Repor demo</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.content}>
        {activeTab === 'TODAY' ? (
          <TodayScreen key={`today-${syncRevision}`} />
        ) : activeTab === 'CALENDAR' ? (
          <CalendarScreen key={`calendar-${syncRevision}`} />
        ) : (
          <StudentsScreen
            key={`students-${syncRevision}`}
            onRetentionCountChange={setRetentionCount}
          />
        )}
      </View>

      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setActiveTab(tab.id)}
              style={[styles.tab, selected && styles.tabSelected]}
            >
              <View style={styles.tabLabelRow}>
                <Text style={[styles.tabText, selected && styles.tabTextSelected]}>
                  {tab.label}
                </Text>
                {tab.id === 'STUDENTS' && retentionCount > 0 ? (
                  <View style={[styles.badge, selected && styles.badgeSelected]}>
                    <Text style={[styles.badgeText, selected && styles.badgeTextSelected]}>
                      {retentionCount > 9 ? '9+' : retentionCount}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.black },
  header: {
    alignItems: 'center',
    backgroundColor: colors.black,
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  brandCopy: { flex: 1 },
  headerActions: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  headerLogo: { height: 30, width: 106 },
  offlineBadge: {
    borderColor: colors.gray500,
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  offlineBadgeText: { color: colors.gray300, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  syncState: { color: colors.gray300, fontSize: 9, fontWeight: '800' },
  syncButton: {
    alignItems: 'center',
    borderColor: colors.gray500,
    borderRadius: 6,
    borderWidth: 1,
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  signOutButton: {
    alignItems: 'center',
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  signOutText: { color: colors.gray300, fontSize: 11, fontWeight: '800' },
  eyebrow: {
    color: colors.gray300,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
  },
  title: { color: colors.white, fontSize: 20, fontWeight: '900' },
  content: { flex: 1, backgroundColor: colors.gray100 },
  tabBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderTopColor: colors.gray200,
    borderTopWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingTop: 6,
  },
  tab: {
    minHeight: 42,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  tabSelected: { backgroundColor: colors.black },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tabText: { color: colors.gray700, fontSize: 13, fontWeight: '800' },
  tabTextSelected: { color: colors.white },
  badge: {
    minWidth: 19,
    height: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: colors.black,
  },
  badgeSelected: { backgroundColor: colors.white },
  badgeText: { color: colors.white, fontSize: 9, fontWeight: '900' },
  badgeTextSelected: { color: colors.black },
});
