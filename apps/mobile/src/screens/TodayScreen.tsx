import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppDatabase } from '../data/database/useAppDatabase';

import { AttendanceCard } from '../components/AttendanceCard';
import { FightTimer } from '../components/FightTimer';
import { assertCanCompleteSession, summarizeAttendance } from '../domain/attendance';
import { endOfDay, getScheduledClassesBetween, getSessionStart, isKidsSplitActive, startOfDay } from '../domain/classSchedule';
import { CURRENT_STUDENT_GROUPS, isKidsGroup, STUDENT_GROUP_LABELS, type AssessmentScore, type AttendanceStatus, type ClassSession, type ExtraClass, type SessionRosterEntry, type StudentGroup } from '../domain/types';
import { SessionRepository } from '../data/repositories/sessionRepository';
import { SessionTimerRepository } from '../data/repositories/sessionTimerRepository';
import { StudentRepository } from '../data/repositories/studentRepository';
import { colors } from '../theme';
import { createId } from '../utils/createId';
import { useFocusEffect } from '../utils/useFocusEffect';
import { cancelFightTimerAlerts } from '../services/notifications/fightTimerAlerts';

const GROUP_ORDER: readonly StudentGroup[] = [...CURRENT_STUDENT_GROUPS, 'KIDS'];

export function TodayScreen() {
  const database = useAppDatabase();
  const sessionRepository = useMemo(() => new SessionRepository(database, createId), [database]);
  const sessionTimerRepository = useMemo(() => new SessionTimerRepository(database), [database]);
  const studentRepository = useMemo(() => new StudentRepository(database, createId), [database]);
  const [group, setGroup] = useState<StudentGroup>('KIDS_1');
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [extraClasses, setExtraClasses] = useState<ExtraClass[]>([]);
  const [roster, setRoster] = useState<SessionRosterEntry[]>([]);
  const [activeStudentCount, setActiveStudentCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const today = new Date();
  const scheduledToday = getScheduledClassesBetween(today, today);
  const session = sessions.find((item) => item.group === group) ?? null;
  const planned = scheduledToday.find((item) => item.group === group)
    ?? extraClasses.find((item) => item.group === group)
    ?? null;
  const availableGroups = GROUP_ORDER.filter(
    (option) => scheduledToday.some((item) => item.group === option)
      || extraClasses.some((item) => item.group === option)
      || sessions.some((item) => item.group === option),
  );

  const load = useCallback(async (showSpinner = true, preferredGroup?: StudentGroup) => {
    if (showSpinner) setLoading(true);
    const rangeStart = startOfDay(new Date()).toISOString();
    const rangeEnd = endOfDay(new Date()).toISOString();
    try {
      const [daySessions, dayExtras, allActiveStudents] = await Promise.all([
        sessionRepository.listBetween(rangeStart, rangeEnd),
        sessionRepository.listExtraBetween(rangeStart, rangeEnd),
        studentRepository.list(false),
      ]);
      setSessions(daySessions);
      setExtraClasses(dayExtras);

      const regular = getScheduledClassesBetween(new Date(), new Date());
      const groups = GROUP_ORDER.filter(
        (option) => regular.some((item) => item.group === option)
          || dayExtras.some((item) => item.group === option)
          || daySessions.some((item) => item.group === option),
      );
      const targetGroup = preferredGroup && groups.includes(preferredGroup)
        ? preferredGroup
        : groups.includes(group) ? group : groups[0] ?? group;
      if (targetGroup !== group) setGroup(targetGroup);
      setActiveStudentCount(allActiveStudents.filter((student) => (
        targetGroup === 'KIDS' ? isKidsGroup(student.group) : student.group === targetGroup
      )).length);

      const currentSession = daySessions.find((item) => item.group === targetGroup) ?? null;
      if (!currentSession || currentSession.status !== 'OPEN') {
        setRoster([]);
        return;
      }
      await sessionRepository.syncActiveStudents(currentSession.id);
      setRoster(await sessionRepository.getRoster(currentSession.id));
    } catch (error) {
      Alert.alert('Não foi possível carregar a aula', getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [group, sessionRepository, studentRepository]);

  useFocusEffect(load);
  const progress = summarizeAttendance(roster.map((entry) => entry.attendance));

  async function createSession() {
    if (activeStudentCount === 0) {
      Alert.alert('Sem alunos ativos', `Adiciona primeiro alunos ${STUDENT_GROUP_LABELS[group].toLowerCase()} no separador Alunos.`);
      return;
    }
    setSaving(true);
    try {
      await sessionRepository.create({ group, title: planned?.title ?? `Aula ${STUDENT_GROUP_LABELS[group]}`, startsAt: getSessionStart(planned?.startsAt ?? null) });
      await load(false, group);
    } catch (error) {
      Alert.alert('Não foi possível iniciar a aula', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function confirmCancelSession() {
    Alert.alert(
      'Aula cancelada',
      'Confirmas que esta aula não aconteceu? Ficará assinalada como cancelada e não contará como aula dada.',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Confirmar cancelamento', style: 'destructive', onPress: () => void cancelSession() },
      ],
    );
  }

  async function cancelSession() {
    setSaving(true);
    try {
      if (session) {
        await sessionTimerRepository.pause(session.id);
        await cancelFightTimerAlerts(session.id);
        await sessionRepository.cancel(session.id);
      }
      else if (planned) await sessionRepository.createCancelled({ group, title: planned.title, startsAt: planned.startsAt });
      await load(false, group);
    } catch (error) {
      Alert.alert('Não foi possível cancelar a aula', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function addExtraClass() {
    const groupButtons = isKidsSplitActive(new Date())
      ? [
          { text: 'Kids 1', onPress: () => void saveExtraClass('KIDS_1') },
          { text: 'Kids 2', onPress: () => void saveExtraClass('KIDS_2') },
        ]
      : [{ text: 'Kids', onPress: () => void saveExtraClass('KIDS') }];
    Alert.alert('Adicionar aula extra', 'Escolhe a turma desta aula. Será adicionada apenas a hoje.', [
      { text: 'Cancelar', style: 'cancel' },
      ...groupButtons,
      { text: 'Adultos', onPress: () => void saveExtraClass('ADULTS') },
    ]);
  }

  async function saveExtraClass(extraGroup: StudentGroup) {
    if (availableGroups.includes(extraGroup)) {
      Alert.alert('Aula já existente', `Hoje já existe uma aula de ${STUDENT_GROUP_LABELS[extraGroup]}.`);
      return;
    }
    setSaving(true);
    try {
      await sessionRepository.createExtra({ group: extraGroup, title: `Aula extra ${STUDENT_GROUP_LABELS[extraGroup]}`, startsAt: new Date().toISOString() });
      setGroup(extraGroup);
      await load(false, extraGroup);
    } catch (error) {
      Alert.alert('Não foi possível adicionar a aula', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function updateAttendance(entry: SessionRosterEntry, status: AttendanceStatus) {
    if (!session) return;
    try {
      await sessionRepository.setAttendance(session.id, entry.student.id, status);
      await load(false, group);
    } catch (error) {
      Alert.alert('Não foi possível guardar a presença', getErrorMessage(error));
    }
  }

  async function updateScore(entry: SessionRosterEntry, field: 'behaviourScore' | 'technicalScore', value: AssessmentScore) {
    if (!session) return;
    try {
      await sessionRepository.saveAssessment(session.id, entry.student.id, {
        behaviourScore: field === 'behaviourScore' ? value : entry.behaviourScore,
        technicalScore: field === 'technicalScore' ? value : entry.technicalScore,
        notes: entry.assessmentNotes,
      });
      await load(false, group);
    } catch (error) {
      Alert.alert('Não foi possível guardar a avaliação', getErrorMessage(error));
    }
  }

  function confirmMarkRemainingAbsent() {
    if (!session || progress.unmarked === 0) return;
    Alert.alert('Marcar faltas', `Marcar os ${progress.unmarked} alunos ainda por registar como ausentes?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Marcar faltas', style: 'destructive', onPress: () => void markRemainingAbsent() },
    ]);
  }

  async function markRemainingAbsent() {
    if (!session) return;
    setSaving(true);
    try {
      await sessionRepository.markRemainingAbsent(session.id);
      await load(false, group);
    } catch (error) {
      Alert.alert('Não foi possível marcar as faltas', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function confirmCompleteSession() {
    try {
      assertCanCompleteSession(roster.map((entry) => entry.attendance));
    } catch (error) {
      Alert.alert('A aula ainda não pode ser concluída', getErrorMessage(error));
      return;
    }
    const missingAssessments = roster.filter((entry) => isKidsGroup(entry.student.group) && entry.attendance === 'PRESENT' && (entry.behaviourScore === null || entry.technicalScore === null)).length;
    const assessmentNote = missingAssessments > 0 ? `\n\nAinda existem ${missingAssessments} alunos presentes sem avaliação completa.` : '';
    Alert.alert('Concluir aula', `Depois de concluída, esta aula fica guardada no histórico.${assessmentNote}`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Concluir', onPress: () => void completeSession() },
    ]);
  }

  async function completeSession() {
    if (!session) return;
    setSaving(true);
    try {
      await sessionTimerRepository.pause(session.id);
      await cancelFightTimerAlerts(session.id);
      await sessionRepository.complete(session.id);
      await load(false, group);
      Alert.alert('Aula concluída', 'As presenças e avaliações ficaram guardadas.');
    } catch (error) {
      Alert.alert('Não foi possível concluir a aula', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <View style={styles.centered}><ActivityIndicator color={colors.black} /><Text style={styles.muted}>A carregar a aula…</Text></View>;

  if (availableGroups.length === 0) {
    return <View style={styles.container}><View style={styles.emptyState}><Text style={styles.eyebrow}>DIA SEM HORÁRIO REGULAR</Text><Text style={styles.emptyTitle}>Hoje não tem aulas para dar</Text><Text style={styles.emptyText}>Se existir um treino excecional, adiciona uma aula válida apenas para hoje.</Text><Pressable disabled={saving} onPress={addExtraClass} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Adicionar aula</Text></Pressable></View></View>;
  }

  return (
    <View style={styles.container}>
      <View style={styles.groupSelector}>{availableGroups.map((option) => <Pressable key={option} onPress={() => { setGroup(option); void load(false, option); }} style={[styles.groupButton, option === group && styles.groupButtonSelected]}><Text style={[styles.groupButtonText, option === group && styles.groupButtonTextSelected]}>{STUDENT_GROUP_LABELS[option]}</Text></Pressable>)}</View>

      {session?.status === 'CANCELLED' ? (
        <View style={styles.emptyState}><Text style={styles.eyebrow}>AULA DE HOJE</Text><Text style={styles.emptyTitle}>Aula cancelada</Text><Text style={styles.emptyText}>A aula de {STUDENT_GROUP_LABELS[group]} não contará como aula dada.</Text></View>
      ) : session?.status === 'COMPLETED' ? (
        <View style={styles.emptyState}><Text style={styles.eyebrow}>AULA DE HOJE</Text><Text style={styles.emptyTitle}>Aula concluída</Text><Text style={styles.emptyText}>A chamada e as avaliações de {STUDENT_GROUP_LABELS[group]} estão guardadas no histórico.</Text></View>
      ) : !session ? (
        <View style={styles.emptyState}><Text style={styles.eyebrow}>{planned && extraClasses.some((item) => item.id === planned.id) ? 'AULA EXTRA DE HOJE' : 'AULA DE HOJE'}</Text><Text style={styles.emptyTitle}>{STUDENT_GROUP_LABELS[group]}</Text><Text style={styles.emptyText}>{activeStudentCount === 0 ? 'Ainda não existem alunos ativos neste grupo.' : `${activeStudentCount} alunos ativos prontos para a chamada.`}</Text><View style={styles.emptyActions}><Pressable disabled={saving} onPress={() => void createSession()} style={[styles.primaryButton, saving && styles.disabled]}><Text style={styles.primaryButtonText}>{saving ? 'A iniciar…' : 'Iniciar aula'}</Text></Pressable><Pressable disabled={saving} onPress={confirmCancelSession} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Aula cancelada</Text></Pressable></View></View>
      ) : (
        <FlatList
          contentContainerStyle={styles.listContent}
          data={roster}
          keyExtractor={(item) => item.student.id}
          ListHeaderComponent={<View style={styles.sessionHeader}><Text style={styles.eyebrow}>AULA EM CURSO</Text><Text style={styles.sessionTitle}>{STUDENT_GROUP_LABELS[group]}</Text><Text style={styles.muted}>Iniciada às {new Date(session.startsAt).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}</Text><View style={styles.progressRow}><ProgressStat label="Presentes" value={progress.present} /><ProgressStat label="Faltas" value={progress.absent} /><ProgressStat label="Por marcar" value={progress.unmarked} /></View><FightTimer sessionId={session.id} group={session.group} /><Text style={styles.instructions}>Marca primeiro a presença. A avaliação aparece apenas para quem esteve na aula.</Text></View>}
          ListFooterComponent={<View style={styles.footer}>{progress.unmarked > 0 ? <Pressable disabled={saving} onPress={confirmMarkRemainingAbsent} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Marcar restantes como faltas</Text></Pressable> : null}<Pressable disabled={saving} onPress={confirmCompleteSession} style={[styles.primaryButton, saving && styles.disabled]}><Text style={styles.primaryButtonText}>{saving ? 'A guardar…' : 'Concluir aula'}</Text></Pressable>{progress.present === 0 ? <Pressable disabled={saving} onPress={confirmCancelSession} style={styles.dangerButton}><Text style={styles.dangerButtonText}>Cancelar esta aula</Text></Pressable> : null}</View>}
          renderItem={({ item }) => <AttendanceCard entry={item} onAttendanceChange={(status) => void updateAttendance(item, status)} onScoreChange={(field, value) => void updateScore(item, field, value)} />}
        />
      )}
    </View>
  );
}

function ProgressStat({ label, value }: { label: string; value: number }) {
  return <View style={styles.progressStat}><Text style={styles.progressValue}>{value}</Text><Text style={styles.progressLabel}>{label}</Text></View>;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  groupSelector: { flexDirection: 'row', marginHorizontal: 12, marginTop: 8, marginBottom: 6, borderWidth: 1, borderColor: colors.black, borderRadius: 10, overflow: 'hidden' },
  groupButton: { flex: 1, minHeight: 40, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.white },
  groupButtonSelected: { backgroundColor: colors.black },
  groupButtonText: { color: colors.black, fontSize: 13, fontWeight: '700' },
  groupButtonTextSelected: { color: colors.white },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, backgroundColor: colors.white },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 },
  eyebrow: { color: colors.gray500, fontSize: 12, fontWeight: '800', letterSpacing: 1.4, textAlign: 'center' },
  emptyTitle: { color: colors.black, fontSize: 28, fontWeight: '900', marginTop: 6, textAlign: 'center' },
  emptyText: { color: colors.gray700, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 10, marginBottom: 18 },
  emptyActions: { width: '100%', maxWidth: 320, gap: 10 },
  primaryButton: { minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 22, backgroundColor: colors.black, borderRadius: 10 },
  primaryButtonText: { color: colors.white, fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.5 },
  listContent: { paddingHorizontal: 12, paddingBottom: 20 },
  sessionHeader: { paddingTop: 10, paddingBottom: 10 },
  sessionTitle: { color: colors.black, fontSize: 23, fontWeight: '900', marginTop: 3 },
  muted: { color: colors.gray500, fontSize: 12 },
  progressRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  progressStat: { flex: 1, paddingVertical: 8, paddingHorizontal: 8, borderWidth: 1, borderColor: colors.gray300, borderRadius: 10, backgroundColor: colors.white },
  progressValue: { color: colors.black, fontSize: 18, fontWeight: '900' },
  progressLabel: { color: colors.gray500, fontSize: 10, marginTop: 2 },
  instructions: { color: colors.gray700, fontSize: 12, lineHeight: 18, marginTop: 10 },
  footer: { gap: 10, marginTop: 8 },
  secondaryButton: { minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18, borderWidth: 1, borderColor: colors.black, borderRadius: 10, backgroundColor: colors.white },
  secondaryButtonText: { color: colors.black, fontSize: 13, fontWeight: '800' },
  dangerButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  dangerButtonText: { color: colors.gray700, fontSize: 13, fontWeight: '800', textDecorationLine: 'underline' },
});
