import { useEffect, useMemo, useState } from 'react';

import { saveSessionRoster, type AttendanceStatus, type WebRosterEntry } from '../lib/operations';

const STATUS_OPTIONS: Array<{ value: AttendanceStatus; label: string }> = [
  { value: 'PRESENT', label: 'Presente' },
  { value: 'ABSENT', label: 'Falta' },
  { value: 'EXCUSED', label: 'Justificada' },
  { value: 'UNMARKED', label: 'Por responder' },
];

export function SessionRosterEditor({
  sessionId,
  entries,
  disabled = false,
  onSaved,
}: {
  sessionId: string;
  entries: WebRosterEntry[];
  disabled?: boolean;
  onSaved: () => Promise<void> | void;
}) {
  const [drafts, setDrafts] = useState(entries);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setDrafts(entries), [entries]);

  const changed = useMemo(
    () => JSON.stringify(drafts) !== JSON.stringify(entries),
    [drafts, entries],
  );

  function update(studentId: string, patch: Partial<WebRosterEntry>) {
    setDrafts((current) =>
      current.map((entry) => (entry.studentId === studentId ? { ...entry, ...patch } : entry)),
    );
  }

  function markRemainingAbsent() {
    setDrafts((current) =>
      current.map((entry) =>
        entry.status === 'UNMARKED'
          ? { ...entry, status: 'ABSENT', behaviourScore: null, technicalScore: null, notes: null }
          : entry,
      ),
    );
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await saveSessionRoster(sessionId, drafts);
      await onSaved();
    } catch (nextError) {
      setError(
        nextError instanceof Error ? nextError.message : 'Não foi possível guardar a chamada.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="roster-editor">
      <div className="roster-editor-toolbar">
        <span>{drafts.length} alunos na chamada</span>
        <button disabled={disabled || saving} onClick={markRemainingAbsent}>
          Restantes como falta
        </button>
      </div>
      <div className="roster-editor-list">
        {drafts.map((entry) => (
          <article key={entry.studentId}>
            <div className="roster-editor-student">
              <strong>{entry.name}</strong>
              <span>{STATUS_OPTIONS.find((option) => option.value === entry.status)?.label}</span>
            </div>
            <div className="roster-status-buttons">
              {STATUS_OPTIONS.map((option) => (
                <button
                  className={entry.status === option.value ? 'selected' : ''}
                  disabled={disabled || saving}
                  key={option.value}
                  onClick={() =>
                    update(entry.studentId, {
                      status: option.value,
                      ...(option.value === 'PRESENT'
                        ? {}
                        : {
                            behaviourScore: null,
                            technicalScore: null,
                            notes: null,
                          }),
                    })
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
            {entry.status === 'PRESENT' ? (
              <div className="roster-score-row">
                <ScoreInput
                  disabled={disabled || saving}
                  label="Comportamento"
                  value={entry.behaviourScore}
                  onChange={(value) => update(entry.studentId, { behaviourScore: value })}
                />
                <ScoreInput
                  disabled={disabled || saving}
                  label="Técnica"
                  value={entry.technicalScore}
                  onChange={(value) => update(entry.studentId, { technicalScore: value })}
                />
                <input
                  aria-label={`Notas de ${entry.name}`}
                  disabled={disabled || saving}
                  onChange={(event) =>
                    update(entry.studentId, { notes: event.target.value || null })
                  }
                  placeholder="Notas opcionais"
                  value={entry.notes ?? ''}
                />
              </div>
            ) : null}
          </article>
        ))}
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        className="primary-button roster-save-button"
        disabled={disabled || saving || !changed}
        onClick={() => void save()}
      >
        {saving ? 'A guardar chamada…' : changed ? 'Guardar chamada' : 'Chamada guardada'}
      </button>
    </div>
  );
}

function ScoreInput({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number | null;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <label>
      <span>{label}</span>
      <select
        aria-label={label}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
        value={value ?? ''}
      >
        <option value="">—</option>
        {[1, 2, 3, 4, 5].map((score) => (
          <option key={score} value={score}>
            {score}
          </option>
        ))}
      </select>
    </label>
  );
}
