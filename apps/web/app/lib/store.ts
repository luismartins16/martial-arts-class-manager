import type { WebStudent, WebStudentInput } from './students';
import type {
  WebSessionInput,
  WebExtraClass,
  WebRosterEntry,
  WebStudentMetric,
} from './operations';
import type { BackupSnapshot } from './backup';

type Session = WebSessionInput & { id: string; roster: WebRosterEntry[] };
interface State {
  students: WebStudent[];
  sessions: Session[];
  extras: WebExtraClass[];
}
const key = 'mat-club.demo.v1';
const stamp = () => new Date().toISOString();
function roster(students: WebStudent[], group: WebSessionInput['group']): WebRosterEntry[] {
  return students
    .filter((s) => s.status === 'ACTIVE' && s.group === group)
    .map((s) => ({
      studentId: s.id,
      name: s.name,
      status: 'UNMARKED',
      markedAt: null,
      behaviourScore: null,
      technicalScore: null,
      notes: null,
    }));
}
function fixture(): State {
  const students: WebStudent[] = Array.from({ length: 18 }, (_, i) => ({
    id: 'demo-' + i,
    name: 'Atleta ' + String(i + 1).padStart(2, '0'),
    group: (['KIDS_1', 'KIDS_2', 'ADULTS'] as const)[Math.floor(i / 6)],
    birthYear: new Date().getFullYear() - [5, 10, 26][Math.floor(i / 6)] - (i % 3),
    birthYearReviewRequired: false,
    start: new Date(Date.now() - (420 + i * 25) * 86400000).toISOString().slice(0, 10),
    lastGraduation: null,
    beltColor: i % 2 ? 'WHITE' : i >= 12 ? 'BLUE' : 'GREY',
    degrees: i % 5,
    hasTeamKimono: i % 3 !== 0,
    status: 'ACTIVE',
    archivedAt: null,
    notes: null,
    updatedAt: stamp(),
  }));
  const sessions: Session[] = [];
  for (const [index, group] of (['KIDS_1', 'KIDS_2', 'ADULTS'] as const).entries()) {
    for (let n = 0; n < 9; n++) {
      const date = new Date();
      date.setDate(date.getDate() - 1 - n * 3);
      date.setHours(18 + index, 0, 0, 0);
      const startsAt = date.toISOString();
      const rows = roster(students, group);
      if (n || index)
        rows.forEach((row, i) => {
          row.status = (i + n + index) % [5, 4, 7][index] ? 'PRESENT' : 'ABSENT';
          row.markedAt = startsAt;
          if (index < 2 && row.status === 'PRESENT') {
            row.behaviourScore = 3 + (i % 3);
            row.technicalScore = 2 + ((n + i) % 4);
          }
        });
      sessions.push({
        id: group + n,
        group,
        startsAt,
        title: 'Treino ' + (n + 1),
        status: n || index ? 'COMPLETED' : 'OPEN',
        roster: rows,
      });
    }
  }
  return { students, sessions, extras: [] };
}
function save(state: State) {
  localStorage.setItem(key, JSON.stringify(state));
}
export function resetDemo() {
  save(fixture());
}
function read(): State {
  const data = localStorage.getItem(key);
  if (data !== null) return JSON.parse(data);
  const state = fixture();
  save(state);
  return state;
}
export async function listStudents() {
  return read().students;
}
function validate(input: WebStudentInput) {
  if (
    input.name.trim().length < 2 ||
    input.name.length > 120 ||
    !Number.isInteger(input.degrees) ||
    input.degrees < 0 ||
    input.degrees > 4 ||
    (input.birthYear !== null &&
      (!Number.isInteger(input.birthYear) ||
        input.birthYear < 1901 ||
        input.birthYear > new Date().getFullYear()))
  )
    throw Error('Perfil inválido.');
}
export async function createStudent(input: WebStudentInput) {
  validate(input);
  const state = read();
  const student: WebStudent = {
    ...input,
    name: input.name.trim(),
    hasTeamKimono: input.hasTeamKimono ?? false,
    id: crypto.randomUUID(),
    updatedAt: stamp(),
    status: 'ACTIVE',
    archivedAt: null,
    notes: null,
    birthYearReviewRequired: input.birthYear === null,
  };
  state.students.push(student);
  save(state);
  return student;
}
function change(student: WebStudent, patch: Partial<WebStudent>) {
  const state = read(),
    row = state.students.find((s) => s.id === student.id);
  if (!row || row.updatedAt !== student.updatedAt)
    throw Error('Perfil alterado. Atualiza antes de guardar.');
  Object.assign(row, patch, {
    id: row.id,
    updatedAt: new Date(Math.max(Date.now(), Date.parse(row.updatedAt) + 1)).toISOString(),
  });
  save(state);
  return row;
}
export async function updateStudent(student: WebStudent, input: WebStudentInput) {
  validate(input);
  return change(student, {
    ...input,
    name: input.name.trim(),
    birthYearReviewRequired: input.birthYear === null,
  });
}
export async function setStudentArchived(student: WebStudent, archive: boolean) {
  return change(student, {
    status: archive ? 'ARCHIVED' : 'ACTIVE',
    archivedAt: archive ? stamp() : null,
  });
}
function between(from: string, to: string) {
  return (s: { startsAt: string }) =>
    Date.parse(s.startsAt) >= Date.parse(from) && Date.parse(s.startsAt) <= Date.parse(to);
}
export async function listExtraClasses(from: string, to: string) {
  return read().extras.filter(between(from, to));
}
function sameSlot(
  a: WebSessionInput | WebExtraClass,
  b: WebSessionInput | Omit<WebExtraClass, 'id'>,
) {
  return a.group === b.group && Date.parse(a.startsAt) === Date.parse(b.startsAt);
}
export async function createExtraClass(input: Omit<WebExtraClass, 'id'>) {
  const state = read(),
    existing = state.extras.find((e) => sameSlot(e, input));
  if (existing) return existing;
  const extra = { ...input, id: crypto.randomUUID() };
  state.extras.push(extra);
  save(state);
  return extra;
}
export async function manageClassSession(input: WebSessionInput) {
  const state = read();
  let session = state.sessions.find((s) => (input.id ? s.id === input.id : sameSlot(s, input)));
  if (!session) {
    if (input.id || input.status === 'COMPLETED') throw Error('Aula indisponível.');
    session = { ...input, id: crypto.randomUUID(), roster: roster(state.students, input.group) };
    state.sessions.push(session);
  } else {
    if (
      input.status === 'COMPLETED' &&
      (!session.roster.length || session.roster.some((r) => r.status === 'UNMARKED'))
    )
      throw Error('Completa a chamada.');
    session.status = input.status;
  }
  save(state);
  return session.id;
}
export async function listSessionRoster(id: string) {
  const state = read();
  return (
    state.sessions
      .find((s) => s.id === id)
      ?.roster.map((r) => ({
        ...r,
        name: state.students.find((s) => s.id === r.studentId)?.name ?? r.name,
      })) ?? []
  );
}
export async function saveSessionRoster(id: string, entries: WebRosterEntry[]) {
  const state = read(),
    session = state.sessions.find((s) => s.id === id);
  if (!session || session.status === 'CANCELLED') throw Error('Aula indisponível.');
  const seen = new Set<string>();
  for (const e of entries) {
    const row = session.roster.find((r) => r.studentId === e.studentId);
    if (!row || seen.has(e.studentId)) throw Error('Entrada inválida ou repetida.');
    seen.add(e.studentId);
    for (const score of [e.behaviourScore, e.technicalScore])
      if (score !== null && (!Number.isInteger(score) || score < 1 || score > 5))
        throw Error('Avaliação inválida.');
    row.status = e.status;
    row.markedAt = e.status === 'UNMARKED' ? null : stamp();
    row.behaviourScore = e.status === 'PRESENT' ? e.behaviourScore : null;
    row.technicalScore = e.status === 'PRESENT' ? e.technicalScore : null;
    row.notes = e.status === 'PRESENT' ? e.notes : null;
  }
  save(state);
  return seen.size;
}
function summary(rows: WebRosterEntry[]) {
  const count = (status: WebRosterEntry['status']) =>
    rows.filter((r) => r.status === status).length;
  function mean(field: 'behaviourScore' | 'technicalScore') {
    const values = rows
      .filter((r) => r.status === 'PRESENT')
      .map((r) => r[field])
      .filter((v) => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }
  return {
    totalStudents: rows.length,
    present: count('PRESENT'),
    absent: count('ABSENT'),
    unmarked: count('UNMARKED'),
    excused: count('EXCUSED'),
    behaviourAverage: mean('behaviourScore'),
    technicalAverage: mean('technicalScore'),
  };
}
export async function listCalendarSessions(from: string, to: string) {
  return read()
    .sessions.filter(between(from, to))
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
    .map(({ roster, ...s }) => ({
      ...s,
      completedAt: s.status === 'COMPLETED' ? s.startsAt : null,
      ...summary(roster),
    }));
}
export async function listStudentMetrics(from: string, to: string): Promise<WebStudentMetric[]> {
  const state = read();
  const rows = state.sessions
    .filter(between(from, to))
    .filter((s) => s.status === 'COMPLETED')
    .flatMap((s) => s.roster);
  return state.students.map(({ id }) => {
    const stats = summary(rows.filter((r) => r.studentId === id && r.status !== 'UNMARKED'));
    return {
      studentId: id,
      ...stats,
      recordedClasses: stats.totalStudents,
      presentClasses: stats.present,
      attendanceRate: stats.totalStudents
        ? Math.round((100 * stats.present) / stats.totalStudents)
        : null,
    };
  });
}
export function snapshot(): BackupSnapshot {
  const state = read();
  const attendance = state.sessions.flatMap((s) =>
    s.roster.map((r) => ({
      session_id: s.id,
      student_id: r.studentId,
      status: r.status,
      marked_at: r.markedAt,
    })),
  );
  const assessments = state.sessions.flatMap((s) =>
    s.roster
      .filter((r) => r.behaviourScore || r.technicalScore || r.notes)
      .map((r) => ({
        session_id: s.id,
        student_id: r.studentId,
        behaviour_score: r.behaviourScore,
        technical_score: r.technicalScore,
        notes: r.notes,
      })),
  );
  return {
    schemaVersion: 2,
    exportedAt: stamp(),
    tables: {
      attendance,
      assessments,
      students: state.students.map((s) => ({
        id: s.id,
        name: s.name,
        student_group: s.group,
        birth_year: s.birthYear,
        belt_color: s.beltColor,
        belt_degrees: s.degrees,
        has_team_kimono: s.hasTeamKimono,
        started_at: s.start,
        last_graduated_at: s.lastGraduation,
        status: s.status,
        updated_at: s.updatedAt,
        archived_at: s.archivedAt,
      })),
      classSessions: state.sessions.map((s) => ({
        id: s.id,
        title: s.title,
        student_group: s.group,
        starts_at: s.startsAt,
        status: s.status,
      })),
      extraClasses: state.extras.map((s) => ({
        id: s.id,
        title: s.title,
        student_group: s.group,
        starts_at: s.startsAt,
      })),
    },
  };
}
