import type { SQLiteDatabase } from 'expo-sqlite';

import {
  advanceExpiredFightTimer,
  DEFAULT_FIGHT_SECONDS,
  DEFAULT_REST_SECONDS,
  getVisibleRemainingSeconds,
  MAX_FIGHT_MINUTES,
  MAX_REST_MINUTES,
  MIN_FIGHT_MINUTES,
  MIN_REST_MINUTES,
  restartFightTimerClock,
  type FightTimerState,
} from '../../domain/fightTimer';
import type { StudentGroup } from '../../domain/types';

interface FightTimerRow {
  session_id: string;
  fight_seconds: number;
  rest_seconds: number;
  phase: FightTimerState['phase'];
  period_number: number;
  completed_fights: number;
  remaining_seconds: number;
  is_running: number;
  phase_ends_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FightTimerStatistics {
  sessionCount: number;
  averageFights: number;
}

function mapTimer(row: FightTimerRow): FightTimerState {
  return {
    sessionId: row.session_id,
    fightSeconds: row.fight_seconds,
    restSeconds: row.rest_seconds,
    phase: row.phase,
    periodNumber: row.period_number,
    completedFights: row.completed_fights,
    remainingSeconds: row.remaining_seconds,
    isRunning: row.is_running === 1,
    phaseEndsAt: row.phase_ends_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function assertMinutes(value: number, min: number, max: number, label: string) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} deve estar entre ${min} e ${max} minutos.`);
  }
}

export class SessionTimerRepository {
  constructor(
    private readonly db: SQLiteDatabase,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getOrCreate(sessionId: string): Promise<FightTimerState> {
    const timestamp = this.now().toISOString();
    await this.db.runAsync(
      `INSERT OR IGNORE INTO session_timers (
         session_id, fight_seconds, rest_seconds, phase, period_number,
         completed_fights, remaining_seconds, is_running, phase_ends_at,
         created_at, updated_at
       ) VALUES (?, ?, ?, 'FIGHT', 1, 0, ?, 0, NULL, ?, ?)`,
      sessionId,
      DEFAULT_FIGHT_SECONDS,
      DEFAULT_REST_SECONDS,
      DEFAULT_FIGHT_SECONDS,
      timestamp,
      timestamp,
    );
    const timer = await this.get(sessionId);
    if (!timer) throw new Error('Não foi possível criar o cronómetro desta aula.');
    return timer;
  }

  async get(sessionId: string): Promise<FightTimerState | null> {
    const row = await this.db.getFirstAsync<FightTimerRow>(
      'SELECT * FROM session_timers WHERE session_id = ?',
      sessionId,
    );
    return row ? mapTimer(row) : null;
  }

  async setDurations(
    sessionId: string,
    fightMinutes: number,
    restMinutes: number,
  ): Promise<FightTimerState> {
    assertMinutes(fightMinutes, MIN_FIGHT_MINUTES, MAX_FIGHT_MINUTES, 'O tempo de luta');
    assertMinutes(restMinutes, MIN_REST_MINUTES, MAX_REST_MINUTES, 'O descanso');
    const current = await this.getOrCreate(sessionId);
    if (current.isRunning) throw new Error('Pausa o cronómetro antes de alterar os tempos.');

    const fightSeconds = fightMinutes * 60;
    const restSeconds = restMinutes * 60;
    const remainingSeconds = current.phase === 'FIGHT' ? fightSeconds : restSeconds;
    const timestamp = this.now().toISOString();
    await this.db.runAsync(
      `UPDATE session_timers
       SET fight_seconds = ?, rest_seconds = ?, remaining_seconds = ?, updated_at = ?
       WHERE session_id = ?`,
      fightSeconds,
      restSeconds,
      remainingSeconds,
      timestamp,
      sessionId,
    );
    return { ...current, fightSeconds, restSeconds, remainingSeconds, updatedAt: timestamp };
  }

  async start(sessionId: string): Promise<FightTimerState> {
    const current = await this.getOrCreate(sessionId);
    if (current.isRunning) return current;
    const now = this.now();
    const duration = current.phase === 'FIGHT' ? current.fightSeconds : current.restSeconds;
    const remainingSeconds = current.remainingSeconds > 0 ? current.remainingSeconds : duration;
    const phaseEndsAt = new Date(now.getTime() + remainingSeconds * 1000).toISOString();
    const timestamp = now.toISOString();
    const next = { ...current, remainingSeconds, isRunning: true, phaseEndsAt, updatedAt: timestamp };
    await this.persist(next);
    return next;
  }

  async pause(sessionId: string): Promise<FightTimerState | null> {
    const current = await this.get(sessionId);
    if (!current) return null;
    const now = this.now();
    const advanced = advanceExpiredFightTimer(current, now.getTime()).state;
    const next = {
      ...advanced,
      remainingSeconds: getVisibleRemainingSeconds(advanced, now.getTime()),
      isRunning: false,
      phaseEndsAt: null,
      updatedAt: now.toISOString(),
    };
    await this.persist(next);
    return next;
  }

  async advance(sessionId: string): Promise<{ state: FightTimerState; transitions: number }> {
    const current = await this.getOrCreate(sessionId);
    const now = this.now();
    const result = advanceExpiredFightTimer(current, now.getTime());
    if (result.state !== current) {
      result.state.updatedAt = now.toISOString();
      await this.persist(result.state);
    }
    return result;
  }

  async reset(sessionId: string): Promise<FightTimerState> {
    const current = await this.getOrCreate(sessionId);
    const timestamp = this.now().toISOString();
    const next = restartFightTimerClock(current, timestamp);
    await this.persist(next);
    return next;
  }

  async getStatistics(group: StudentGroup): Promise<FightTimerStatistics> {
    const row = await this.db.getFirstAsync<{ session_count: number; average_fights: number | null }>(
      `SELECT COUNT(*) AS session_count, AVG(st.completed_fights) AS average_fights
       FROM session_timers st
       JOIN class_sessions cs ON cs.id = st.session_id
       WHERE COALESCE(cs.class_group, cs.student_group) = ? AND cs.status = 'COMPLETED'`,
      group,
    );
    return {
      sessionCount: row?.session_count ?? 0,
      averageFights: row?.average_fights ?? 0,
    };
  }

  private async persist(timer: FightTimerState): Promise<void> {
    await this.db.runAsync(
      `UPDATE session_timers
       SET fight_seconds = ?, rest_seconds = ?, phase = ?, period_number = ?,
           completed_fights = ?, remaining_seconds = ?, is_running = ?,
           phase_ends_at = ?, updated_at = ?
       WHERE session_id = ?`,
      timer.fightSeconds,
      timer.restSeconds,
      timer.phase,
      timer.periodNumber,
      timer.completedFights,
      timer.remainingSeconds,
      timer.isRunning ? 1 : 0,
      timer.phaseEndsAt,
      timer.updatedAt,
      timer.sessionId,
    );
  }
}
