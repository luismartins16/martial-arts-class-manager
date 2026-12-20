import { Pressable, StyleSheet, Text, View } from 'react-native';

import type {
  AssessmentScore,
  AttendanceStatus,
  SessionRosterEntry,
} from '../domain/types';
import { isKidsGroup } from '../domain/types';
import { colors, spacing } from '../theme';
import { ScoreSelector } from './ScoreSelector';

interface Props {
  entry: SessionRosterEntry;
  onAttendanceChange: (status: AttendanceStatus) => void;
  onScoreChange: (
    field: 'behaviourScore' | 'technicalScore',
    score: AssessmentScore,
  ) => void;
}

const attendanceOptions: Array<{ status: AttendanceStatus; label: string }> = [
  { status: 'PRESENT', label: 'Presente' },
  { status: 'ABSENT', label: 'Falta' },
  { status: 'EXCUSED', label: 'Justificada' },
];

export function AttendanceCard({
  entry,
  onAttendanceChange,
  onScoreChange,
}: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <Text style={styles.name}>{entry.student.name}</Text>
        <Text style={styles.state}>
          {entry.attendance === 'UNMARKED' ? 'Por indicar' : ''}
        </Text>
      </View>

      <View style={styles.attendanceRow}>
        {attendanceOptions.map((option) => {
          const selected = option.status === entry.attendance;
          return (
            <Pressable
              key={option.status}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onAttendanceChange(option.status)}
              style={[styles.attendanceButton, selected && styles.selectedButton]}
            >
              <Text style={[styles.buttonText, selected && styles.selectedText]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {isKidsGroup(entry.student.group) && entry.attendance === 'PRESENT' ? (
        <View style={styles.assessment}>
          <ScoreSelector
            label="Comportamento"
            value={entry.behaviourScore}
            onChange={(score) => onScoreChange('behaviourScore', score)}
          />
          <ScoreSelector
            label="Técnica"
            value={entry.technicalScore}
            onChange={(score) => onScoreChange('technicalScore', score)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderColor: colors.gray200,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  heading: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  name: { flex: 1, color: colors.black, fontSize: 15, fontWeight: '900' },
  state: { color: colors.gray500, fontSize: 11, fontWeight: '700' },
  attendanceRow: { flexDirection: 'row', gap: spacing.sm },
  attendanceButton: {
    minHeight: 40,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.gray300,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.xs,
  },
  selectedButton: { backgroundColor: colors.black, borderColor: colors.black },
  buttonText: { color: colors.black, fontSize: 12, fontWeight: '800' },
  selectedText: { color: colors.white },
  assessment: {
    borderTopColor: colors.gray200,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
});
