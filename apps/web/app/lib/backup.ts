export interface BackupSnapshot {
  schemaVersion: 2;
  exportedAt: string;
  tables: {
    students: Record<string, unknown>[];
    classSessions: Record<string, unknown>[];
    extraClasses: Record<string, unknown>[];
    attendance: Record<string, unknown>[];
    assessments: Record<string, unknown>[];
  };
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'object' ? JSON.stringify(value) : String(value);
  const text = /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
  return `"${text.replaceAll('"', '""')}"`;
}

export function snapshotToCsv(snapshot: BackupSnapshot): string {
  const columns = [
    'tipo_registo',
    'id',
    'aula_id',
    'aluno_id',
    'nome',
    'turma',
    'data',
    'estado',
    'presenca',
    'comportamento',
    'tecnica',
    'notas',
    'faixa',
    'graus',
    'inicio_jiu_jitsu',
    'ultima_graduacao',
    'arquivado_em',
    'atualizado_em',
    'team_kimono',
  ];
  const rows: unknown[][] = [];
  for (const row of snapshot.tables.students)
    rows.push([
      'aluno',
      row.id,
      '',
      '',
      row.name,
      row.student_group,
      row.birth_year,
      row.status,
      '',
      '',
      '',
      row.notes,
      row.belt_color,
      row.belt_degrees,
      row.started_at,
      row.last_graduated_at,
      row.archived_at,
      row.updated_at,
      row.has_team_kimono,
    ]);
  for (const row of snapshot.tables.classSessions)
    rows.push([
      'aula',
      row.id,
      row.id,
      '',
      row.title,
      row.student_group,
      row.starts_at,
      row.status,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      row.updated_at,
    ]);
  for (const row of snapshot.tables.extraClasses)
    rows.push([
      'aula_extra',
      row.id,
      '',
      '',
      row.title,
      row.student_group,
      row.starts_at,
      'AGENDADA',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      row.updated_at,
    ]);
  for (const row of snapshot.tables.attendance)
    rows.push([
      'presenca',
      '',
      row.session_id,
      row.student_id,
      '',
      '',
      row.marked_at,
      '',
      row.status,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      row.updated_at,
    ]);
  for (const row of snapshot.tables.assessments)
    rows.push([
      'avaliacao',
      '',
      row.session_id,
      row.student_id,
      '',
      '',
      '',
      '',
      '',
      row.behaviour_score,
      row.technical_score,
      row.notes,
      '',
      '',
      '',
      '',
      '',
      row.updated_at,
    ]);
  return [columns, ...rows]
    .map((row) => Array.from({ length: columns.length }, (_, i) => csvCell(row[i])).join(';'))
    .join('\r\n');
}

export function downloadBackup(contents: string, filename: string, mimeType: string): void {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
