import type { SQLiteDatabase } from 'expo-sqlite';

import {
  toLegacyStorageGroup,
  type BeltColor,
  type StudentGroup,
  type StudentStatus,
} from '../../domain/types';

import { decideProtectedProfileSync } from './studentSyncDecision';
import { buildRemoteSourceKey, isUuid } from './studentSyncIdentity';

interface LocalStudentSyncRow {
  id: string;
  source_key: string | null;
  remote_id: string | null;
  name: string;
  student_group: 'KIDS' | 'ADULTS';
  class_group: StudentGroup | null;
  birth_year: number | null;
  birth_year_review_required: number;
  has_team_kimono: number;
  started_at: string | null;
  last_graduated_at: string | null;
  belt_color: BeltColor | null;
  belt_degrees: number;
  status: StudentStatus;
  archived_at: string | null;
  archive_reason: string | null;
  notes: string | null;
  deleted_at: string | null;
  sync_pending: number;
  profile_sync_review: number;
  synced_at: string | null;
  remote_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RemoteStudentRow {
  id: string;
  source_key: string | null;
  name: string;
  student_group: StudentGroup;
  birth_year: number | null;
  birth_year_review_required: boolean;
  has_team_kimono: boolean;
  started_at: string | null;
  last_graduated_at: string | null;
  belt_color: BeltColor | null;
  belt_degrees: number;
  status: StudentStatus;
  archived_at: string | null;
  archive_reason: string | null;
  notes: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

const REMOTE_COLUMNS = [
  'id',
  'source_key',
  'name',
  'student_group',
  'birth_year',
  'birth_year_review_required',
  'has_team_kimono',
  'started_at',
  'last_graduated_at',
  'belt_color',
  'belt_degrees',
  'status',
  'archived_at',
  'archive_reason',
  'notes',
  'deleted_at',
  'created_at',
  'updated_at',
].join(',');

const LOCAL_COLUMNS = `${REMOTE_COLUMNS},remote_id,class_group,sync_pending,profile_sync_review,synced_at,remote_updated_at`;

export interface StudentSyncStatus {
  total: number;
  pending: number;
  synced: number;
  lastSyncedAt: string | null;
  reviewRequired: number;
}

export interface StudentSyncResult extends StudentSyncStatus {
  uploaded: number;
  downloaded: number;
  conflicts: number;
  failedUploads: number;
}

export async function getStudentSyncStatus(database: SQLiteDatabase): Promise<StudentSyncStatus> {
  const row = await database.getFirstAsync<{
    total: number;
    pending: number;
    synced: number;
    last_synced_at: string | null;
    review_required: number;
  }>(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN sync_pending = 1 THEN 1 ELSE 0 END), 0) AS pending,
      COALESCE(SUM(CASE WHEN sync_pending = 0 THEN 1 ELSE 0 END), 0) AS synced,
      MAX(synced_at) AS last_synced_at,
      COALESCE(SUM(CASE WHEN profile_sync_review = 1 THEN 1 ELSE 0 END), 0) AS review_required
    FROM students
  `);

  return {
    total: row?.total ?? 0,
    pending: row?.pending ?? 0,
    synced: row?.synced ?? 0,
    lastSyncedAt: row?.last_synced_at ?? null,
    reviewRequired: row?.review_required ?? 0,
  };
}

function remoteMatch(
  local: LocalStudentSyncRow,
  remoteById: Map<string, RemoteStudentRow>,
  remoteBySourceKey: Map<string, RemoteStudentRow>,
): RemoteStudentRow | undefined {
  if (local.remote_id) {
    return remoteById.get(local.remote_id);
  }
  if (isUuid(local.id) && remoteById.has(local.id)) {
    return remoteById.get(local.id);
  }
  return remoteBySourceKey.get(buildRemoteSourceKey(local));
}

function remotePayload(local: LocalStudentSyncRow, isNew: boolean) {
  return {
    ...(isNew ? { source_key: buildRemoteSourceKey(local) } : {}),
    name: local.name.trim(),
    student_group: local.class_group ?? local.student_group,
    birth_year: local.birth_year,
    has_team_kimono: local.has_team_kimono === 1,
    started_at: local.started_at,
    last_graduated_at: local.last_graduated_at,
    belt_color: local.belt_color,
    belt_degrees: local.belt_degrees,
    status: local.status,
    archived_at: local.archived_at,
    archive_reason: local.archive_reason,
    notes: local.notes,
    deleted_at: local.deleted_at,
  };
}

function hasPendingSportingChanges(local: LocalStudentSyncRow, remote: RemoteStudentRow) {
  const { name: _name, birth_year: _year, ...sporting } = remotePayload(local, false);
  return (Object.keys(sporting) as Array<keyof typeof sporting>).some(
    (field) => sporting[field] !== remote[field],
  );
}

async function applyRemoteStudent(
  database: SQLiteDatabase,
  local: LocalStudentSyncRow,
  remote: RemoteStudentRow,
  syncedAt: string,
): Promise<void> {
  await database.runAsync(
    `UPDATE students
     SET source_key = ?, remote_id = ?, name = ?, student_group = ?, class_group = ?,
         birth_year = ?, birth_year_review_required = ?, has_team_kimono = ?, started_at = ?,
         last_graduated_at = ?,
         belt_color = ?, belt_degrees = ?, status = ?, archived_at = ?,
         archive_reason = ?, notes = ?, deleted_at = ?, sync_pending = 0, profile_sync_review = 0,
         synced_at = ?, remote_updated_at = ?, updated_at = ?
     WHERE id = ? AND updated_at = ? AND profile_sync_review = ?`,
    remote.source_key,
    remote.id,
    remote.name,
    toLegacyStorageGroup(remote.student_group),
    remote.student_group,
    remote.birth_year,
    remote.birth_year_review_required ? 1 : 0,
    remote.has_team_kimono ? 1 : 0,
    remote.started_at,
    remote.last_graduated_at,
    remote.belt_color,
    remote.belt_degrees,
    remote.status,
    remote.archived_at,
    remote.archive_reason,
    remote.notes,
    remote.deleted_at,
    syncedAt,
    remote.updated_at,
    remote.updated_at,
    local.id,
    local.updated_at,
    local.profile_sync_review,
  );
}

async function holdProfile(
  database: SQLiteDatabase,
  local: LocalStudentSyncRow,
  remote: RemoteStudentRow | undefined,
) {
  // Rebase identity from the authoritative server while retaining unsent
  // sporting fields and the local ID referenced by attendance and assessments.
  const replaceIdentity = local.profile_sync_review === 2 && remote !== undefined;
  await database.runAsync(
    `UPDATE students SET profile_sync_review = 1,
        remote_id = ?, remote_updated_at = ?, name = ?, birth_year = ?,
        birth_year_review_required = ?
     WHERE id = ? AND updated_at = ? AND profile_sync_review = ?`,
    remote?.id ?? local.remote_id,
    remote?.updated_at ?? local.remote_updated_at,
    replaceIdentity ? remote.name : local.name,
    replaceIdentity ? (remote.birth_year ?? local.birth_year) : local.birth_year,
    replaceIdentity ? Number(remote.birth_year_review_required) : local.birth_year_review_required,
    local.id,
    local.updated_at,
    local.profile_sync_review,
  );
}

async function insertRemoteStudent(
  database: SQLiteDatabase,
  remote: RemoteStudentRow,
  syncedAt: string,
): Promise<void> {
  await database.runAsync(
    `INSERT INTO students (
       id, source_key, name, student_group, class_group, birth_year,
       birth_year_review_required, has_team_kimono, started_at,
       last_graduated_at, belt_color, belt_degrees, status, archived_at,
       archive_reason, notes, deleted_at, remote_id, sync_pending, synced_at,
       remote_updated_at, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
    remote.id,
    remote.source_key,
    remote.name,
    toLegacyStorageGroup(remote.student_group),
    remote.student_group,
    remote.birth_year,
    remote.birth_year_review_required ? 1 : 0,
    remote.has_team_kimono ? 1 : 0,
    remote.started_at,
    remote.last_graduated_at,
    remote.belt_color,
    remote.belt_degrees,
    remote.status,
    remote.archived_at,
    remote.archive_reason,
    remote.notes,
    remote.deleted_at,
    remote.id,
    syncedAt,
    remote.updated_at,
    remote.created_at,
    remote.updated_at,
  );
}

// This port has no network implementation. Only a synthetic test double is provided.
export interface ProfileReplica {
  activeTeacher(): Promise<boolean>;
  list(): Promise<RemoteStudentRow[]>;
  save(
    id: string,
    expected: string | null,
    patch: ReturnType<typeof remotePayload>,
  ): Promise<RemoteStudentRow | null>;
}

export async function reconcileProfiles(
  database: SQLiteDatabase,
  replica: ProfileReplica,
  createId: () => string,
): Promise<StudentSyncResult> {
  if (!(await replica.activeTeacher())) throw Error('Acesso recusado.');
  const [localStudents, remoteStudents] = await Promise.all([
    database.getAllAsync<LocalStudentSyncRow>(`SELECT ${LOCAL_COLUMNS} FROM students`),
    replica.list(),
  ]);
  const remoteById = new Map(remoteStudents.map((student) => [student.id, student]));
  const remoteBySourceKey = new Map(
    remoteStudents
      .filter((student) => student.source_key)
      .map((student) => [student.source_key as string, student]),
  );
  const matchedRemoteIds = new Set<string>();
  const toUpload: Array<{ local: LocalStudentSyncRow; remote: RemoteStudentRow | undefined }> = [];
  const toDownload: Array<{ local: LocalStudentSyncRow; remote: RemoteStudentRow }> = [];
  const held: Array<{ local: LocalStudentSyncRow; remote: RemoteStudentRow | undefined }> = [];
  let conflicts = 0;

  for (const local of localStudents) {
    const remote = remoteMatch(local, remoteById, remoteBySourceKey);
    if (remote) matchedRemoteIds.add(remote.id);
    const yearToReview =
      local.profile_sync_review === 2 && remote?.birth_year === null && local.birth_year !== null;
    const pending =
      yearToReview ||
      (local.sync_pending === 1 &&
        !(local.profile_sync_review === 2 && remote && !hasPendingSportingChanges(local, remote)));
    if (
      local.profile_sync_review === 0 &&
      pending &&
      remote &&
      !hasPendingSportingChanges(local, remote) &&
      local.name.trim() === remote.name &&
      local.birth_year === remote.birth_year
    ) {
      toDownload.push({ local, remote });
      continue;
    }
    const decision = decideProtectedProfileSync(
      {
        pending,
        updatedAt: local.updated_at,
        syncedAt: local.synced_at,
        remoteUpdatedAt: local.remote_updated_at,
        review: local.profile_sync_review,
        linked: local.remote_id !== null,
      },
      remote && { updatedAt: remote.updated_at },
    );
    if (decision === 'HOLD') {
      held.push({ local, remote });
      if (local.profile_sync_review === 0) conflicts += 1;
    } else if (decision === 'PUSH') {
      toUpload.push({ local, remote });
    } else if (decision === 'PULL' && remote) {
      toDownload.push({ local, remote });
    }
  }

  const remoteOnly = remoteStudents.filter((remote) => !matchedRemoteIds.has(remote.id));
  const syncedAt = new Date().toISOString();
  // Local links must be in place even when a profile write is rejected.
  await database.withExclusiveTransactionAsync(async (transaction) => {
    for (const item of toDownload) {
      await applyRemoteStudent(transaction, item.local, item.remote, syncedAt);
    }
    for (const remote of remoteOnly) {
      await insertRemoteStudent(transaction, remote, syncedAt);
    }
    for (const item of held) {
      await holdProfile(transaction, item.local, item.remote);
    }
  });

  let uploaded = 0;
  let failedUploads = 0;
  for (const { local, remote } of toUpload) {
    const data = await replica.save(
      remote?.id ?? (isUuid(local.id) ? local.id : createId()),
      remote?.updated_at ?? null,
      remotePayload(local, !remote),
    );
    if (!data) {
      failedUploads += 1;
      continue;
    }
    await applyRemoteStudent(database, local, data as RemoteStudentRow, syncedAt);
    uploaded += 1;
  }

  await database.runAsync(
    `INSERT INTO app_metadata (metadata_key, metadata_value, updated_at)
       VALUES ('students_last_sync', ?, ?)
       ON CONFLICT(metadata_key) DO UPDATE SET
         metadata_value = excluded.metadata_value,
         updated_at = excluded.updated_at`,
    JSON.stringify({
      uploaded,
      downloaded: toDownload.length + remoteOnly.length,
      conflicts,
    }),
    syncedAt,
  );

  return {
    ...(await getStudentSyncStatus(database)),
    uploaded,
    downloaded: toDownload.length + remoteOnly.length,
    conflicts,
    failedUploads,
  };
}
