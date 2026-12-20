import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppDatabase } from '../data/database/useAppDatabase';

import { StudentFormModal } from '../components/StudentFormModal';
import { StudentProfileModal } from '../components/StudentProfileModal';
import { StudentRepository } from '../data/repositories/studentRepository';
import { BELT_LABELS, calculateApproximateAge } from '../domain/studentProfile';
import type {
  Student,
  StudentGroup,
  StudentRetentionCandidate,
} from '../domain/types';
import { CURRENT_STUDENT_GROUPS, STUDENT_GROUP_LABELS } from '../domain/types';
import type { StudentInput } from '../domain/validation';
import { colors, spacing } from '../theme';
import { createId } from '../utils/createId';
import { useFocusEffect } from '../utils/useFocusEffect';
export function StudentsScreen({
  onRetentionCountChange,
}: {
  onRetentionCountChange?: (count: number) => void;
}) {
  const db = useAppDatabase();
  const repository = useMemo(() => new StudentRepository(db, createId), [db]);
  const [students, setStudents] = useState<Student[]>([]);
  const [retentionCandidates, setRetentionCandidates] = useState<StudentRetentionCandidate[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<StudentGroup>('KIDS_1');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [showRecommendations, setShowRecommendations] = useState(false);
  const [formVisible, setFormVisible] = useState(false);

  const loadStudents = useCallback(async () => {
    const [allStudents, candidates] = await Promise.all([
      repository.list(true),
      repository.listRetentionCandidates(),
    ]);
    setStudents(allStudents);
    setRetentionCandidates(candidates);
    onRetentionCountChange?.(candidates.length);
  }, [db, onRetentionCountChange, repository]);

  useFocusEffect(loadStudents);

  const selectedStudent = students.find((student) => student.id === selectedStudentId) ?? null;
  const selectedRetention =
    retentionCandidates.find((candidate) => candidate.student.id === selectedStudentId) ?? null;
  const visibleStudents = students.filter(
    (student) =>
      student.group === selectedGroup &&
      (showArchived || student.status === 'ACTIVE'),
  );

  const openNewStudent = () => {
    setEditingStudent(null);
    setFormVisible(true);
  };

  const openEditStudent = (student: Student) => {
    setEditingStudent(student);
    setFormVisible(true);
  };

  const saveStudent = async (input: StudentInput) => {
    if (editingStudent) {
      await repository.update(editingStudent.id, input);
    } else {
      await repository.create(input);
    }
    await loadStudents();
  };

  const requestArchive = (student: Student) => {
    Alert.alert(
      'Arquivar aluno?',
      `${student.name} deixa de aparecer nas chamadas, mas mantém todo o histórico.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Arquivar',
          style: 'destructive',
          onPress: () => void performArchive(student),
        },
      ],
    );
  };

  const performArchive = async (student: Student) => {
    try {
      const suggested = retentionCandidates.some(
        (candidate) =>
          candidate.student.id === student.id &&
          candidate.recommendedAction === 'ARCHIVE',
      );
      await repository.archive(
        student.id,
        suggested ? 'Ausência superior a dois meses' : 'Arquivado pelo professor',
      );
      await loadStudents();
    } catch (error) {
      Alert.alert('Não foi possível arquivar', getErrorMessage(error));
    }
  };

  const reactivateStudent = async (student: Student) => {
    try {
      await repository.reactivate(student.id);
      await loadStudents();
    } catch (error) {
      Alert.alert('Não foi possível reativar', getErrorMessage(error));
    }
  };

  const requestDelete = (student: Student) => {
    Alert.alert(
      'Ocultar aluno da gestão corrente?',
      `Esta opção só está disponível após um ano completo de faltas. ${student.name} deixa de aparecer, mas o histórico é preservado.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Continuar',
          style: 'destructive',
          onPress: () => confirmDelete(student),
        },
      ],
    );
  };

  const confirmDelete = (student: Student) => {
    Alert.alert(
      'Confirmação final',
      `Ocultar ${student.name} e preservar o respetivo histórico?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Ocultar aluno',
          style: 'destructive',
          onPress: () => void performDelete(student),
        },
      ],
    );
  };

  const performDelete = async (student: Student) => {
    try {
      await repository.deleteAfterOneYearAbsence(student.id);
      if (selectedStudentId === student.id) setSelectedStudentId(null);
      await loadStudents();
    } catch (error) {
      Alert.alert('Não foi possível ocultar', getErrorMessage(error));
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <View>
          <Text style={styles.screenTitle}>Alunos</Text>
          <Text style={styles.subtitle}>{visibleStudents.length} registos visíveis</Text>
        </View>
        <Pressable style={styles.primaryButton} onPress={openNewStudent}>
          <Text style={styles.primaryButtonText}>+ Adicionar</Text>
        </Pressable>
      </View>

      <View style={styles.groupSelector}>
        {CURRENT_STUDENT_GROUPS.map((option) => (
          <Pressable
            key={option}
            onPress={() => setSelectedGroup(option)}
            style={[styles.groupTab, selectedGroup === option && styles.groupTabSelected]}
          >
            <Text style={[styles.groupTabText, selectedGroup === option && styles.groupTabTextSelected]}>
              {STUDENT_GROUP_LABELS[option]}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.filterRow}>
        <Pressable style={styles.filterButton} onPress={() => setShowArchived((current) => !current)}>
          <Text style={styles.filterText}>
            {showArchived ? 'Ocultar arquivados' : 'Mostrar arquivados'}
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={visibleStudents}
        keyExtractor={(student) => student.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {retentionCandidates.length > 0 ? (
              <RetentionPanel
                candidates={retentionCandidates}
                expanded={showRecommendations}
                onToggle={() => setShowRecommendations((current) => !current)}
                onOpen={(student) => setSelectedStudentId(student.id)}
                onArchive={requestArchive}
                onDelete={requestDelete}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>Ainda não existem alunos.</Text>}
        renderItem={({ item }) => (
          <View style={styles.studentCard}>
            <Pressable style={styles.studentInfo} onPress={() => setSelectedStudentId(item.id)}>
              <Text style={styles.studentName}>{item.name}</Text>
              <Text style={styles.studentMeta}>{getStudentSummary(item)}</Text>
              {item.profileSyncReviewRequired && (
                <Text style={styles.studentMeta}>Perfil a rever</Text>
              )}
            </Pressable>
            {item.status === 'ACTIVE' ? (
              <Pressable style={styles.secondaryButton} onPress={() => requestArchive(item)}>
                <Text style={styles.secondaryButtonText}>Arquivar</Text>
              </Pressable>
            ) : (
              <Pressable style={styles.secondaryButton} onPress={() => void reactivateStudent(item)}>
                <Text style={styles.secondaryButtonText}>Reativar</Text>
              </Pressable>
            )}
          </View>
        )}
      />

      <StudentFormModal
        visible={formVisible}
        student={editingStudent}
        defaultGroup={selectedGroup}
        onClose={() => setFormVisible(false)}
        onSave={saveStudent}
      />

      <StudentProfileModal
        student={selectedStudent}
        retentionCandidate={selectedRetention}
        onClose={() => setSelectedStudentId(null)}
        onEdit={openEditStudent}
        onArchive={requestArchive}
        onReactivate={(student) => void reactivateStudent(student)}
        onDelete={requestDelete}
      />
    </View>
  );
}

function RetentionPanel({
  candidates,
  expanded,
  onToggle,
  onOpen,
  onArchive,
  onDelete,
}: {
  candidates: StudentRetentionCandidate[];
  expanded: boolean;
  onToggle: () => void;
  onOpen: (student: Student) => void;
  onArchive: (student: Student) => void;
  onDelete: (student: Student) => void;
}) {
  const deleteCount = candidates.filter((candidate) => candidate.recommendedAction === 'DELETE').length;
  return (
    <View style={styles.retentionContainer}>
      <Pressable style={styles.notification} onPress={onToggle}>
        <View style={styles.notificationCount}>
          <Text style={styles.notificationCountText}>{candidates.length}</Text>
        </View>
        <View style={styles.notificationText}>
          <Text style={styles.notificationTitle}>Alunos a rever</Text>
          <Text style={styles.notificationSubtitle}>
            {deleteCount > 0
              ? `${deleteCount} elegível/elegíveis para ocultação · autorização necessária`
              : 'Ausência superior a dois meses · autorização necessária'}
          </Text>
        </View>
        <Text style={styles.notificationChevron}>{expanded ? '−' : '+'}</Text>
      </Pressable>

      {expanded
        ? candidates.map((candidate) => (
            <View key={candidate.student.id} style={styles.recommendationCard}>
              <Pressable style={styles.studentInfo} onPress={() => onOpen(candidate.student)}>
                <Text style={styles.studentName}>{candidate.student.name}</Text>
                <Text style={styles.studentMeta}>
                  {candidate.consecutiveAbsenceDays} dias · {candidate.absenceCount} faltas seguidas
                </Text>
              </Pressable>
              <Pressable
                style={styles.reviewButton}
                onPress={() =>
                  candidate.recommendedAction === 'DELETE'
                    ? onDelete(candidate.student)
                    : onArchive(candidate.student)
                }
              >
                <Text style={styles.reviewButtonText}>
                  {candidate.recommendedAction === 'DELETE' ? 'Ocultar' : 'Arquivar'}
                </Text>
              </Pressable>
            </View>
          ))
        : null}
    </View>
  );
}

function getStudentSummary(student: Student): string {
  const belt = student.beltColor ? `Faixa ${BELT_LABELS[student.beltColor].toLowerCase()}` : 'Faixa por indicar';
  const age = calculateApproximateAge(student.birthYear);
  const ageText = age === null ? 'idade por indicar' : `~${age} anos`;
  const status = student.status === 'ACTIVE' ? 'Ativo' : 'Arquivado';
  return `${status} · ${belt} · ${student.beltDegrees} graus · ${ageText}`;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.md, gap: spacing.sm },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  screenTitle: { color: colors.black, fontSize: 22, fontWeight: '900' },
  subtitle: { color: colors.gray500, fontSize: 12, marginTop: 1 },
  primaryButton: { minHeight: 40, justifyContent: 'center', backgroundColor: colors.black, borderRadius: 10, paddingHorizontal: spacing.md },
  primaryButtonText: { color: colors.white, fontSize: 13, fontWeight: '900' },
  groupSelector: { flexDirection: 'row', borderWidth: 1, borderColor: colors.black, borderRadius: 9, overflow: 'hidden' },
  groupTab: { minHeight: 40, flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  groupTabSelected: { backgroundColor: colors.black },
  groupTabText: { color: colors.black, fontSize: 13, fontWeight: '900' },
  groupTabTextSelected: { color: colors.white },
  filterRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center' },
  filterButton: { minHeight: 32, justifyContent: 'center' },
  filterText: { color: colors.gray700, fontSize: 12, textDecorationLine: 'underline', fontWeight: '700' },
  list: { gap: spacing.sm, paddingBottom: spacing.xl },
  listHeader: { gap: spacing.sm },
  syncPanel: { alignItems: 'center', backgroundColor: colors.black, borderRadius: 12, flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  syncPanelComplete: { backgroundColor: colors.gray700 },
  syncCopy: { flex: 1 },
  syncTitle: { color: colors.white, fontSize: 13, fontWeight: '900' },
  syncDescription: { color: colors.gray300, fontSize: 10, lineHeight: 15, marginTop: 2 },
  syncButton: { alignItems: 'center', backgroundColor: colors.white, borderRadius: 9, justifyContent: 'center', minHeight: 38, paddingHorizontal: spacing.sm },
  syncButtonDisabled: { backgroundColor: colors.gray300 },
  syncButtonText: { color: colors.black, fontSize: 11, fontWeight: '900' },
  syncButtonTextDisabled: { color: colors.gray700 },
  empty: { color: colors.gray500, textAlign: 'center', marginTop: 48 },
  studentCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderColor: colors.gray200, borderWidth: 1, borderRadius: 12, padding: spacing.md, gap: spacing.sm },
  studentInfo: { flex: 1 },
  studentName: { color: colors.black, fontSize: 15, fontWeight: '900' },
  studentMeta: { color: colors.gray500, fontSize: 11, lineHeight: 16, marginTop: 2 },
  secondaryButton: { minHeight: 38, justifyContent: 'center', borderColor: colors.gray300, borderWidth: 1, borderRadius: 9, paddingHorizontal: spacing.sm },
  secondaryButtonText: { color: colors.black, fontSize: 12, fontWeight: '800' },
  retentionContainer: { gap: spacing.sm, marginBottom: spacing.sm },
  notification: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.black, borderRadius: 12, padding: spacing.sm, backgroundColor: colors.white },
  notificationCount: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.black },
  notificationCountText: { color: colors.white, fontSize: 16, fontWeight: '900' },
  notificationText: { flex: 1 },
  notificationTitle: { color: colors.black, fontSize: 13, fontWeight: '900' },
  notificationSubtitle: { color: colors.gray700, fontSize: 10, lineHeight: 15, marginTop: 2 },
  notificationChevron: { color: colors.black, fontSize: 22, fontWeight: '700' },
  recommendationCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderLeftWidth: 3, borderLeftColor: colors.black, backgroundColor: colors.white },
  reviewButton: { minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: 8, backgroundColor: colors.black },
  reviewButtonText: { color: colors.white, fontSize: 11, fontWeight: '900' },
});
