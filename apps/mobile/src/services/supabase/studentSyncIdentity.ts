export interface LocalStudentIdentity {
  id: string;
  source_key: string | null;
}

export function buildRemoteSourceKey(student: LocalStudentIdentity): string {
  if (!student.source_key) return `mobile:${student.id}`;
  if (/^(excel|mobile|web):/.test(student.source_key)) {
    return student.source_key;
  }
  return `excel:${student.source_key}`;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
