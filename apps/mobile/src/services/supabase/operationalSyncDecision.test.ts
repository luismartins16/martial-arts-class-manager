import { describe, expect, it } from 'vitest';

import { remoteOperationalVersionWins } from './operationalSyncDecision';

describe('remoteOperationalVersionWins', () => {
  it('aceita sempre o servidor quando não existem alterações locais', () => {
    expect(remoteOperationalVersionWins({
      localUpdatedAt: '2026-08-28T11:00:00.000Z',
      remoteUpdatedAt: '2026-08-28T10:00:00.000Z',
      baselineRemoteUpdatedAt: '2026-08-28T10:00:00.000Z',
      localPending: false,
    })).toBe(true);
  });

  it('preserva uma alteração local quando o servidor não mudou desde o último sync', () => {
    expect(remoteOperationalVersionWins({
      localUpdatedAt: '2026-08-28T12:00:00.000Z',
      remoteUpdatedAt: '2026-08-28T10:00:00.000Z',
      baselineRemoteUpdatedAt: '2026-08-28T10:00:00.000Z',
      localPending: true,
    })).toBe(false);
  });

  it('aceita uma edição web mais recente', () => {
    expect(remoteOperationalVersionWins({
      localUpdatedAt: '2026-08-28T11:00:00.000Z',
      remoteUpdatedAt: '2026-08-28T12:00:00.000Z',
      baselineRemoteUpdatedAt: '2026-08-28T10:00:00.000Z',
      localPending: true,
    })).toBe(true);
  });

  it('preserva uma edição offline posterior à edição web', () => {
    expect(remoteOperationalVersionWins({
      localUpdatedAt: '2026-08-28T13:00:00.000Z',
      remoteUpdatedAt: '2026-08-28T12:00:00.000Z',
      baselineRemoteUpdatedAt: '2026-08-28T10:00:00.000Z',
      localPending: true,
    })).toBe(false);
  });
});
