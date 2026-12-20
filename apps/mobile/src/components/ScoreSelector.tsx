import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { AssessmentScore } from '../domain/types';
import { colors, spacing } from '../theme';

interface Props {
  label: string;
  value: AssessmentScore | null;
  onChange: (score: AssessmentScore) => void;
}

const scores: AssessmentScore[] = [1, 2, 3, 4, 5];

export function ScoreSelector({ label, value, onChange }: Props) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {scores.map((score) => {
          const selected = score === value;
          return (
            <Pressable
              key={score}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${score} em 5`}
              accessibilityState={{ selected }}
              onPress={() => onChange(score)}
              style={[styles.option, selected && styles.optionSelected]}
            >
              <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                {score}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm },
  label: { color: colors.gray700, fontSize: 12, fontWeight: '800' },
  options: { flexDirection: 'row', gap: spacing.sm },
  option: {
    minWidth: 38,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderColor: colors.gray300,
    borderWidth: 1,
    backgroundColor: colors.white,
  },
  optionSelected: { backgroundColor: colors.black, borderColor: colors.black },
  optionText: { color: colors.black, fontSize: 14, fontWeight: '900' },
  optionTextSelected: { color: colors.white },
});
