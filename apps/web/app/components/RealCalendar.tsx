import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  listCalendarSessions,
  listExtraClasses,
  listSessionRoster,
  manageClassSession,
  type WebClassSession,
  type WebExtraClass,
  type WebRosterEntry,
} from '../lib/operations';
import { isKidsGroup, studentGroupLabel, type StudentGroup } from '../lib/students';
import {
  findSessionForScheduledSlot,
  lisbonDateKey,
  regularClassSlotsForDateKey,
} from '../lib/classSchedule';
import { SessionRosterEditor } from './SessionRosterEditor';

type CalendarMode = 'MONTH' | 'WEEK';

interface CalendarEvent {
  id: string;
  group: StudentGroup;
  startsAt: string;
  title: string;
  status: 'SCHEDULED' | WebClassSession['status'];
  session: WebClassSession | null;
  extra: boolean;
}

const WEEKDAYS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];

function startOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfWeek(value: Date): Date {
  const next = startOfDay(value);
  const mondayOffset = (next.getDay() + 6) % 7;
  return addDays(next, -mondayOffset);
}

function dateKey(value: Date | string): string {
  return lisbonDateKey(value);
}

function scheduledGroups(day: Date): Array<{ group: StudentGroup; time: string }> {
  return regularClassSlotsForDateKey(dateKey(day));
}

function timeLabel(value: string): string {
  return new Date(value).toLocaleTimeString('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Lisbon',
  });
}

function statusLabel(status: CalendarEvent['status']): string {
  if (status === 'COMPLETED') return 'Concluída';
  if (status === 'CANCELLED') return 'Cancelada';
  if (status === 'OPEN') return 'Em curso';
  return 'Agendada';
}

function buildEvents(
  days: Date[],
  sessions: WebClassSession[],
  extras: WebExtraClass[],
): CalendarEvent[] {
  const events: CalendarEvent[] = sessions.map((session) => ({
    id: session.id,
    group: session.group,
    startsAt: session.startsAt,
    title: session.title,
    status: session.status,
    session,
    extra: false,
  }));
  const matchedSessionIds = new Set<string>();

  for (const extra of extras) {
    const matchingSession = findSessionForScheduledSlot(
      sessions,
      dateKey(extra.startsAt),
      extra.group,
      timeLabel(extra.startsAt),
      matchedSessionIds,
    );
    if (matchingSession) {
      matchedSessionIds.add(matchingSession.id);
    } else {
      events.push({
        id: `extra:${extra.id}`,
        group: extra.group,
        startsAt: extra.startsAt,
        title: extra.title,
        status: 'SCHEDULED',
        session: null,
        extra: true,
      });
    }
  }

  for (const day of days) {
    const key = dateKey(day);
    for (const scheduled of scheduledGroups(day)) {
      const eventKey = `${key}:${scheduled.group}:${scheduled.time}`;
      const matchingSession = findSessionForScheduledSlot(
        sessions,
        key,
        scheduled.group,
        scheduled.time,
        matchedSessionIds,
      );
      if (matchingSession) {
        matchedSessionIds.add(matchingSession.id);
        continue;
      }
      events.push({
        id: `scheduled:${eventKey}`,
        group: scheduled.group,
        startsAt: new Date(`${key}T${scheduled.time}:00`).toISOString(),
        title: `Aula ${studentGroupLabel(scheduled.group)}`,
        status: 'SCHEDULED',
        session: null,
        extra: false,
      });
    }
  }
  return events.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
}

export function RealCalendar({ refreshToken = 0 }: { refreshToken?: number }) {
  const [mode, setMode] = useState<CalendarMode>('MONTH');
  const [referenceDate, setReferenceDate] = useState(startOfDay(new Date()));
  const [selectedDate, setSelectedDate] = useState(startOfDay(new Date()));
  const [sessions, setSessions] = useState<WebClassSession[]>([]);
  const [extras, setExtras] = useState<WebExtraClass[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [roster, setRoster] = useState<WebRosterEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const visibleDays = useMemo(() => {
    if (mode === 'WEEK') {
      const first = startOfWeek(referenceDate);
      return Array.from({ length: 7 }, (_, index) => addDays(first, index));
    }
    const monthStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
    const gridStart = startOfWeek(monthStart);
    return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
  }, [mode, referenceDate]);

  const load = useCallback(async (): Promise<WebClassSession[]> => {
    const from = visibleDays[0].toISOString();
    const to = addDays(visibleDays[visibleDays.length - 1], 1).toISOString();
    setLoading(true);
    setError(null);
    try {
      const [nextSessions, nextExtras] = await Promise.all([
        listCalendarSessions(from, to),
        listExtraClasses(from, to),
      ]);
      setSessions(nextSessions);
      setExtras(nextExtras);
      return nextSessions;
    } catch (nextError) {
      setError(
        nextError instanceof Error ? nextError.message : 'Não foi possível carregar o calendário.',
      );
      return [];
    } finally {
      setLoading(false);
    }
    void refreshToken;
  }, [refreshToken, visibleDays]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setRoster([]);
    if (!selectedEvent?.session) return;
    setRosterLoading(true);
    void listSessionRoster(selectedEvent.session.id)
      .then(setRoster)
      .catch(() => setRoster([]))
      .finally(() => setRosterLoading(false));
  }, [selectedEvent]);

  const events = useMemo(
    () => buildEvents(visibleDays, sessions, extras),
    [extras, sessions, visibleDays],
  );
  const selectedEvents = events.filter(
    (event) => dateKey(event.startsAt) === dateKey(selectedDate),
  );
  const completed = sessions.filter((session) => session.status === 'COMPLETED').length;
  const cancelled = sessions.filter((session) => session.status === 'CANCELLED').length;
  const open = sessions.filter((session) => session.status === 'OPEN').length;

  function move(direction: number) {
    const next = new Date(referenceDate);
    if (mode === 'MONTH') next.setMonth(next.getMonth() + direction);
    else next.setDate(next.getDate() + 7 * direction);
    setReferenceDate(startOfDay(next));
    setSelectedDate(startOfDay(next));
    setSelectedEvent(null);
  }

  function goToSearch() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(search)) return;
    const next = new Date(`${search}T12:00:00`);
    if (Number.isNaN(next.getTime())) return;
    setReferenceDate(next);
    setSelectedDate(next);
    setSelectedEvent(null);
  }

  function calendarEventFromSession(event: CalendarEvent, session: WebClassSession): CalendarEvent {
    return {
      ...event,
      id: session.id,
      startsAt: session.startsAt,
      title: session.title,
      status: session.status,
      session,
    };
  }

  async function createSessionForEvent(event: CalendarEvent, status: WebClassSession['status']) {
    if (status === 'CANCELLED' && !window.confirm('Registar esta aula como cancelada?')) return;
    setActionBusy(true);
    setError(null);
    try {
      const sessionId = await manageClassSession({
        id: event.session?.id ?? null,
        group: event.group,
        startsAt: event.startsAt,
        title: event.title,
        status,
      });
      const nextSessions = await load();
      const updated = nextSessions.find((session) => session.id === sessionId) ?? null;
      setSelectedEvent(updated ? calendarEventFromSession(event, updated) : null);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Não foi possível alterar a aula.');
    } finally {
      setActionBusy(false);
    }
  }

  async function refreshSelectedSession() {
    const current = selectedEvent?.session;
    if (!current) return;
    const nextSessions = await load();
    const updated = nextSessions.find((session) => session.id === current.id) ?? null;
    if (updated) setSelectedEvent(calendarEventFromSession(selectedEvent, updated));
  }

  const periodLabel =
    mode === 'MONTH'
      ? referenceDate.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })
      : `${visibleDays[0].toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })} — ${visibleDays[6].toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <div className="page-content">
      <section className="calendar-toolbar real-calendar-toolbar">
        <div>
          <button aria-label="Período anterior" onClick={() => move(-1)}>
            ‹
          </button>
          <h2>{periodLabel}</h2>
          <button aria-label="Período seguinte" onClick={() => move(1)}>
            ›
          </button>
        </div>
        <div className="segmented">
          <button className={mode === 'MONTH' ? 'selected' : ''} onClick={() => setMode('MONTH')}>
            Mês
          </button>
          <button className={mode === 'WEEK' ? 'selected' : ''} onClick={() => setMode('WEEK')}>
            Semana
          </button>
        </div>
      </section>

      <section className="calendar-search">
        <input
          aria-label="Pesquisar data"
          type="date"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button className="secondary-button" onClick={goToSearch}>
          Ir para a data
        </button>
        <button
          className="secondary-button"
          onClick={() => {
            const today = startOfDay(new Date());
            setReferenceDate(today);
            setSelectedDate(today);
          }}
        >
          Hoje
        </button>
      </section>

      <section className="summary-strip">
        <Summary label="Aulas dadas" value={completed} />
        <Summary label="Canceladas" value={cancelled} />
        <Summary label="Em curso" value={open} />
        <Summary label="Aulas extra" value={extras.length} />
      </section>

      {error ? (
        <section className="data-error" role="alert">
          <div>
            <strong>Não foi possível carregar o calendário</strong>
            <span>{error}</span>
          </div>
          <button onClick={() => void load()}>Tentar novamente</button>
        </section>
      ) : null}

      {mode === 'MONTH' ? (
        <article className="calendar-card">
          <div className="weekday-row">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="calendar-grid">
            {visibleDays.map((day) => {
              const key = dateKey(day);
              const dayEvents = events.filter((event) => dateKey(event.startsAt) === key);
              const outside = day.getMonth() !== referenceDate.getMonth();
              return (
                <button
                  className={`calendar-day ${outside ? 'muted' : ''} ${key === dateKey(new Date()) ? 'today' : ''} ${key === dateKey(selectedDate) ? 'selected-day' : ''}`}
                  key={key}
                  onClick={() => {
                    setSelectedDate(day);
                    setSelectedEvent(null);
                  }}
                >
                  <span>{day.getDate()}</span>
                  <div>
                    {dayEvents.slice(0, 3).map((event) => (
                      <small
                        className={`${isKidsGroup(event.group) ? 'dark' : 'gray'} ${event.status === 'CANCELLED' ? 'cancelled-event' : ''}`}
                        key={event.id}
                      >
                        {timeLabel(event.startsAt)} · {studentGroupLabel(event.group)}
                      </small>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </article>
      ) : (
        <article className="data-card real-week-list">
          {visibleDays.map((day) => {
            const dayEvents = events.filter((event) => dateKey(event.startsAt) === dateKey(day));
            return (
              <section key={dateKey(day)}>
                <time>
                  {day.toLocaleDateString('pt-PT', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                </time>
                <div>
                  {dayEvents.length === 0 ? (
                    <span>Sem aula</span>
                  ) : (
                    dayEvents.map((event) => (
                      <button
                        key={event.id}
                        onClick={() => {
                          setSelectedDate(day);
                          setSelectedEvent(event);
                        }}
                      >
                        <strong>
                          {timeLabel(event.startsAt)} · {studentGroupLabel(event.group)}
                        </strong>
                        <span>{statusLabel(event.status)}</span>
                      </button>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </article>
      )}

      <section className="calendar-detail real-calendar-detail">
        <div>
          <span className="eyebrow">
            {selectedDate
              .toLocaleDateString('pt-PT', { day: '2-digit', month: 'long', year: 'numeric' })
              .toLocaleUpperCase('pt-PT')}
          </span>
          <h3>Aulas do dia</h3>
        </div>
        {loading ? (
          <p>A carregar aulas…</p>
        ) : selectedEvents.length === 0 ? (
          <p>Não existem aulas neste dia.</p>
        ) : (
          selectedEvents.map((event) => (
            <article
              className={selectedEvent?.id === event.id ? 'selected-event' : ''}
              key={event.id}
            >
              <div>
                <strong>
                  {timeLabel(event.startsAt)} · {studentGroupLabel(event.group)}
                  {event.extra ? ' extra' : ''}
                </strong>
                <span>
                  {statusLabel(event.status)}
                  {event.session
                    ? ` · ${event.session.present} presentes · ${event.session.absent} falta${event.session.absent === 1 ? '' : 's'}`
                    : ''}
                </span>
              </div>
              <div className="calendar-event-actions">
                {event.session ? (
                  <>
                    <button onClick={() => setSelectedEvent(event)}>Abrir chamada</button>
                    {event.status === 'CANCELLED' ? (
                      <button
                        disabled={actionBusy}
                        onClick={() => void createSessionForEvent(event, 'OPEN')}
                      >
                        Reativar
                      </button>
                    ) : event.session.present === 0 ? (
                      <button
                        disabled={actionBusy}
                        onClick={() => void createSessionForEvent(event, 'CANCELLED')}
                      >
                        Cancelar
                      </button>
                    ) : null}
                  </>
                ) : (
                  <>
                    <button
                      disabled={actionBusy}
                      onClick={() => void createSessionForEvent(event, 'OPEN')}
                    >
                      {new Date(event.startsAt) < new Date() ? 'Fazer chamada' : 'Criar chamada'}
                    </button>
                    <button
                      disabled={actionBusy}
                      onClick={() => void createSessionForEvent(event, 'CANCELLED')}
                    >
                      Cancelar aula
                    </button>
                  </>
                )}
              </div>
            </article>
          ))
        )}
      </section>

      {selectedEvent?.session ? (
        <section className="data-card roster-detail">
          <div className="card-title">
            <div>
              <span>CHAMADA GUARDADA</span>
              <h2>{selectedEvent.title}</h2>
            </div>
            <small>{statusLabel(selectedEvent.status)}</small>
          </div>
          <div className="summary-strip compact-summary">
            <Summary label="Presentes" value={selectedEvent.session.present} />
            <Summary label="Faltas" value={selectedEvent.session.absent} />
            <Summary label="Justificadas" value={selectedEvent.session.excused} />
            <Summary label="Por responder" value={selectedEvent.session.unmarked} />
          </div>
          {selectedEvent.session.status === 'COMPLETED' ? (
            <p className="panel-footnote">
              A chamada está concluída, mas ainda podes corrigir presenças e avaliações.
            </p>
          ) : null}
          {selectedEvent.session.status === 'OPEN' ? (
            <div className="session-status-actions">
              <button
                disabled={actionBusy || selectedEvent.session.unmarked > 0}
                onClick={() => void createSessionForEvent(selectedEvent, 'COMPLETED')}
              >
                Concluir aula
              </button>
              {selectedEvent.session.present === 0 ? (
                <button
                  disabled={actionBusy}
                  onClick={() => void createSessionForEvent(selectedEvent, 'CANCELLED')}
                >
                  Cancelar aula
                </button>
              ) : null}
            </div>
          ) : null}
          {selectedEvent.session.status === 'CANCELLED' ? (
            <div className="session-status-actions">
              <button
                disabled={actionBusy}
                onClick={() => void createSessionForEvent(selectedEvent, 'OPEN')}
              >
                Reativar aula
              </button>
            </div>
          ) : null}
          {rosterLoading ? (
            <p>A carregar alunos…</p>
          ) : (
            <SessionRosterEditor
              disabled={selectedEvent.session.status === 'CANCELLED'}
              entries={roster}
              sessionId={selectedEvent.session.id}
              onSaved={async () => {
                await refreshSelectedSession();
                setRoster(await listSessionRoster(selectedEvent.session!.id));
              }}
            />
          )}
        </section>
      ) : null}
    </div>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <div className="summary-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
