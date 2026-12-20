import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAppDatabase } from '../data/database/useAppDatabase';

import { AttendanceCard } from '../components/AttendanceCard';
import { SessionRepository } from '../data/repositories/sessionRepository';
import {
  addDays,
  addMonths,
  endOfDay,
  getMonthGridDays,
  getScheduledClassesBetween,
  getWeekDays,
  mergeScheduledAndRecordedClasses,
  parseDateKey,
  startOfDay,
  toDateKey,
  type CalendarClass,
} from '../domain/classSchedule';
import { assertCanCompleteSession, summarizeAttendance } from '../domain/attendance';
import { STUDENT_GROUP_LABELS, type AssessmentScore, type AttendanceStatus, type ClassSession, type SessionRosterEntry, type StudentGroup } from '../domain/types';
import { colors, spacing } from '../theme';
import { createId } from '../utils/createId';
import { useFocusEffect } from '../utils/useFocusEffect';

type CalendarView = 'MONTH' | 'WEEK';

const WEEKDAY_LABELS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const GROUP_CODE: Record<StudentGroup, string> = { KIDS: 'KH', KIDS_1: 'K1', KIDS_2: 'K2', ADULTS: 'A' };

export function CalendarScreen() {
  const database = useAppDatabase();
  const repository = useMemo(
    () => new SessionRepository(database, createId),
    [database],
  );
  const [view, setView] = useState<CalendarView>('MONTH');
  const [referenceDate, setReferenceDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [extraClasses, setExtraClasses] = useState<Awaited<ReturnType<SessionRepository['listExtraBetween']>>>([]);
  const [dateSearch, setDateSearch] = useState(toDateKey(new Date()));
  const [selectedEvent, setSelectedEvent] = useState<CalendarClass | null>(null);
  const [roster, setRoster] = useState<SessionRosterEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const visibleDays = useMemo(
    () =>
      view === 'MONTH'
        ? getMonthGridDays(referenceDate)
        : getWeekDays(referenceDate),
    [referenceDate, view],
  );
  const rangeStart = visibleDays[0];
  const rangeEnd = visibleDays[visibleDays.length - 1];

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const rangeStartIso = startOfDay(rangeStart).toISOString();
      const rangeEndIso = endOfDay(rangeEnd).toISOString();
      const [rows, extras] = await Promise.all([
        repository.listBetween(rangeStartIso, rangeEndIso),
        repository.listExtraBetween(rangeStartIso, rangeEndIso),
      ]);
      setSessions(rows);
      setExtraClasses(extras);
    } catch (error) {
      Alert.alert('Não foi possível carregar o calendário', getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [rangeEnd, rangeStart, repository]);

  useFocusEffect(loadSessions);

  const events = useMemo(
    () =>
      mergeScheduledAndRecordedClasses(
        [
          ...getScheduledClassesBetween(rangeStart, rangeEnd),
          ...extraClasses.map((item) => ({ ...item, id: `extra:${item.id}`, isExtra: true })),
        ],
        sessions,
      ),
    [extraClasses, rangeEnd, rangeStart, sessions],
  );

  const selectedEvents = events.filter(
    (event) => toDateKey(new Date(event.startsAt)) === toDateKey(selectedDate),
  );
  const countedSessions = sessions.filter((session) => {
    const date = new Date(session.startsAt);
    return view === 'MONTH'
      ? date.getFullYear() === referenceDate.getFullYear() && date.getMonth() === referenceDate.getMonth()
      : date >= startOfDay(rangeStart) && date <= endOfDay(rangeEnd);
  });
  const completedCount = countedSessions.filter((session) => session.status === 'COMPLETED').length;
  const cancelledCount = countedSessions.filter((session) => session.status === 'CANCELLED').length;

  function movePeriod(direction: -1 | 1) {
    const next =
      view === 'MONTH'
        ? addMonths(referenceDate, direction)
        : addDays(referenceDate, direction * 7);
    setReferenceDate(next);
    setSelectedDate(view === 'MONTH' ? new Date(next.getFullYear(), next.getMonth(), 1) : next);
  }

  function goToToday() {
    const today = new Date();
    setReferenceDate(today);
    setSelectedDate(today);
    setDateSearch(toDateKey(today));
  }

  function goToSearchedDate() {
    const parsed = parseDateKey(dateSearch.trim());
    if (!parsed) {
      Alert.alert('Data inválida', 'Utiliza o formato AAAA-MM-DD, por exemplo 2026-08-24.');
      return;
    }
    setReferenceDate(parsed);
    setSelectedDate(parsed);
  }

  async function openEvent(event: CalendarClass) {
    setSelectedEvent(event);
    setRoster([]);
    if (!event.session) return;

    setDetailLoading(true);
    try {
      if (event.session.status === 'OPEN') await repository.syncActiveStudents(event.session.id);
      setRoster(await repository.getRoster(event.session.id));
    } catch (error) {
      Alert.alert('Não foi possível carregar a aula', getErrorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  }

  async function createHistoricalCall(event: CalendarClass) {
    if (new Date(event.startsAt) > new Date()) {
      Alert.alert('Aula futura', 'A chamada só pode ser iniciada no dia da aula ou numa data anterior.');
      return;
    }
    setDetailLoading(true);
    try {
      const created = await repository.create({
        group: event.group,
        startsAt: event.startsAt,
        title: event.title,
      });
      await repository.syncActiveStudents(created.id);
      const nextRoster = await repository.getRoster(created.id);
      setRoster(nextRoster);
      setSelectedEvent({ ...event, id: created.id, session: created });
      await loadSessions();
    } catch (error) {
      Alert.alert('Não foi possível criar a chamada', getErrorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  }

  async function updateHistoricalAttendance(entry: SessionRosterEntry, status: AttendanceStatus) {
    const session = selectedEvent?.session;
    if (!session || session.status === 'CANCELLED') return;
    try {
      await repository.setAttendance(session.id, entry.student.id, status);
      setRoster(await repository.getRoster(session.id));
      await loadSessions();
    } catch (error) {
      Alert.alert('Não foi possível guardar a presença', getErrorMessage(error));
    }
  }

  async function updateHistoricalScore(
    entry: SessionRosterEntry,
    field: 'behaviourScore' | 'technicalScore',
    value: AssessmentScore,
  ) {
    const session = selectedEvent?.session;
    if (!session || session.status === 'CANCELLED') return;
    try {
      await repository.saveAssessment(session.id, entry.student.id, {
        behaviourScore: field === 'behaviourScore' ? value : entry.behaviourScore,
        technicalScore: field === 'technicalScore' ? value : entry.technicalScore,
        notes: entry.assessmentNotes,
      });
      setRoster(await repository.getRoster(session.id));
      await loadSessions();
    } catch (error) {
      Alert.alert('Não foi possível guardar a avaliação', getErrorMessage(error));
    }
  }

  async function markHistoricalRemainingAbsent() {
    const session = selectedEvent?.session;
    if (!session || session.status === 'CANCELLED') return;
    setDetailLoading(true);
    try {
      await repository.markRemainingAbsent(session.id);
      setRoster(await repository.getRoster(session.id));
      await loadSessions();
    } catch (error) {
      Alert.alert('Não foi possível marcar as faltas', getErrorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  }

  function confirmCompleteHistoricalCall() {
    const session = selectedEvent?.session;
    if (!session || session.status !== 'OPEN') return;
    try {
      assertCanCompleteSession(roster.map((entry) => entry.attendance));
    } catch (error) {
      Alert.alert('A aula ainda não pode ser concluída', getErrorMessage(error));
      return;
    }
    Alert.alert(
      'Concluir chamada anterior',
      'A aula ficará concluída na data original apresentada no calendário.',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Concluir', onPress: () => void completeHistoricalCall() },
      ],
    );
  }

  async function completeHistoricalCall() {
    const event = selectedEvent;
    const session = event?.session;
    if (!event || !session) return;
    setDetailLoading(true);
    try {
      await repository.complete(session.id);
      const completed = await repository.getById(session.id);
      setSelectedEvent(completed ? { ...event, session: completed } : event);
      await loadSessions();
      Alert.alert('Aula concluída', 'A chamada anterior ficou guardada neste dispositivo.');
    } catch (error) {
      Alert.alert('Não foi possível concluir a aula', getErrorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  }

  function confirmCancelEvent(event: CalendarClass) {
    Alert.alert(
      'Remover aula',
      'Confirmas que esta aula não aconteceu? Ficará marcada como cancelada e não contará como aula dada.',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Remover aula', style: 'destructive', onPress: () => void cancelEvent(event) },
      ],
    );
  }

  async function cancelEvent(event: CalendarClass) {
    setDetailLoading(true);
    try {
      if (event.session) await repository.cancel(event.session.id);
      else await repository.createCancelled({ group: event.group, startsAt: event.startsAt, title: event.title });
      setSelectedEvent(null);
      await loadSessions();
    } catch (error) {
      Alert.alert('Não foi possível remover a aula', getErrorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  }

  const periodLabel =
    view === 'MONTH'
      ? referenceDate.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })
      : `${visibleDays[0].toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' })} – ${visibleDays[6].toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })}`;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.screenTitle}>Calendário</Text>
            <Text style={styles.subtitle}>Horário, histórico e aulas futuras</Text>
          </View>
          <Pressable style={styles.todayButton} onPress={goToToday}>
            <Text style={styles.todayButtonText}>Hoje</Text>
          </Pressable>
        </View>

        <View style={styles.segmented}>
          {(['MONTH', 'WEEK'] as CalendarView[]).map((option) => (
            <Pressable
              key={option}
              onPress={() => setView(option)}
              style={[styles.segment, view === option && styles.segmentSelected]}
            >
              <Text style={[styles.segmentText, view === option && styles.segmentTextSelected]}>
                {option === 'MONTH' ? 'Mês' : 'Semana'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.navigationRow}>
          <Pressable accessibilityLabel="Período anterior" style={styles.arrowButton} onPress={() => movePeriod(-1)}>
            <Text style={styles.arrowText}>‹</Text>
          </Pressable>
          <Text style={styles.periodLabel}>{capitalize(periodLabel)}</Text>
          <Pressable accessibilityLabel="Período seguinte" style={styles.arrowButton} onPress={() => movePeriod(1)}>
            <Text style={styles.arrowText}>›</Text>
          </Pressable>
        </View>

        <View style={styles.classCountRow}>
          <View><Text style={styles.classCountValue}>{completedCount}</Text><Text style={styles.classCountLabel}>Aulas dadas</Text></View>
          <View><Text style={styles.classCountValue}>{cancelledCount}</Text><Text style={styles.classCountLabel}>Canceladas</Text></View>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            value={dateSearch}
            onChangeText={setDateSearch}
            placeholder="AAAA-MM-DD"
            placeholderTextColor={colors.gray500}
            keyboardType="numbers-and-punctuation"
            style={styles.searchInput}
          />
          <Pressable style={styles.searchButton} onPress={goToSearchedDate}>
            <Text style={styles.searchButtonText}>Ir para data</Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.black} />
          </View>
        ) : view === 'MONTH' ? (
          <MonthGrid
            days={visibleDays}
            events={events}
            referenceDate={referenceDate}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
          />
        ) : (
          <WeekList
            days={visibleDays}
            events={events}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onSelectEvent={(event) => void openEvent(event)}
          />
        )}

        <View style={styles.daySection}>
          <Text style={styles.dayTitle}>
            {selectedDate.toLocaleDateString('pt-PT', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </Text>
          {selectedEvents.length === 0 ? (
            <Text style={styles.emptyText}>Não existem aulas previstas ou registadas neste dia.</Text>
          ) : (
            selectedEvents.map((event) => (
              <EventCard key={event.id} event={event} onPress={() => void openEvent(event)} />
            ))
          )}
        </View>
      </ScrollView>

      <ClassDetailModal
        event={selectedEvent}
        roster={roster}
        loading={detailLoading}
        onCreateCall={(event) => void createHistoricalCall(event)}
        onAttendanceChange={(entry, status) => void updateHistoricalAttendance(entry, status)}
        onScoreChange={(entry, field, score) => void updateHistoricalScore(entry, field, score)}
        onMarkRemainingAbsent={() => void markHistoricalRemainingAbsent()}
        onComplete={confirmCompleteHistoricalCall}
        onCancel={confirmCancelEvent}
        onClose={() => setSelectedEvent(null)}
      />
    </View>
  );
}

function MonthGrid({
  days,
  events,
  referenceDate,
  selectedDate,
  onSelectDate,
}: {
  days: Date[];
  events: CalendarClass[];
  referenceDate: Date;
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
}) {
  const todayKey = toDateKey(new Date());
  return (
    <View style={styles.monthCard}>
      <View style={styles.weekdayRow}>
        {WEEKDAY_LABELS.map((label) => (
          <Text key={label} style={styles.weekdayLabel}>{label}</Text>
        ))}
      </View>
      <View style={styles.monthGrid}>
        {days.map((day) => {
          const key = toDateKey(day);
          const dayEvents = events.filter((event) => toDateKey(new Date(event.startsAt)) === key);
          const selected = key === toDateKey(selectedDate);
          const currentMonth = day.getMonth() === referenceDate.getMonth();
          return (
            <Pressable
              key={key}
              onPress={() => onSelectDate(day)}
              style={[styles.dayCell, selected && styles.dayCellSelected]}
            >
              <View style={styles.dayNumberRow}>
                <Text style={[
                  styles.dayNumber,
                  !currentMonth && styles.dayNumberOutside,
                  selected && styles.dayNumberSelected,
                ]}>
                  {day.getDate()}
                </Text>
                {key === todayKey ? <View style={styles.todayDot} /> : null}
              </View>
              {dayEvents.slice(0, 2).map((event) => (
                <View
                  key={event.id}
                  style={[styles.eventDot, event.group === 'ADULTS' && styles.eventDotAdults]}
                >
                  <Text numberOfLines={1} style={styles.eventDotText}>
                    {GROUP_CODE[event.group]} {formatTime(event.startsAt)}
                  </Text>
                </View>
              ))}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function WeekList({
  days,
  events,
  selectedDate,
  onSelectDate,
  onSelectEvent,
}: {
  days: Date[];
  events: CalendarClass[];
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  onSelectEvent: (event: CalendarClass) => void;
}) {
  return (
    <View style={styles.weekCard}>
      {days.map((day) => {
        const key = toDateKey(day);
        const dayEvents = events.filter((event) => toDateKey(new Date(event.startsAt)) === key);
        const selected = key === toDateKey(selectedDate);
        return (
          <View key={key} style={styles.weekDayRow}>
            <Pressable
              onPress={() => onSelectDate(day)}
              style={[styles.weekDate, selected && styles.weekDateSelected]}
            >
              <Text style={[styles.weekDateWeekday, selected && styles.weekDateTextSelected]}>
                {day.toLocaleDateString('pt-PT', { weekday: 'short' })}
              </Text>
              <Text style={[styles.weekDateNumber, selected && styles.weekDateTextSelected]}>
                {day.getDate()}
              </Text>
            </Pressable>
            <View style={styles.weekEvents}>
              {dayEvents.length === 0 ? (
                <Text style={styles.noClass}>Sem aula</Text>
              ) : (
                dayEvents.map((event) => (
                  <Pressable key={event.id} onPress={() => onSelectEvent(event)} style={styles.weekEvent}>
                    <Text style={styles.weekEventTime}>{formatTime(event.startsAt)}</Text>
                    <Text style={styles.weekEventTitle}>{STUDENT_GROUP_LABELS[event.group]}</Text>
                    <Text style={styles.weekEventState}>{getEventState(event)}</Text>
                  </Pressable>
                ))
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function EventCard({ event, onPress }: { event: CalendarClass; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.eventCard}>
      <View style={styles.eventTimeBlock}>
        <Text style={styles.eventTime}>{formatTime(event.startsAt)}</Text>
        <Text style={styles.eventGroup}>{STUDENT_GROUP_LABELS[event.group]}</Text>
      </View>
      <View style={styles.eventInfo}>
        <Text style={styles.eventTitle}>{event.title}</Text>
        <Text style={styles.eventState}>{getEventState(event)}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function ClassDetailModal({
  event,
  roster,
  loading,
  onCreateCall,
  onAttendanceChange,
  onScoreChange,
  onMarkRemainingAbsent,
  onComplete,
  onCancel,
  onClose,
}: {
  event: CalendarClass | null;
  roster: SessionRosterEntry[];
  loading: boolean;
  onCreateCall: (event: CalendarClass) => void;
  onAttendanceChange: (entry: SessionRosterEntry, status: AttendanceStatus) => void;
  onScoreChange: (entry: SessionRosterEntry, field: 'behaviourScore' | 'technicalScore', score: AssessmentScore) => void;
  onMarkRemainingAbsent: () => void;
  onComplete: () => void;
  onCancel: (event: CalendarClass) => void;
  onClose: () => void;
}) {
  if (!event) return null;
  const summary = summarizeAttendance(roster.map((entry) => entry.attendance));
  const canEdit = event.session?.status === 'OPEN' || event.session?.status === 'COMPLETED';
  const isPastOrToday = new Date(event.startsAt) <= new Date();

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.detailModal}>
          <View style={styles.modalHeading}>
            <View style={styles.modalTitleArea}>
              <Text style={styles.modalEyebrow}>{getEventState(event)}</Text>
              <Text style={styles.modalTitle}>{event.title}</Text>
              <Text style={styles.modalSubtitle}>
                {new Date(event.startsAt).toLocaleDateString('pt-PT', {
                  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
                })} às {formatTime(event.startsAt)}
              </Text>
            </View>
            <Pressable accessibilityLabel="Fechar" onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.black} />
          ) : !event.session ? (
            <View style={styles.emptyCallState}>
              <Text style={styles.emptyText}>
                {isPastOrToday
                  ? 'Não existe uma chamada guardada. Ainda podes registar as presenças e concluir esta aula.'
                  : 'Esta é uma aula futura prevista pelo horário.'}
              </Text>
              {isPastOrToday ? (
                <Pressable style={styles.primaryActionButton} onPress={() => onCreateCall(event)}>
                  <Text style={styles.primaryActionText}>Fazer chamada desta aula</Text>
                </Pressable>
              ) : null}
            </View>
          ) : event.session.status === 'CANCELLED' ? (
            <View style={styles.emptyCallState}>
              <Text style={styles.emptyText}>Esta aula está cancelada e não conta como aula dada.</Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.detailContent}>
              <View style={styles.summaryRow}>
                <SummaryValue label="Presentes" value={summary.present} />
                <SummaryValue label="Faltas" value={summary.absent} />
                <SummaryValue label="Justificadas" value={summary.excused} />
              </View>
              <Text style={styles.historicalHint}>
                {event.session.status === 'COMPLETED'
                  ? 'Aula concluída. Podes corrigir a chamada; cada alteração fica guardada automaticamente.'
                  : `${summary.unmarked} aluno${summary.unmarked === 1 ? '' : 's'} por marcar.`}
              </Text>
              {canEdit ? roster.map((entry) => (
                <AttendanceCard
                  entry={entry}
                  key={entry.student.id}
                  onAttendanceChange={(status) => onAttendanceChange(entry, status)}
                  onScoreChange={(field, score) => onScoreChange(entry, field, score)}
                />
              )) : null}
              {event.session.status === 'OPEN' && summary.unmarked > 0 ? (
                <Pressable style={styles.secondaryActionButton} onPress={onMarkRemainingAbsent}>
                  <Text style={styles.secondaryActionText}>Marcar restantes como faltas</Text>
                </Pressable>
              ) : null}
              {event.session.status === 'OPEN' ? (
                <Pressable style={styles.primaryActionButton} onPress={onComplete}>
                  <Text style={styles.primaryActionText}>Concluir aula</Text>
                </Pressable>
              ) : null}
              {summary.present === 0 ? (
                <Pressable style={styles.removeButton} onPress={() => onCancel(event)}>
                  <Text style={styles.removeButtonText}>Remover / cancelar aula</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          )}
          {!loading && !event.session ? (
            <Pressable style={styles.removeButton} onPress={() => onCancel(event)}>
              <Text style={styles.removeButtonText}>Remover / cancelar aula</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function SummaryValue({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.summaryValue}>
      <Text style={styles.summaryNumber}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function getEventState(event: CalendarClass): string {
  if (event.session?.status === 'COMPLETED') return 'Concluída';
  if (event.session?.status === 'OPEN') return 'Em curso';
  if (event.session?.status === 'CANCELLED') return 'Cancelada';
  return new Date(event.startsAt) > new Date() ? 'Agendada' : 'Sem registo';
}

function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('pt-PT') + value.slice(1);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.gray100 },
  content: { padding: spacing.md, paddingBottom: 28, gap: spacing.sm },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  screenTitle: { color: colors.black, fontSize: 22, fontWeight: '900' },
  subtitle: { color: colors.gray500, fontSize: 12, marginTop: 1 },
  todayButton: { minHeight: 38, justifyContent: 'center', borderWidth: 1, borderColor: colors.black, borderRadius: 9, paddingHorizontal: 12 },
  todayButtonText: { color: colors.black, fontWeight: '800' },
  segmented: { flexDirection: 'row', borderWidth: 1, borderColor: colors.black, borderRadius: 10, overflow: 'hidden' },
  segment: { flex: 1, minHeight: 38, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.white },
  segmentSelected: { backgroundColor: colors.black },
  segmentText: { color: colors.black, fontWeight: '800' },
  segmentTextSelected: { color: colors.white },
  navigationRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  arrowButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderRadius: 9, borderWidth: 1, borderColor: colors.gray200 },
  arrowText: { color: colors.black, fontSize: 26, lineHeight: 28 },
  periodLabel: { flex: 1, color: colors.black, fontSize: 15, fontWeight: '900', textAlign: 'center' },
  classCountRow: { flexDirection: 'row', gap: spacing.sm },
  classCountValue: { color: colors.black, fontSize: 20, fontWeight: '900' },
  classCountLabel: { color: colors.gray500, fontSize: 10, marginTop: 1 },
  searchRow: { flexDirection: 'row', gap: spacing.sm },
  searchInput: { flex: 1, minHeight: 40, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.gray300, borderRadius: 9, paddingHorizontal: 10, color: colors.black },
  searchButton: { minHeight: 40, justifyContent: 'center', backgroundColor: colors.black, borderRadius: 9, paddingHorizontal: 12 },
  searchButtonText: { color: colors.white, fontWeight: '800' },
  loading: { minHeight: 240, alignItems: 'center', justifyContent: 'center' },
  monthCard: { backgroundColor: colors.white, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: colors.gray200 },
  weekdayRow: { flexDirection: 'row', backgroundColor: colors.black },
  weekdayLabel: { width: '14.2857%', color: colors.white, fontSize: 10, fontWeight: '800', textAlign: 'center', paddingVertical: 8 },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.2857%', height: 58, padding: 3, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.gray200, backgroundColor: colors.white },
  dayCellSelected: { backgroundColor: colors.gray200 },
  dayNumberRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  dayNumber: { color: colors.black, fontSize: 11, fontWeight: '800' },
  dayNumberOutside: { color: colors.gray300 },
  dayNumberSelected: { color: colors.black },
  todayDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.black },
  eventDot: { marginTop: 3, paddingHorizontal: 2, paddingVertical: 2, borderRadius: 3, backgroundColor: colors.black },
  eventDotAdults: { backgroundColor: colors.gray700 },
  eventDotText: { color: colors.white, fontSize: 7, fontWeight: '800' },
  weekCard: { backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: colors.gray200, overflow: 'hidden' },
  weekDayRow: { flexDirection: 'row', minHeight: 64, borderBottomWidth: 1, borderBottomColor: colors.gray200 },
  weekDate: { width: 58, justifyContent: 'center', alignItems: 'center' },
  weekDateSelected: { backgroundColor: colors.black },
  weekDateWeekday: { color: colors.gray500, fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  weekDateNumber: { color: colors.black, fontSize: 18, fontWeight: '900' },
  weekDateTextSelected: { color: colors.white },
  weekEvents: { flex: 1, padding: spacing.sm, gap: 6, justifyContent: 'center' },
  weekEvent: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.gray100, borderRadius: 8, padding: spacing.sm },
  weekEventTime: { color: colors.black, fontSize: 12, fontWeight: '900' },
  weekEventTitle: { flex: 1, color: colors.black, fontSize: 13, fontWeight: '800' },
  weekEventState: { color: colors.gray500, fontSize: 11 },
  noClass: { color: colors.gray500, fontSize: 13 },
  daySection: { gap: spacing.sm, marginTop: spacing.sm },
  dayTitle: { color: colors.black, fontSize: 18, fontWeight: '900', textTransform: 'capitalize' },
  emptyText: { color: colors.gray500, fontSize: 14, lineHeight: 20 },
  emptyCallState: { gap: spacing.md },
  eventCard: { minHeight: 60, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.gray200, borderRadius: 10, padding: spacing.sm, gap: spacing.sm },
  eventTimeBlock: { width: 66 },
  eventTime: { color: colors.black, fontSize: 17, fontWeight: '900' },
  eventGroup: { color: colors.gray500, fontSize: 11, marginTop: 2 },
  eventInfo: { flex: 1 },
  eventTitle: { color: colors.black, fontSize: 15, fontWeight: '900' },
  eventState: { color: colors.gray500, fontSize: 12, marginTop: 3 },
  chevron: { color: colors.black, fontSize: 28 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  detailModal: { maxHeight: '86%', backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.xl, gap: spacing.lg },
  modalHeading: { flexDirection: 'row', gap: spacing.md },
  modalTitleArea: { flex: 1 },
  modalEyebrow: { color: colors.gray500, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  modalTitle: { color: colors.black, fontSize: 24, fontWeight: '900', marginTop: 3 },
  modalSubtitle: { color: colors.gray700, fontSize: 13, lineHeight: 19, marginTop: 4, textTransform: 'capitalize' },
  closeButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: colors.gray100 },
  closeText: { color: colors.black, fontSize: 28, lineHeight: 30 },
  detailContent: { gap: spacing.lg, paddingBottom: spacing.xl },
  historicalHint: { color: colors.gray700, fontSize: 13, lineHeight: 19 },
  primaryActionButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.black, borderRadius: 10, paddingHorizontal: spacing.md },
  primaryActionText: { color: colors.white, fontSize: 14, fontWeight: '900' },
  secondaryActionButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.black, borderRadius: 10, paddingHorizontal: spacing.md },
  secondaryActionText: { color: colors.black, fontSize: 13, fontWeight: '900' },
  summaryRow: { flexDirection: 'row', gap: spacing.sm },
  summaryValue: { flex: 1, backgroundColor: colors.gray100, borderRadius: 10, padding: spacing.md },
  summaryNumber: { color: colors.black, fontSize: 22, fontWeight: '900' },
  summaryLabel: { color: colors.gray500, fontSize: 10, marginTop: 2 },
  rosterSection: { gap: spacing.sm },
  rosterSectionTitle: { color: colors.black, fontSize: 15, fontWeight: '900' },
  rosterLine: { minHeight: 38, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.gray200 },
  rosterName: { flex: 1, color: colors.black, fontSize: 14, fontWeight: '700' },
  rosterScores: { color: colors.gray700, fontSize: 12, fontWeight: '800' },
  removeButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.black, borderRadius: 10, marginTop: spacing.sm },
  removeButtonText: { color: colors.black, fontSize: 13, fontWeight: '900' },
});
