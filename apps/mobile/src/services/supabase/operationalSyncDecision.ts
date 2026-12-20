export interface OperationalVersionState {
  localUpdatedAt: string;
  remoteUpdatedAt: string;
  baselineRemoteUpdatedAt: string | null;
  localPending: boolean;
}

function timestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function remoteOperationalVersionWins(
  state: OperationalVersionState,
): boolean {
  if (!state.localPending) return true;

  const remote = timestamp(state.remoteUpdatedAt);
  const baseline = state.baselineRemoteUpdatedAt
    ? timestamp(state.baselineRemoteUpdatedAt)
    : 0;

  if (baseline > 0 && remote <= baseline) return false;
  return remote > timestamp(state.localUpdatedAt);
}
