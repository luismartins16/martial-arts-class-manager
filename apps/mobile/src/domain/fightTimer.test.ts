import { describe, expect, it } from 'vitest';

import {
  advanceExpiredFightTimer,
  formatCountdown,
  getVisibleRemainingSeconds,
  restartFightTimerClock,
  type FightTimerState,
} from './fightTimer';

function timer(overrides: Partial<FightTimerState> = {}): FightTimerState {
  return {
    sessionId: 'session-1',
    fightSeconds: 300,
    restSeconds: 60,
    phase: 'FIGHT',
    periodNumber: 1,
    completedFights: 0,
    remainingSeconds: 300,
    isRunning: true,
    phaseEndsAt: '2026-09-08T18:05:00.000Z',
    createdAt: '2026-09-08T18:00:00.000Z',
    updatedAt: '2026-09-08T18:00:00.000Z',
    ...overrides,
  };
}

describe('cronómetro de luta', () => {
  it('formata a contagem decrescente', () => {
    expect(formatCountdown(300)).toBe('05:00');
    expect(formatCountdown(9)).toBe('00:09');
    expect(formatCountdown(-1)).toBe('00:00');
  });

  it('calcula o tempo visível sem escrever na base de dados a cada segundo', () => {
    expect(getVisibleRemainingSeconds(timer(), Date.parse('2026-09-08T18:03:30.000Z'))).toBe(90);
  });

  it('passa automaticamente de luta para descanso e conta a luta', () => {
    const result = advanceExpiredFightTimer(timer(), Date.parse('2026-09-08T18:05:00.000Z'));
    expect(result.transitions).toBe(1);
    expect(result.state.phase).toBe('REST');
    expect(result.state.periodNumber).toBe(1);
    expect(result.state.completedFights).toBe(1);
    expect(result.state.remainingSeconds).toBe(60);
  });

  it('passa do descanso para a luta seguinte', () => {
    const result = advanceExpiredFightTimer(timer({
      phase: 'REST',
      completedFights: 1,
      remainingSeconds: 60,
      phaseEndsAt: '2026-09-08T18:06:00.000Z',
    }), Date.parse('2026-09-08T18:06:00.000Z'));
    expect(result.state.phase).toBe('FIGHT');
    expect(result.state.periodNumber).toBe(2);
    expect(result.state.completedFights).toBe(1);
    expect(result.state.remainingSeconds).toBe(300);
  });

  it('recupera várias transições depois de a app ficar em segundo plano', () => {
    const result = advanceExpiredFightTimer(timer(), Date.parse('2026-09-08T18:11:00.000Z'));
    expect(result.transitions).toBe(3);
    expect(result.state.phase).toBe('REST');
    expect(result.state.periodNumber).toBe(2);
    expect(result.state.completedFights).toBe(2);
  });

  it('não inventa lutas se o cronómetro ficar esquecido até ao dia seguinte', () => {
    const result = advanceExpiredFightTimer(timer(), Date.parse('2026-09-09T18:05:00.000Z'));
    expect(result.transitions).toBe(0);
    expect(result.state.completedFights).toBe(0);
    expect(result.state.isRunning).toBe(false);
    expect(result.state.remainingSeconds).toBe(0);
  });

  it('reinicia apenas o relógio e conserva a fase e a contagem de lutas', () => {
    const result = restartFightTimerClock(timer({
      phase: 'REST',
      periodNumber: 4,
      completedFights: 4,
      remainingSeconds: 17,
      phaseEndsAt: '2026-09-08T18:30:00.000Z',
    }), '2026-09-08T18:29:43.000Z');

    expect(result.phase).toBe('REST');
    expect(result.periodNumber).toBe(4);
    expect(result.completedFights).toBe(4);
    expect(result.remainingSeconds).toBe(60);
    expect(result.isRunning).toBe(false);
    expect(result.phaseEndsAt).toBeNull();
  });
});
