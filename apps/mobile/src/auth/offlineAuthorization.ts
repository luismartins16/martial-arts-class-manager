const OFFLINE_AUTHORIZATION_KEY = 'demo.auth.offline-authorization.v2';
const LEGACY_OFFLINE_AUTHORIZATION_KEY = 'demo.auth.offline-authorization.v1';
export const OFFLINE_AUTHORIZATION_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export interface OfflineAuthorization {
  userId: string;
  verifiedAt: string;
}

export function parseOfflineAuthorization(
  value: string | null,
): OfflineAuthorization | null {
  if (!value) {
    return null;
  }

  try {
    const candidate = JSON.parse(value) as Partial<OfflineAuthorization>;
    if (
      typeof candidate.userId !== 'string' ||
      candidate.userId.length < 1 ||
      typeof candidate.verifiedAt !== 'string' ||
      Number.isNaN(Date.parse(candidate.verifiedAt))
    ) {
      return null;
    }

    return {
      userId: candidate.userId,
      verifiedAt: candidate.verifiedAt,
    };
  } catch {
    return null;
  }
}

export function loadOfflineAuthorization(
  now = Date.now(),
): OfflineAuthorization | null {
  const authorization = parseOfflineAuthorization(
    localStorage.getItem(OFFLINE_AUTHORIZATION_KEY),
  );
  if (!authorization) return null;
  if (!isOfflineAuthorizationFresh(authorization, now)) {
    clearOfflineAuthorization();
    return null;
  }
  return authorization;
}

export function isOfflineAuthorizationFresh(
  authorization: OfflineAuthorization,
  now = Date.now(),
): boolean {
  const age = now - Date.parse(authorization.verifiedAt);
  return age >= 0 && age <= OFFLINE_AUTHORIZATION_MAX_AGE_MS;
}

export function scheduleOfflineAuthorizationExpiry(
  verifiedAt: string,
  onExpired: () => void,
): ReturnType<typeof setTimeout> {
  const expiresAt = Date.parse(verifiedAt) + OFFLINE_AUTHORIZATION_MAX_AGE_MS + 1;
  return setTimeout(onExpired, Math.max(0, expiresAt - Date.now()));
}

export function saveOfflineAuthorization(
  authorization: OfflineAuthorization,
): void {
  localStorage.setItem(
    OFFLINE_AUTHORIZATION_KEY,
    JSON.stringify(authorization),
  );
  localStorage.removeItem(LEGACY_OFFLINE_AUTHORIZATION_KEY);
}

export function clearOfflineAuthorization(): void {
  localStorage.removeItem(OFFLINE_AUTHORIZATION_KEY);
  localStorage.removeItem(LEGACY_OFFLINE_AUTHORIZATION_KEY);
}
