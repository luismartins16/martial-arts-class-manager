export type FightTimerPhase = 'FIGHT' | 'REST';

export interface FightTimerState {
  sessionId: string;
  fightSeconds: number;
  restSeconds: number;
  phase: FightTimerPhase;
  periodNumber: number;
  completedFights: number;
  remainingSeconds: number;
  isRunning: boolean;
  phaseEndsAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FightTimerAdvance {
  state: FightTimerState;
  transitions: number;
}

export const DEFAULT_FIGHT_SECONDS = 5 * 60;
export const DEFAULT_REST_SECONDS = 60;
export const MIN_FIGHT_MINUTES = 1;
export const MAX_FIGHT_MINUTES = 10;
export const MIN_REST_MINUTES = 1;
export const MAX_REST_MINUTES = 5;

const MAX_AUTOMATIC_TRANSITIONS = 200;
const MAX_UNATTENDED_TIMER_MS = 6 * 60 * 60 * 1000;

export function formatCountdown(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function getVisibleRemainingSeconds(
  state: FightTimerState,
  nowMs = Date.now(),
): number {
  if (!state.isRunning || !state.phaseEndsAt) return state.remainingSeconds;
  const phaseEndMs = Date.parse(state.phaseEndsAt);
  if (!Number.isFinite(phaseEndMs)) return state.remainingSeconds;
  return Math.max(0, Math.ceil((phaseEndMs - nowMs) / 1000));
}

export function restartFightTimerClock(
  state: FightTimerState,
  updatedAt = new Date().toISOString(),
): FightTimerState {
  return {
    ...state,
    remainingSeconds: state.phase === 'FIGHT' ? state.fightSeconds : state.restSeconds,
    isRunning: false,
    phaseEndsAt: null,
    updatedAt,
  };
}

export function advanceExpiredFightTimer(
  state: FightTimerState,
  nowMs = Date.now(),
): FightTimerAdvance {
  if (!state.isRunning || !state.phaseEndsAt) return { state, transitions: 0 };

  let phaseEndMs = Date.parse(state.phaseEndsAt);
  if (!Number.isFinite(phaseEndMs) || phaseEndMs > nowMs) {
    return { state, transitions: 0 };
  }

  // Uma aula não deve criar dezenas de lutas fictícias se o professor se
  // esquecer do cronómetro ligado e só voltar a abrir a app no dia seguinte.
  if (nowMs - phaseEndMs > MAX_UNATTENDED_TIMER_MS) {
    return {
      state: {
        ...state,
        remainingSeconds: 0,
        isRunning: false,
        phaseEndsAt: null,
      },
      transitions: 0,
    };
  }

  let phase = state.phase;
  let periodNumber = state.periodNumber;
  let completedFights = state.completedFights;
  let transitions = 0;

  while (phaseEndMs <= nowMs && transitions < MAX_AUTOMATIC_TRANSITIONS) {
    if (phase === 'FIGHT') {
      completedFights += 1;
      phase = 'REST';
      phaseEndMs += state.restSeconds * 1000;
    } else {
      phase = 'FIGHT';
      periodNumber += 1;
      phaseEndMs += state.fightSeconds * 1000;
    }
    transitions += 1;
  }

  if (transitions === MAX_AUTOMATIC_TRANSITIONS && phaseEndMs <= nowMs) {
    const duration = phase === 'FIGHT' ? state.fightSeconds : state.restSeconds;
    return {
      state: {
        ...state,
        phase,
        periodNumber,
        completedFights,
        remainingSeconds: duration,
        isRunning: false,
        phaseEndsAt: null,
      },
      transitions,
    };
  }

  return {
    state: {
      ...state,
      phase,
      periodNumber,
      completedFights,
      remainingSeconds: Math.max(0, Math.ceil((phaseEndMs - nowMs) / 1000)),
      phaseEndsAt: new Date(phaseEndMs).toISOString(),
    },
    transitions,
  };
}
