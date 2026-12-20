import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppDatabase } from '../data/database/useAppDatabase';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StudentRepository } from '../data/repositories/studentRepository';
import {
  BELT_LABELS,
  calculateApproximateAge,
  formatTrainingDuration,
} from '../domain/studentProfile';
import type {
  Student,
  StudentMetrics,
  StudentRetentionCandidate,
} from '../domain/types';
import { STUDENT_GROUP_LABELS } from '../domain/types';
import { colors, spacing } from '../theme';
import { createId } from '../utils/createId';

interface StudentProfileModalProps {
  student: Student | null;
  retentionCandidate?: StudentRetentionCandidate | null;
  onClose: () => void;
  onEdit: (student: Student) => void;
  onArchive: (student: Student) => void;
  onReactivate: (student: Student) => void;
  onDelete: (student: Student) => void;
}

export function StudentProfileModal({
  student,
  retentionCandidate,
  onClose,
  onEdit,
  onArchive,
  onReactivate,
  onDelete,
}: StudentProfileModalProps) {
  const database = useAppDatabase();
  const repository = useMemo(
    () => new StudentRepository(database, createId),
    [database],
  );
  const [metrics, setMetrics] = useState<StudentMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!student) {
      setMetrics(null);
      setLoadError(false);
      return;
    }

    let active = true;
    setLoading(true);
    setLoadError(false);
    void repository
      .getMetrics(student.id)
      .then((result) => {
        if (active) setMetrics(result);
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [repository, student]);

  if (!student) return null;

  const age = calculateApproximateAge(student.birthYear);
  const belt = student.beltColor ? BELT_LABELS[student.beltColor] : 'Por indicar';

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>PERFIL DESPORTIVO</Text>
            <Text style={styles.name}>{student.name}</Text>
            <Text style={styles.meta}>
              {STUDENT_GROUP_LABELS[student.group]} ·{' '}
              {student.status === 'ACTIVE' ? 'Ativo' : 'Arquivado'}
            </Text>
          </View>
          <Pressable accessibilityLabel="Fechar perfil" onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeText}>×</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {retentionCandidate ? (
            <View style={styles.retentionNotice}>
              <Text style={styles.retentionTitle}>
                {retentionCandidate.recommendedAction === 'DELETE'
                  ? 'Revisão anual necessária'
                  : 'Inatividade a rever'}
              </Text>
              <Text style={styles.retentionText}>
                {retentionCandidate.consecutiveAbsenceDays} dias e{' '}
                {retentionCandidate.absenceCount} faltas seguidas desde{' '}
                {formatDate(retentionCandidate.absenceSince)}.
              </Text>
            </View>
          ) : null}

          <View>
            <Text style={styles.sectionEyebrow}>INFORMAÇÃO PRINCIPAL</Text>
            <View style={styles.profileGrid}>
              <DetailCard label="Idade aproximada" value={age === null ? 'Por indicar' : `~${age} anos`} />
              <DetailCard
                label="Ano de nascimento"
                value={student.birthYear === null ? 'Por indicar' : String(student.birthYear)}
              />
              <DetailCard label="Faixa" value={belt} emphasized />
              <DetailCard
                label="Graus"
                value={`${student.beltDegrees} ${student.beltDegrees === 1 ? 'grau' : 'graus'}`}
                emphasized
              />
              <DetailCard label="Início no jiu-jitsu" value={formatDate(student.startedAt)} />
              <DetailCard label="Tempo de prática" value={formatTrainingDuration(student.startedAt)} />
              <DetailCard label="Última graduação" value={formatDate(student.lastGraduatedAt)} />
              <DetailCard label="Kimono da equipa" value={student.hasTeamKimono ? 'Sim' : 'Não'} />
            </View>
          </View>

          <View>
            <Text style={styles.sectionEyebrow}>ÚLTIMOS 6 MESES</Text>
            {loading ? (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.black} />
              </View>
            ) : loadError || !metrics ? (
              <Text style={styles.errorText}>Não foi possível carregar as métricas.</Text>
            ) : (
              <>
                <View style={styles.metricsRow}>
                  <MetricCard
                    label="Presenças"
                    value={metrics.attendanceRate === null ? '—' : `${Math.round(metrics.attendanceRate * 100)}%`}
                    detail={`${metrics.presentClasses}/${metrics.recordedClasses} aulas`}
                  />
                  <MetricCard
                    label="Comport."
                    value={formatAverage(metrics.behaviourAverage)}
                    detail="média"
                  />
                  <MetricCard
                    label="Técnica"
                    value={formatAverage(metrics.technicalAverage)}
                    detail="média"
                  />
                </View>
                <Text style={styles.period}>
                  {formatDate(metrics.periodStart)} a {formatDate(metrics.periodEnd)}
                </Text>
              </>
            )}
          </View>

          <View style={styles.definitionBox}>
            <Text style={styles.definitionTitle}>Leitura para graduações</Text>
            <Text style={styles.definitionText}>
              A presença usa aulas concluídas com chamada marcada. Comportamento e técnica usam apenas avaliações feitas quando o aluno esteve presente.
            </Text>
          </View>

          <View style={styles.actions}>
            <Pressable style={styles.primaryButton} onPress={() => onEdit(student)}>
              <Text style={styles.primaryButtonText}>Editar perfil</Text>
            </Pressable>
            {student.status === 'ACTIVE' ? (
              <Pressable style={styles.secondaryButton} onPress={() => onArchive(student)}>
                <Text style={styles.secondaryButtonText}>Arquivar aluno</Text>
              </Pressable>
            ) : (
              <Pressable style={styles.secondaryButton} onPress={() => onReactivate(student)}>
                <Text style={styles.secondaryButtonText}>Reativar aluno</Text>
              </Pressable>
            )}
            {retentionCandidate?.recommendedAction === 'DELETE' ? (
              <Pressable style={styles.dangerButton} onPress={() => onDelete(student)}>
                <Text style={styles.dangerButtonText}>Ocultar e preservar histórico</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function DetailCard({
  label,
  value,
  emphasized = false,
}: {
  label: string;
  value: string;
  emphasized?: boolean;
}) {
  return (
    <View style={[styles.detailCard, emphasized && styles.detailCardEmphasized]}>
      <Text style={[styles.detailLabel, emphasized && styles.detailLabelEmphasized]}>{label}</Text>
      <Text style={[styles.detailValue, emphasized && styles.detailValueEmphasized]}>{value}</Text>
    </View>
  );
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricDetail}>{detail}</Text>
    </View>
  );
}

function formatAverage(value: number | null): string {
  return value === null ? '—' : value.toFixed(1);
}

function formatDate(value: string | null): string {
  if (!value) return 'Por indicar';
  const civilValue = value.slice(0, 10);
  return new Date(`${civilValue}T12:00:00`).toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.white },
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.gray200 },
  headerText: { flex: 1 },
  eyebrow: { color: colors.gray500, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  name: { color: colors.black, fontSize: 24, fontWeight: '900', marginTop: 2 },
  meta: { color: colors.gray500, fontSize: 12, marginTop: 2 },
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.gray100 },
  closeText: { color: colors.black, fontSize: 26, lineHeight: 28 },
  content: { padding: spacing.lg, paddingBottom: 40, gap: spacing.xl },
  sectionEyebrow: { color: colors.gray500, fontSize: 10, fontWeight: '900', letterSpacing: 1.1, marginBottom: spacing.sm },
  profileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  detailCard: { width: '48.5%', minHeight: 82, justifyContent: 'center', borderWidth: 1, borderColor: colors.gray200, borderRadius: 12, padding: spacing.md, backgroundColor: colors.white },
  detailCardEmphasized: { backgroundColor: colors.black, borderColor: colors.black },
  detailLabel: { color: colors.gray500, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  detailLabelEmphasized: { color: colors.gray300 },
  detailValue: { color: colors.black, fontSize: 16, lineHeight: 21, fontWeight: '900', marginTop: 5 },
  detailValueEmphasized: { color: colors.white },
  metricsRow: { flexDirection: 'row', gap: spacing.sm },
  metricCard: { flex: 1, minHeight: 105, justifyContent: 'center', backgroundColor: colors.black, borderRadius: 12, padding: spacing.sm },
  metricLabel: { color: colors.gray300, fontSize: 9, fontWeight: '800', textTransform: 'uppercase' },
  metricValue: { color: colors.white, fontSize: 24, fontWeight: '900', marginTop: 3 },
  metricDetail: { color: colors.gray300, fontSize: 10, marginTop: 2 },
  period: { color: colors.gray500, fontSize: 11, marginTop: spacing.sm, textAlign: 'center' },
  loading: { minHeight: 105, alignItems: 'center', justifyContent: 'center' },
  errorText: { color: colors.gray700, fontSize: 13 },
  retentionNotice: { borderWidth: 1, borderColor: colors.black, borderRadius: 12, padding: spacing.md, gap: 3 },
  retentionTitle: { color: colors.black, fontSize: 14, fontWeight: '900' },
  retentionText: { color: colors.gray700, fontSize: 12, lineHeight: 18 },
  definitionBox: { backgroundColor: colors.gray100, borderRadius: 12, padding: spacing.md, gap: spacing.xs },
  definitionTitle: { color: colors.black, fontSize: 13, fontWeight: '900' },
  definitionText: { color: colors.gray700, fontSize: 12, lineHeight: 18 },
  actions: { gap: spacing.sm },
  primaryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.black },
  primaryButtonText: { color: colors.white, fontSize: 14, fontWeight: '900' },
  secondaryButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.gray300 },
  secondaryButtonText: { color: colors.black, fontSize: 13, fontWeight: '900' },
  dangerButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  dangerButtonText: { color: colors.gray700, fontSize: 13, fontWeight: '800', textDecorationLine: 'underline' },
});
