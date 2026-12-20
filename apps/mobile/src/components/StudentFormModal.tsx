import { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BELT_LABELS } from '../domain/studentProfile';
import {
  BELT_COLORS,
  type BeltColor,
  type BeltDegree,
  type Student,
  type StudentGroup,
} from '../domain/types';
import { CURRENT_STUDENT_GROUPS, STUDENT_GROUP_LABELS } from '../domain/types';
import type { StudentInput } from '../domain/validation';
import { colors, spacing } from '../theme';

interface StudentFormModalProps {
  visible: boolean;
  student: Student | null;
  defaultGroup: StudentGroup;
  onClose: () => void;
  onSave: (input: StudentInput) => Promise<void>;
}

export function StudentFormModal({
  visible,
  student,
  defaultGroup,
  onClose,
  onSave,
}: StudentFormModalProps) {
  const [name, setName] = useState('');
  const [group, setGroup] = useState<StudentGroup>(defaultGroup);
  const [birthYear, setBirthYear] = useState('');
  const [startedAt, setStartedAt] = useState('');
  const [lastGraduatedAt, setLastGraduatedAt] = useState('');
  const [beltColor, setBeltColor] = useState<BeltColor | null>('WHITE');
  const [beltDegrees, setBeltDegrees] = useState<BeltDegree>(0);
  const [saving, setSaving] = useState(false);
  const [hasTeamKimono, setHasTeamKimono] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(student?.name ?? '');
    setGroup(student?.group === 'KIDS' ? 'KIDS_2' : student?.group ?? defaultGroup);
    setBirthYear(student?.birthYear?.toString() ?? '');
    setStartedAt(student?.startedAt ?? '');
    setLastGraduatedAt(student?.lastGraduatedAt ?? '');
    setBeltColor(student?.beltColor ?? (student ? null : 'WHITE'));
    setBeltDegrees(student?.beltDegrees ?? 0);
    setHasTeamKimono(student?.hasTeamKimono ?? false);
  }, [defaultGroup, student, visible]);

  const submit = async () => {
    try {
      setSaving(true);
      await onSave({
        name,
        group,
        birthYear: emptyYearToNull(birthYear),
        startedAt: emptyToNull(startedAt),
        lastGraduatedAt: emptyToNull(lastGraduatedAt),
        beltColor,
        beltDegrees,
        hasTeamKimono,
        notes: student?.notes ?? null,
      });
      onClose();
    } catch (error) {
      Alert.alert('Não foi possível guardar', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}
        >
          <View style={styles.header}>
            <Pressable onPress={onClose} style={styles.headerAction}>
              <Text style={styles.headerActionText}>Cancelar</Text>
            </Pressable>
            <Text style={styles.title}>{student ? 'Editar aluno' : 'Novo aluno'}</Text>
            <Pressable disabled={saving} onPress={() => void submit()} style={styles.headerAction}>
              <Text style={styles.saveHeaderText}>{saving ? 'A guardar…' : 'Guardar'}</Text>
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            <View style={styles.privacyBox}>
              <Text style={styles.privacyTitle}>Perfil desportivo</Text>
              <Text style={styles.privacyText}>
                Guarda apenas informação útil para as aulas e graduações. Não são pedidos contactos nem moradas.
              </Text>
            </View>

            <FormField label="Nome do aluno">
              <TextInput
                autoFocus={!student}
                value={name}
                onChangeText={setName}
                placeholder="Nome"
                placeholderTextColor={colors.gray500}
                style={styles.input}
              />
            </FormField>

            <FormField label="Turma">
              <View style={styles.segmentedRow}>
                {CURRENT_STUDENT_GROUPS.map((option) => (
                  <ChoiceButton
                    key={option}
                    selected={group === option}
                    label={STUDENT_GROUP_LABELS[option]}
                    onPress={() => setGroup(option)}
                  />
                ))}
              </View>
            </FormField>

            <View style={styles.twoColumns}>
              <FormField label="Ano de nascimento" style={styles.column}>
                <TextInput
                  value={birthYear}
                  onChangeText={setBirthYear}
                  placeholder="AAAA"
                  placeholderTextColor={colors.gray500}
                  keyboardType="number-pad"
                  maxLength={4}
                  style={styles.input}
                />
              </FormField>
              <FormField label="Início no jiu-jitsu" style={styles.column}>
                <TextInput
                  value={startedAt}
                  onChangeText={setStartedAt}
                  placeholder="AAAA-MM-DD"
                  placeholderTextColor={colors.gray500}
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                  style={styles.input}
                />
              </FormField>
            </View>

            <FormField label="Última graduação ou mudança de faixa">
              <TextInput
                value={lastGraduatedAt}
                onChangeText={setLastGraduatedAt}
                placeholder="AAAA-MM-DD"
                placeholderTextColor={colors.gray500}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
                style={styles.input}
              />
            </FormField>

            <FormField label="Cor da faixa">
              <View style={styles.wrapRow}>
                <ChoiceButton
                  selected={beltColor === null}
                  label="Por indicar"
                  compact
                  onPress={() => {
                    setBeltColor(null);
                    setBeltDegrees(0);
                  }}
                />
                {BELT_COLORS.map((option) => (
                  <ChoiceButton
                    key={option}
                    selected={beltColor === option}
                    label={BELT_LABELS[option]}
                    compact
                    onPress={() => setBeltColor(option)}
                  />
                ))}
              </View>
            </FormField>

            <FormField label="Graus na faixa">
              <View style={styles.segmentedRow}>
                {([0, 1, 2, 3, 4] as BeltDegree[]).map((degree) => (
                  <ChoiceButton
                    key={degree}
                    selected={beltDegrees === degree}
                    label={String(degree)}
                    onPress={() => setBeltDegrees(degree)}
                  />
                ))}
              </View>
            </FormField>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: hasTeamKimono, disabled: saving }}
              accessibilityLabel="Já tem kimono da equipa"
              disabled={saving}
              onPress={() => setHasTeamKimono((value) => !value)}
              style={styles.checkboxRow}
            >
              <View style={[styles.checkbox, hasTeamKimono && styles.choiceSelected]}>
                <Text style={styles.choiceTextSelected}>{hasTeamKimono ? '✓' : ''}</Text>
              </View>
              <Text style={styles.choiceText}>Já tem kimono da equipa</Text>
            </Pressable>

            <Pressable disabled={saving} style={styles.primaryButton} onPress={() => void submit()}>
              <Text style={styles.primaryButtonText}>
                {saving ? 'A guardar…' : student ? 'Guardar alterações' : 'Criar aluno'}
              </Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function FormField({
  label,
  children,
  style,
}: {
  label: string;
  children: React.ReactNode;
  style?: object;
}) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

function ChoiceButton({
  label,
  selected,
  compact = false,
  onPress,
}: {
  label: string;
  selected: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.choice,
        compact ? styles.choiceCompact : styles.choiceFlexible,
        selected && styles.choiceSelected,
      ]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function emptyToNull(value: string): string | null {
  return value.trim() || null;
}

function emptyYearToNull(value: string): number | null {
  const trimmed = value.trim();
  return trimmed ? Number(trimmed) : null;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  checkboxRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  checkbox: { width: 26, height: 26, borderWidth: 2, borderColor: colors.black, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  safeArea: { flex: 1, backgroundColor: colors.white },
  header: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.gray200,
    paddingHorizontal: spacing.md,
  },
  headerAction: { minWidth: 76, minHeight: 44, justifyContent: 'center' },
  headerActionText: { color: colors.gray700, fontSize: 13, fontWeight: '800' },
  saveHeaderText: { color: colors.black, fontSize: 13, fontWeight: '900', textAlign: 'right' },
  title: { color: colors.black, fontSize: 18, fontWeight: '900' },
  content: { padding: spacing.lg, paddingBottom: 40, gap: spacing.lg },
  privacyBox: { backgroundColor: colors.gray100, borderRadius: 12, padding: spacing.md, gap: 3 },
  privacyTitle: { color: colors.black, fontSize: 13, fontWeight: '900' },
  privacyText: { color: colors.gray700, fontSize: 12, lineHeight: 18 },
  field: { gap: spacing.sm },
  fieldLabel: { color: colors.gray700, fontSize: 12, fontWeight: '900' },
  input: {
    minHeight: 46,
    color: colors.black,
    borderWidth: 1,
    borderColor: colors.gray300,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  twoColumns: { flexDirection: 'row', gap: spacing.sm },
  column: { flex: 1 },
  segmentedRow: { flexDirection: 'row', gap: spacing.sm },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.gray300,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
  },
  choiceFlexible: { flex: 1 },
  choiceCompact: { minWidth: 82 },
  choiceSelected: { backgroundColor: colors.black, borderColor: colors.black },
  choiceText: { color: colors.black, fontSize: 13, fontWeight: '800' },
  choiceTextSelected: { color: colors.white },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.black,
    borderRadius: 12,
    marginTop: spacing.sm,
  },
  primaryButtonText: { color: colors.white, fontSize: 14, fontWeight: '900' },
});
