import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { useAppDatabase } from '../data/database/useAppDatabase';

import {
  formatCountdown,
  getVisibleRemainingSeconds,
  MAX_FIGHT_MINUTES,
  MAX_REST_MINUTES,
  MIN_FIGHT_MINUTES,
  MIN_REST_MINUTES,
  type FightTimerState,
} from '../domain/fightTimer';
import type { StudentGroup } from '../domain/types';
import {
  SessionTimerRepository,
  type FightTimerStatistics,
} from '../data/repositories/sessionTimerRepository';
import {
  cancelFightTimerAlerts,
  scheduleFightTimerAlerts,
} from '../services/notifications/fightTimerAlerts';
import { colors } from '../theme';

interface FightTimerProps {
  sessionId: string;
  group: StudentGroup;
}

export function FightTimer({ sessionId, group }: FightTimerProps) {
  const database = useAppDatabase();
  const repository = useMemo(() => new SessionTimerRepository(database), [database]);
  const [timer, setTimer] = useState<FightTimerState | null>(null);
  const [statistics, setStatistics] = useState<FightTimerStatistics | null>(null);
  const [clockMs, setClockMs] = useState(Date.now());
  const [saving, setSaving] = useState(false);
  const advancing = useRef(false);

  const refreshTransitions = useCallback(async (signal = true) => {
    if (advancing.current) return;
    advancing.current = true;
    try {
      const result = await repository.advance(sessionId);
      setTimer(result.state);
      setClockMs(Date.now());
      if (signal && result.transitions > 0) Vibration.vibrate([0, 250, 120, 350]);
    } catch (error) {
      Alert.alert('Cronómetro indisponível', getErrorMessage(error));
    } finally {
      advancing.current = false;
    }
  }, [repository, sessionId]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [result, savedStatistics] = await Promise.all([
          repository.advance(sessionId),
          repository.getStatistics(group),
        ]);
        if (!mounted) return;
        setTimer(result.state);
        setStatistics(savedStatistics);
        setClockMs(Date.now());
      } catch (error) {
        if (mounted) Alert.alert('Cronómetro indisponível', getErrorMessage(error));
      }
    }
    void load();
    return () => { mounted = false; };
  }, [group, repository, sessionId]);

  useEffect(() => {
    if (!timer?.isRunning) return undefined;
    const interval = setInterval(() => {
      const now = Date.now();
      setClockMs(now);
      if (getVisibleRemainingSeconds(timer, now) <= 0) void refreshTransitions();
    }, 250);
    return () => clearInterval(interval);
  }, [refreshTransitions, timer]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshTransitions();
    });
    return () => subscription.remove();
  }, [refreshTransitions]);

  async function toggleTimer() {
    if (!timer) return;
    setSaving(true);
    try {
      const wasRunning = timer.isRunning;
      const next = wasRunning
        ? await repository.pause(sessionId)
        : await repository.start(sessionId);
      if (next) {
        setTimer(next);
        setClockMs(Date.now());
        if (wasRunning) {
          await cancelFightTimerAlerts(sessionId);
        } else {
          const alertsReady = await scheduleFightTimerAlerts(next);
          if (!alertsReady) {
            Alert.alert(
              'Som do cronómetro desativado',
              'O cronómetro continuará a funcionar, mas tens de permitir notificações com som nas definições do telemóvel para o ouvires com o ecrã bloqueado.',
            );
          }
        }
      }
    } catch (error) {
      Alert.alert('Não foi possível alterar o cronómetro', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function changeDuration(kind: 'FIGHT' | 'REST', difference: number) {
    if (!timer || timer.isRunning) return;
    const fightMinutes = timer.fightSeconds / 60 + (kind === 'FIGHT' ? difference : 0);
    const restMinutes = timer.restSeconds / 60 + (kind === 'REST' ? difference : 0);
    setSaving(true);
    try {
      setTimer(await repository.setDurations(sessionId, fightMinutes, restMinutes));
      setClockMs(Date.now());
    } catch (error) {
      Alert.alert('Não foi possível alterar os tempos', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function confirmReset() {
    if (!timer) return;
    void resetTimer();
  }

  async function resetTimer() {
    setSaving(true);
    try {
      await cancelFightTimerAlerts(sessionId);
      setTimer(await repository.reset(sessionId));
      setClockMs(Date.now());
    } catch (error) {
      Alert.alert('Não foi possível reiniciar o cronómetro', getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  if (!timer) {
    return <View style={styles.card}><ActivityIndicator color={colors.black} /></View>;
  }

  const remainingSeconds = getVisibleRemainingSeconds(timer, clockMs);
  const fightMinutes = timer.fightSeconds / 60;
  const restMinutes = timer.restSeconds / 60;
  const phaseLabel = timer.phase === 'FIGHT' ? 'LUTA' : 'DESCANSO';

  return (
    <View style={styles.card}>
      <View style={styles.headingRow}>
        <View>
          <Text style={styles.eyebrow}>CRONÓMETRO</Text>
          <Text style={styles.phase}>{phaseLabel} {timer.periodNumber}</Text>
        </View>
        <View style={[styles.phaseBadge, timer.phase === 'REST' && styles.restBadge]}>
          <Text style={[styles.phaseBadgeText, timer.phase === 'REST' && styles.restBadgeText]}>
            {timer.isRunning ? 'A CONTAR' : 'EM PAUSA'}
          </Text>
        </View>
      </View>

      <Text style={styles.countdown}>{formatCountdown(remainingSeconds)}</Text>

      <View style={styles.durationRow}>
        <DurationControl
          label="Luta"
          minutes={fightMinutes}
          minimum={MIN_FIGHT_MINUTES}
          maximum={MAX_FIGHT_MINUTES}
          disabled={timer.isRunning || saving}
          onChange={(difference) => void changeDuration('FIGHT', difference)}
        />
        <DurationControl
          label="Descanso"
          minutes={restMinutes}
          minimum={MIN_REST_MINUTES}
          maximum={MAX_REST_MINUTES}
          disabled={timer.isRunning || saving}
          onChange={(difference) => void changeDuration('REST', difference)}
        />
      </View>

      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={() => void toggleTimer()}
          style={[styles.primaryButton, saving && styles.disabled]}
        >
          <Text style={styles.primaryButtonText}>{timer.isRunning ? 'Pausar' : 'Iniciar'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={confirmReset}
          style={[styles.resetButton, saving && styles.disabled]}
        >
          <Text style={styles.resetButtonText}>Reiniciar</Text>
        </Pressable>
      </View>

      <View style={styles.summaryRow}>
        <View>
          <Text style={styles.summaryValue}>{timer.completedFights}</Text>
          <Text style={styles.summaryLabel}>lutas concluídas nesta aula</Text>
        </View>
        {statistics && statistics.sessionCount > 0 ? (
          <View style={styles.averageBlock}>
            <Text style={styles.averageValue}>{statistics.averageFights.toFixed(1)}</Text>
            <Text style={styles.summaryLabel}>média por aula</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.hint}>A luta e o descanso alternam automaticamente. O telemóvel toca e vibra em cada mudança, mesmo com o ecrã bloqueado.</Text>
    </View>
  );
}

interface DurationControlProps {
  label: string;
  minutes: number;
  minimum: number;
  maximum: number;
  disabled: boolean;
  onChange: (difference: number) => void;
}

function DurationControl({ label, minutes, minimum, maximum, disabled, onChange }: DurationControlProps) {
  return (
    <View style={styles.durationControl}>
      <Text style={styles.durationLabel}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable
          accessibilityLabel={`Diminuir tempo de ${label.toLowerCase()}`}
          disabled={disabled || minutes <= minimum}
          onPress={() => onChange(-1)}
          style={[styles.stepButton, (disabled || minutes <= minimum) && styles.disabled]}
        >
          <Text style={styles.stepButtonText}>−</Text>
        </Pressable>
        <Text style={styles.minutes}>{minutes} min</Text>
        <Pressable
          accessibilityLabel={`Aumentar tempo de ${label.toLowerCase()}`}
          disabled={disabled || minutes >= maximum}
          onPress={() => onChange(1)}
          style={[styles.stepButton, (disabled || minutes >= maximum) && styles.disabled]}
        >
          <Text style={styles.stepButtonText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

const styles = StyleSheet.create({
  card: {
    marginTop: 14,
    marginBottom: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  headingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { color: colors.gray500, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  phase: { color: colors.black, fontSize: 18, fontWeight: '900', marginTop: 2 },
  phaseBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20, backgroundColor: colors.black },
  restBadge: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.black },
  phaseBadgeText: { color: colors.white, fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  restBadgeText: { color: colors.black },
  countdown: {
    color: colors.black,
    fontSize: 58,
    lineHeight: 66,
    fontWeight: '900',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    marginVertical: 4,
  },
  durationRow: { flexDirection: 'row', gap: 8 },
  durationControl: { flex: 1, padding: 8, borderRadius: 10, backgroundColor: colors.gray100 },
  durationLabel: { color: colors.gray700, fontSize: 10, fontWeight: '800', textAlign: 'center', marginBottom: 5 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepButton: { width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: colors.gray300, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.white },
  stepButtonText: { color: colors.black, fontSize: 20, lineHeight: 22, fontWeight: '800' },
  minutes: { color: colors.black, fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'] },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  primaryButton: { flex: 2, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: colors.black },
  primaryButtonText: { color: colors.white, fontSize: 14, fontWeight: '900' },
  resetButton: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.black, borderRadius: 10, backgroundColor: colors.white },
  resetButtonText: { color: colors.black, fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.4 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.gray200 },
  summaryValue: { color: colors.black, fontSize: 22, fontWeight: '900' },
  averageBlock: { alignItems: 'flex-end' },
  averageValue: { color: colors.black, fontSize: 18, fontWeight: '900' },
  summaryLabel: { color: colors.gray500, fontSize: 10, marginTop: 1 },
  hint: { color: colors.gray500, fontSize: 10, lineHeight: 14, marginTop: 9 },
});
