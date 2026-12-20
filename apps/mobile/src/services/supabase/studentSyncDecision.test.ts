import { describe, expect, it } from 'vitest';

import { decideProtectedProfileSync, decideStudentSync } from './studentSyncDecision';

describe('decideStudentSync', () => {
  it('descarrega uma alteração web posterior à última sincronização', () => {
    expect(decideStudentSync({
      pending: false,
      updatedAt: '2026-08-20T10:00:00Z',
      syncedAt: '2026-08-20T10:00:00Z',
      remoteUpdatedAt: '2026-08-20T09:59:00Z',
    }, { updatedAt: '2026-08-21T10:00:00Z' })).toBe('PULL');
  });

  it('envia uma alteração mobile quando a web não mudou', () => {
    expect(decideStudentSync({
      pending: true,
      updatedAt: '2026-08-22T10:00:00Z',
      syncedAt: '2026-08-20T10:00:00Z',
      remoteUpdatedAt: '2026-08-20T09:59:00Z',
    }, { updatedAt: '2026-08-20T09:59:00Z' })).toBe('PUSH');
  });

  it('escolhe a web quando ambos mudaram e a web é mais recente', () => {
    expect(decideStudentSync({
      pending: true,
      updatedAt: '2026-08-22T10:00:00Z',
      syncedAt: '2026-08-20T10:00:00Z',
      remoteUpdatedAt: '2026-08-20T09:59:00Z',
    }, { updatedAt: '2026-08-23T10:00:00Z' })).toBe('PULL_CONFLICT');
  });

  it('escolhe o mobile quando ambos mudaram e o mobile é mais recente', () => {
    expect(decideStudentSync({
      pending: true,
      updatedAt: '2026-08-24T10:00:00Z',
      syncedAt: '2026-08-20T10:00:00Z',
      remoteUpdatedAt: '2026-08-20T09:59:00Z',
    }, { updatedAt: '2026-08-23T10:00:00Z' })).toBe('PUSH_CONFLICT');
  });
});

describe('sincronização protegida de perfis', () => {
  const oldVersion = '2026-11-13T12:00:00+00:00';
  const current = { updatedAt: '2026-11-14T12:00:00+00:00' };
  const local = { pending: true, updatedAt: '2026-11-15T12:00:00Z', syncedAt: null,
    remoteUpdatedAt: oldVersion, review: 0, linked: true };

  it('retém cache legada e conflitos, independentemente do relógio local', () => {
    expect(decideProtectedProfileSync({ ...local, review: 2 }, current)).toBe('HOLD');
    expect(decideProtectedProfileSync(local, current)).toBe('HOLD');
    expect(decideProtectedProfileSync({ ...local, pending: false, review: 2 }, current)).toBe('PULL');
  });

  it('guarda perfis revistos apenas a partir da versão recebida', () => {
    expect(decideProtectedProfileSync({ ...local, remoteUpdatedAt: current.updatedAt }, current)).toBe('PUSH');
    expect(decideProtectedProfileSync({ ...local, linked: false, review: 2 }, undefined)).toBe('HOLD');
    expect(decideProtectedProfileSync({ ...local, linked: false }, undefined)).toBe('PUSH');
    expect(decideProtectedProfileSync(local, undefined)).toBe('HOLD');
  });
});
