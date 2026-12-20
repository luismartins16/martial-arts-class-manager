import { describe, expect, it, vi } from 'vitest';

import {
  isOfflineAuthorizationFresh,
  OFFLINE_AUTHORIZATION_MAX_AGE_MS,
  parseOfflineAuthorization,
  scheduleOfflineAuthorizationExpiry,
} from './offlineAuthorization';

describe('autorização offline', () => {
  it('recupera uma autorização válida', () => {
    expect(
      parseOfflineAuthorization(
        JSON.stringify({
          userId: 'teacher-id',
          verifiedAt: '2026-08-27T20:00:00.000Z',
        }),
      ),
    ).toEqual({
      userId: 'teacher-id',
      verifiedAt: '2026-08-27T20:00:00.000Z',
    });
  });

  it('recusa dados incompletos ou corrompidos', () => {
    expect(parseOfflineAuthorization(null)).toBeNull();
    expect(parseOfflineAuthorization('{not-json')).toBeNull();
    expect(
      parseOfflineAuthorization(
        JSON.stringify({ userId: 'teacher-id' }),
      ),
    ).toBeNull();
  });

  it('expira a autorização offline ao fim de 14 dias', () => {
    const authorization = {
      userId: 'teacher-id',
      verifiedAt: '2026-08-27T20:00:00.000Z',
    };
    const verifiedAt = Date.parse(authorization.verifiedAt);
    expect(isOfflineAuthorizationFresh(authorization, verifiedAt + OFFLINE_AUTHORIZATION_MAX_AGE_MS)).toBe(true);
    expect(isOfflineAuthorizationFresh(authorization, verifiedAt + OFFLINE_AUTHORIZATION_MAX_AGE_MS + 1)).toBe(false);
  });

  it('dispara o bloqueio com a aplicação aberta no fim da autorização', () => {
    vi.useFakeTimers();
    try {
      const verifiedAt = '2026-11-14T12:00:00Z';
      vi.setSystemTime(new Date(verifiedAt));
      const lock = vi.fn();
      scheduleOfflineAuthorizationExpiry(verifiedAt, lock);
      vi.advanceTimersByTime(OFFLINE_AUTHORIZATION_MAX_AGE_MS);
      expect(lock).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(lock).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
