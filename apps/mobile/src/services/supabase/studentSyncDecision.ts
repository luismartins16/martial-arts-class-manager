export type StudentSyncDecision =
  | 'NONE'
  | 'PUSH'
  | 'PULL'
  | 'PUSH_CONFLICT'
  | 'PULL_CONFLICT';

export interface LocalStudentSyncState {
  pending: boolean;
  updatedAt: string;
  syncedAt: string | null;
  remoteUpdatedAt: string | null;
}

export interface RemoteStudentSyncState {
  updatedAt: string;
}

function timestamp(value: string | null): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function decideStudentSync(
  local: LocalStudentSyncState,
  remote: RemoteStudentSyncState,
): StudentSyncDecision {
  const baseline = local.remoteUpdatedAt ?? local.syncedAt;
  const remoteChanged = timestamp(remote.updatedAt) > timestamp(baseline);

  if (!local.pending) return remoteChanged ? 'PULL' : 'NONE';
  if (!remoteChanged) return 'PUSH';

  return timestamp(remote.updatedAt) >= timestamp(local.updatedAt)
    ? 'PULL_CONFLICT'
    : 'PUSH_CONFLICT';
}

export type ProtectedProfileSyncDecision = 'HOLD' | 'PULL' | 'PUSH' | 'NONE';

export function decideProtectedProfileSync(
  local: LocalStudentSyncState & { review: number; linked: boolean },
  remote: RemoteStudentSyncState | undefined,
): ProtectedProfileSyncDecision {
  if (local.review === 2) return remote && !local.pending ? 'PULL' : 'HOLD';
  if (local.review === 1) return 'HOLD';
  if (!remote) return local.linked || !local.pending ? 'HOLD' : 'PUSH';
  if (local.pending) {
    return local.remoteUpdatedAt === remote.updatedAt ? 'PUSH' : 'HOLD';
  }
  return local.remoteUpdatedAt === remote.updatedAt ? 'NONE' : 'PULL';
}
