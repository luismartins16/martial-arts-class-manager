import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

import {
  createExtraClass,
  listSessionRoster,
  manageClassSession,
  type WebClassSession,
  type WebRosterEntry,
} from '../lib/operations';
import { CURRENT_STUDENT_GROUPS, studentGroupLabel, type StudentGroup } from '../lib/students';
import { isKidsSplitActiveDateKey, KIDS_SPLIT_START_DATE_KEY } from '../lib/classSchedule';
import { SessionRosterEditor } from './SessionRosterEditor';

export function RealClassesView({
  sessions,
  loading,
  error,
  onRetry,
  onChanged,
}: {
  sessions: WebClassSession[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [group, setGroup] = useState<'ALL' | StudentGroup>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [roster, setRoster] = useState<WebRosterEntry[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showExtraForm, setShowExtraForm] = useState(false);
  const [extraDate, setExtraDate] = useState('');
  const extraUsesSplitGroups = isKidsSplitActiveDateKey(
    extraDate || new Date().toISOString().slice(0, 10),
  );
  const selected = sessions.find((session) => session.id === selectedId) ?? null;
  const visible = useMemo(
    () =>
      sessions
        .filter((session) => group === 'ALL' || session.group === group)
        .sort((left, right) => right.startsAt.localeCompare(left.startsAt)),
    [group, sessions],
  );

  const loadRoster = useCallback(async () => {
    setRoster([]);
    if (!selectedId) return;
    setRosterLoading(true);
    try {
      setRoster(await listSessionRoster(selectedId));
    } finally {
      setRosterLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    void loadRoster().catch(() => setRoster([]));
  }, [loadRoster]);

  async function changeStatus(status: WebClassSession['status']) {
    if (!selected) return;
    if (
      status === 'CANCELLED' &&
      !window.confirm('Cancelar esta aula? A chamada fica guardada no histórico.')
    )
      return;
    setActionBusy(true);
    setActionError(null);
    try {
      await manageClassSession({
        id: selected.id,
        group: selected.group,
        startsAt: selected.startsAt,
        title: selected.title,
        status,
      });
      await onChanged();
      await loadRoster();
    } catch (nextError) {
      setActionError(
        nextError instanceof Error ? nextError.message : 'Não foi possível alterar a aula.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function addExtra(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const date = String(data.get('date'));
    const time = String(data.get('time'));
    setActionBusy(true);
    setActionError(null);
    try {
      await createExtraClass({
        group: String(data.get('group')) as StudentGroup,
        startsAt: new Date(`${date}T${time}:00`).toISOString(),
        title: String(data.get('title')).trim(),
      });
      setShowExtraForm(false);
      setExtraDate('');
      form.reset();
      await onChanged();
    } catch (nextError) {
      setActionError(
        nextError instanceof Error ? nextError.message : 'Não foi possível adicionar a aula extra.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="page-content">
      <section className="section-toolbar">
        <div className="segmented">
          {(['ALL', ...CURRENT_STUDENT_GROUPS] as const).map((option) => (
            <button
              className={group === option ? 'selected' : ''}
              key={option}
              onClick={() => setGroup(option)}
            >
              {option === 'ALL' ? 'Todas' : studentGroupLabel(option)}
            </button>
          ))}
        </div>
        <div className="class-toolbar-actions">
          <span className="toolbar-note">Dados locais</span>
          <button
            className="secondary-button"
            onClick={() => setShowExtraForm((current) => !current)}
          >
            + Aula extra
          </button>
        </div>
      </section>
      {showExtraForm ? (
        <form className="inline-class-form" onSubmit={(event) => void addExtra(event)}>
          <label>
            <span>Data</span>
            <input
              name="date"
              type="date"
              required
              value={extraDate}
              onChange={(event) => setExtraDate(event.target.value)}
            />
          </label>
          <label>
            <span>Turma</span>
            <select key={extraUsesSplitGroups ? 'split' : 'legacy'} name="group">
              {extraUsesSplitGroups ? (
                <>
                  <option value="KIDS_1">Kids 1</option>
                  <option value="KIDS_2">Kids 2</option>
                </>
              ) : (
                <option value="KIDS">Kids</option>
              )}
              <option value="ADULTS">Adultos</option>
            </select>
          </label>
          <label>
            <span>Hora</span>
            <input name="time" type="time" required />
          </label>
          <label>
            <span>Título</span>
            <input name="title" defaultValue="Aula extra" minLength={2} required />
          </label>
          <button className="primary-button" disabled={actionBusy} type="submit">
            Adicionar
          </button>
          <small>
            A divisão Kids 1/Kids 2 começa em{' '}
            {new Date(`${KIDS_SPLIT_START_DATE_KEY}T12:00:00`).toLocaleDateString('pt-PT')}.
          </small>
        </form>
      ) : null}
      {actionError ? (
        <section className="data-error" role="alert">
          <div>
            <strong>Não foi possível guardar</strong>
            <span>{actionError}</span>
          </div>
        </section>
      ) : null}
      {error ? (
        <section className="data-error" role="alert">
          <div>
            <strong>Não foi possível carregar as aulas</strong>
            <span>{error}</span>
          </div>
          <button onClick={onRetry}>Tentar novamente</button>
        </section>
      ) : null}
      <section className="classes-real-layout">
        <article className="data-card table-card">
          <div className="card-title">
            <div>
              <span>HISTÓRICO LOCAL</span>
              <h2>{loading ? 'A carregar…' : `${visible.length} aulas`}</h2>
            </div>
            <small>Últimos seis meses</small>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Turma</th>
                  <th>Estado</th>
                  <th>Chamada</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((session) => (
                  <tr
                    className={selected?.id === session.id ? 'selected-row' : ''}
                    key={session.id}
                    onClick={() => setSelectedId(session.id)}
                  >
                    <td>
                      <strong>{new Date(session.startsAt).toLocaleDateString('pt-PT')}</strong>
                      <span>
                        {new Date(session.startsAt).toLocaleTimeString('pt-PT', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </td>
                    <td>{studentGroupLabel(session.group)}</td>
                    <td>{statusLabel(session.status)}</td>
                    <td>
                      {session.present} presentes · {session.absent} falta
                      {session.absent === 1 ? '' : 's'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && visible.length === 0 ? (
              <p className="empty-data">Ainda não existem aulas guardadas neste filtro.</p>
            ) : null}
          </div>
        </article>
        <aside className="profile-card class-roster-card">
          {!selected ? (
            <>
              <span className="eyebrow">DETALHE DA AULA</span>
              <h2>Seleciona uma aula</h2>
              <p>A chamada e as avaliações aparecerão aqui.</p>
            </>
          ) : (
            <>
              <span className="eyebrow">
                {statusLabel(selected.status).toLocaleUpperCase('pt-PT')}
              </span>
              <h2>{selected.title}</h2>
              <p>
                {new Date(selected.startsAt).toLocaleString('pt-PT', {
                  dateStyle: 'long',
                  timeStyle: 'short',
                })}
              </p>
              <div className="profile-grid">
                <ProfileStat label="Presentes" value={selected.present} />
                <ProfileStat label="Faltas" value={selected.absent} />
                <ProfileStat label="Justificadas" value={selected.excused} />
                <ProfileStat label="Por responder" value={selected.unmarked} />
                <ProfileStat
                  label="Comportamento"
                  value={selected.behaviourAverage?.toFixed(1) ?? '—'}
                />
                <ProfileStat label="Técnica" value={selected.technicalAverage?.toFixed(1) ?? '—'} />
              </div>
              <div className="session-status-actions">
                {selected.status === 'CANCELLED' ? (
                  <button disabled={actionBusy} onClick={() => void changeStatus('OPEN')}>
                    Reativar aula
                  </button>
                ) : (
                  <>
                    <button
                      disabled={actionBusy || selected.unmarked > 0}
                      onClick={() => void changeStatus('COMPLETED')}
                    >
                      Concluir aula
                    </button>
                    <button
                      disabled={actionBusy || selected.present > 0}
                      onClick={() => void changeStatus('CANCELLED')}
                    >
                      Cancelar aula
                    </button>
                  </>
                )}
              </div>
              {rosterLoading ? (
                <p>A carregar chamada…</p>
              ) : (
                <SessionRosterEditor
                  disabled={selected.status === 'CANCELLED'}
                  entries={roster}
                  sessionId={selected.id}
                  onSaved={async () => {
                    await loadRoster();
                    await onChanged();
                  }}
                />
              )}
            </>
          )}
        </aside>
      </section>
    </div>
  );
}

function ProfileStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="profile-stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function statusLabel(status: WebClassSession['status']): string {
  if (status === 'COMPLETED') return 'Concluída';
  if (status === 'CANCELLED') return 'Cancelada';
  return 'Em curso';
}
