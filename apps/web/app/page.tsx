import { resetDemo } from './lib/store';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { RealCalendar } from './components/RealCalendar';
import { RealClassesView } from './components/RealClassesView';
import { DataSafetyView } from './components/DataSafetyView';
import {
  listCalendarSessions,
  listStudentMetrics,
  type WebClassSession,
  type WebStudentMetric,
} from './lib/operations';
import {
  findSessionForScheduledSlot,
  lisbonDateKey,
  regularClassSlotsForDateKey,
} from './lib/classSchedule';
import {
  BELT_LABELS,
  CURRENT_STUDENT_GROUPS,
  beltLabel,
  calculateApproximateAge,
  createStudent,
  listStudents,
  setStudentArchived,
  studentGroupLabel,
  updateStudent,
  type BeltColor,
  type StudentGroup as Group,
  type WebStudent as Student,
  type WebStudentInput,
} from './lib/students';

type ViewId =
  | 'dashboard'
  | 'students'
  | 'classes'
  | 'calendar'
  | 'security'
  | 'competitions'
  | 'material'
  | 'graduations';

type Competition = {
  id: number;
  name: string;
  location: string;
  date: string;
  deadline: string;
  interested: number;
  confirmed: number;
  status: string;
};

type OrderLine = {
  id: number;
  item: string;
  size: string;
  quantity: number;
  recipient: string;
  status: 'Necessário' | 'Encomendado' | 'Recebido' | 'Entregue';
};

const navigation: Array<{ id: ViewId; code: string; label: string }> = [
  { id: 'dashboard', code: 'VG', label: 'Visão geral' },
  { id: 'students', code: 'AL', label: 'Alunos' },
  { id: 'classes', code: 'AU', label: 'Aulas' },
  { id: 'calendar', code: 'CA', label: 'Calendário' },
  { id: 'security', code: 'SE', label: 'Segurança' },
  { id: 'competitions', code: 'CO', label: 'Competições' },
  { id: 'material', code: 'MA', label: 'Material' },
  { id: 'graduations', code: 'GR', label: 'Graduações' },
];

const initialCompetitions: Competition[] = [
  {
    id: 1,
    name: 'Open de Jiu-Jitsu · Arena A',
    location: 'Arena A',
    date: '14 set 2026',
    deadline: '05 set 2026',
    interested: 6,
    confirmed: 3,
    status: 'Inscrições abertas',
  },
  {
    id: 2,
    name: 'Arena B BJJ Challenge',
    location: 'Arena B',
    date: '18 out 2026',
    deadline: '07 out 2026',
    interested: 4,
    confirmed: 1,
    status: 'A recolher interesse',
  },
  {
    id: 3,
    name: 'Torneio C',
    location: 'Arena C',
    date: '08 nov 2026',
    deadline: '28 out 2026',
    interested: 5,
    confirmed: 0,
    status: 'Planeamento',
  },
];

const inventory = [
  { item: 'Kimono branco', variant: 'A2', available: 2, reserved: 1, minimum: 2 },
  { item: 'Kimono azul', variant: 'A1', available: 3, reserved: 0, minimum: 1 },
  { item: 'Rashguard preta', variant: 'M', available: 1, reserved: 1, minimum: 3 },
  { item: 'Rashguard preta', variant: 'L', available: 4, reserved: 0, minimum: 2 },
  { item: 'Faixa branca', variant: 'M2', available: 1, reserved: 0, minimum: 4 },
  { item: 'Faixa azul', variant: 'A2', available: 2, reserved: 1, minimum: 1 },
];

const initialOrders: OrderLine[] = [];

const pageTitles: Record<ViewId, { eyebrow: string; title: string }> = {
  dashboard: { eyebrow: 'MAT CLUB DEMO', title: 'Visão geral' },
  students: { eyebrow: 'GESTÃO DA EQUIPA', title: 'Alunos' },
  classes: { eyebrow: 'CHAMADA E HISTÓRICO', title: 'Aulas' },
  calendar: { eyebrow: 'AULAS E EVENTOS', title: 'Calendário' },
  security: { eyebrow: 'CÓPIAS E RECUPERAÇÃO', title: 'Segurança dos dados' },
  competitions: { eyebrow: 'PLANEAMENTO DESPORTIVO', title: 'Competições' },
  material: { eyebrow: 'DISPENSA E ENCOMENDAS', title: 'Material' },
  graduations: { eyebrow: 'EVOLUÇÃO DOS ALUNOS', title: 'Graduações' },
};

function dateLabel(value: string | null): string {
  if (!value) return 'Por indicar';
  return new Date(`${value}T12:00:00`).toLocaleDateString('pt-PT');
}

function studentAgeLabel(birthYear: number | null): string {
  const age = calculateApproximateAge(birthYear);
  return age === null ? 'idade por indicar' : `~${age} anos`;
}

function emptyToNull(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? '').trim();
  return text || null;
}

function studentInputFromForm(form: HTMLFormElement): WebStudentInput {
  const data = new FormData(form);
  const name = String(data.get('name') ?? '').trim();
  const degrees = Number(data.get('degrees'));
  if (name.length < 2) throw new Error('Indica um nome com pelo menos dois caracteres.');
  if (!Number.isInteger(degrees) || degrees < 0 || degrees > 4) {
    throw new Error('O número de graus deve estar entre 0 e 4.');
  }
  const belt = emptyToNull(data.get('belt'));
  const birthYearText = emptyToNull(data.get('birthYear'));
  const birthYear = birthYearText === null ? null : Number(birthYearText);
  const currentYear = new Date().getFullYear();
  if (
    birthYear !== null &&
    (!Number.isInteger(birthYear) || birthYear < 1901 || birthYear > currentYear)
  ) {
    throw new Error(`O ano de nascimento deve estar entre 1901 e ${currentYear}.`);
  }
  return {
    name,
    group: String(data.get('group')) as Group,
    birthYear,
    hasTeamKimono: data.get('hasTeamKimono') === 'on',
    start: emptyToNull(data.get('start')),
    lastGraduation: emptyToNull(data.get('lastGraduation')),
    beltColor: belt as BeltColor | null,
    degrees,
  };
}

function compareStudents(left: Student, right: Student): number {
  return left.group.localeCompare(right.group) || left.name.localeCompare(right.name, 'pt-PT');
}

function readableStudentError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/fetch|network|internet|offline/i.test(message)) {
    return 'Não foi possível ler os dados locais.';
  }
  return message || 'Ocorreu um erro inesperado.';
}

function monthsSince(value: string | null): number | null {
  if (!value) return null;
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  return Math.max(
    0,
    (now.getFullYear() - date.getFullYear()) * 12 + now.getMonth() - date.getMonth(),
  );
}

export default function Home() {
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [students, setStudents] = useState<Student[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [studentSaving, setStudentSaving] = useState(false);
  const [studentFilter, setStudentFilter] = useState<'ALL' | Group>('ALL');
  const [studentSearch, setStudentSearch] = useState('');
  const [showArchivedStudents, setShowArchivedStudents] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [classSessions, setClassSessions] = useState<WebClassSession[]>([]);
  const [studentMetrics, setStudentMetrics] = useState<WebStudentMetric[]>([]);
  const [operationsLoading, setOperationsLoading] = useState(true);
  const [operationsError, setOperationsError] = useState<string | null>(null);
  const [operationsRevision, setOperationsRevision] = useState(0);
  const [competitions, setCompetitions] = useState(initialCompetitions);
  const [orders, setOrders] = useState(initialOrders);
  const [materialTab, setMaterialTab] = useState<'inventory' | 'orders'>('inventory');
  const [graduationTab, setGraduationTab] = useState<'reviews' | 'rules'>('reviews');
  const [rules, setRules] = useState([
    { id: 1, group: 'Kids', belt: 'Branca', months: 6, repeat: 6 },
    { id: 2, group: 'Kids', belt: 'Cinzenta', months: 12, repeat: 6 },
    { id: 3, group: 'Adultos', belt: 'Branca', months: 24, repeat: 12 },
    { id: 4, group: 'Adultos', belt: 'Azul', months: 24, repeat: 12 },
  ]);
  const [modal, setModal] = useState<'student' | 'editStudent' | 'competition' | 'order' | null>(
    null,
  );

  const loadStudents = useCallback(async () => {
    setStudentsLoading(true);
    setStudentsError(null);
    try {
      const nextStudents = await listStudents();
      setStudents(nextStudents);
      setSelectedStudentId((current) =>
        current && nextStudents.some((student) => student.id === current)
          ? current
          : (nextStudents[0]?.id ?? null),
      );
    } catch (error) {
      setStudentsError(readableStudentError(error));
    } finally {
      setStudentsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const loadOperations = useCallback(async () => {
    const now = new Date();
    const from = new Date(now);
    from.setMonth(from.getMonth() - 6);
    const to = new Date(now);
    to.setDate(to.getDate() + 60);
    setOperationsLoading(true);
    setOperationsError(null);
    try {
      const [nextSessions, nextMetrics] = await Promise.all([
        listCalendarSessions(from.toISOString(), to.toISOString()),
        listStudentMetrics(from.toISOString(), now.toISOString()),
      ]);
      setClassSessions(nextSessions);
      setStudentMetrics(nextMetrics);
      setOperationsRevision((current) => current + 1);
    } catch (error) {
      setOperationsError(readableStudentError(error));
    } finally {
      setOperationsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOperations();
  }, [loadOperations]);

  const filteredStudents = useMemo(() => {
    const search = studentSearch.trim().toLocaleLowerCase('pt-PT');
    return students.filter((student) => {
      const matchesGroup = studentFilter === 'ALL' || student.group === studentFilter;
      const matchesSearch = !search || student.name.toLocaleLowerCase('pt-PT').includes(search);
      const matchesStatus = showArchivedStudents || student.status === 'ACTIVE';
      return matchesGroup && matchesSearch && matchesStatus;
    });
  }, [showArchivedStudents, studentFilter, studentSearch, students]);

  const selectedStudent =
    students.find((student) => student.id === selectedStudentId) ?? students[0] ?? null;
  const activeStudents = students.filter((student) => student.status === 'ACTIVE');
  const activeKids1 = activeStudents.filter((student) => student.group === 'KIDS_1').length;
  const activeKids2 = activeStudents.filter(
    (student) => student.group === 'KIDS_2' || student.group === 'KIDS',
  ).length;
  const activeKids = activeKids1 + activeKids2;
  const activeAdults = activeStudents.filter((student) => student.group === 'ADULTS').length;
  const metricsByStudent = new Map(studentMetrics.map((metric) => [metric.studentId, metric]));
  const graduationCandidates = activeStudents
    .map((student) => ({
      id: student.id,
      name: student.name,
      group: studentGroupLabel(student.group),
      belt: `${beltLabel(student.beltColor)} · ${student.degrees} grau${student.degrees === 1 ? '' : 's'}`,
      since: monthsSince(student.lastGraduation ?? student.start),
      review: student.lastGraduation || student.start ? 'Rever perfil' : 'Datas em falta',
      metrics: metricsByStudent.get(student.id) ?? null,
    }))
    .sort((left, right) => (right.since ?? -1) - (left.since ?? -1))
    .slice(0, 6);
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const recentCompleted = classSessions.filter(
    (session) => session.status === 'COMPLETED' && new Date(session.startsAt) >= thirtyDaysAgo,
  );
  const rateFor = (groups?: readonly Group[]) => {
    const relevant = groups
      ? recentCompleted.filter((session) => groups.includes(session.group))
      : recentCompleted;
    const present = relevant.reduce((sum, session) => sum + session.present, 0);
    const recorded = relevant.reduce(
      (sum, session) => sum + session.present + session.absent + session.excused,
      0,
    );
    return recorded > 0 ? Math.round((present / recorded) * 100) : 0;
  };
  const overallAttendance = rateFor();
  const kids1Attendance = rateFor(['KIDS_1']);
  const kids2Attendance = rateFor(['KIDS_2']);
  const adultsAttendance = rateFor(['ADULTS']);
  const pendingCalls = classSessions.filter(
    (session) => session.status === 'OPEN' || session.unmarked > 0,
  ).length;
  const selectedMetric = selectedStudent
    ? (metricsByStudent.get(selectedStudent.id) ?? null)
    : null;
  const assessedMetrics = studentMetrics.filter(
    (metric) => metric.behaviourAverage !== null || metric.technicalAverage !== null,
  );
  const averageBehaviour =
    assessedMetrics.length > 0
      ? assessedMetrics.reduce((sum, metric) => sum + (metric.behaviourAverage ?? 0), 0) /
        assessedMetrics.length
      : null;
  const averageTechnique =
    assessedMetrics.length > 0
      ? assessedMetrics.reduce((sum, metric) => sum + (metric.technicalAverage ?? 0), 0) /
        assessedMetrics.length
      : null;
  const todayKey = lisbonDateKey(new Date());
  const todaySchedule = regularClassSlotsForDateKey(todayKey);

  function topbarAction() {
    if (activeView === 'students') setModal('student');
    else if (activeView === 'competitions') setModal('competition');
    else if (activeView === 'material') setModal('order');
    else if (activeView === 'dashboard') setActiveView('classes');
    else if (activeView === 'classes' || activeView === 'calendar') void loadOperations();
  }

  function actionLabel() {
    if (activeView === 'students') return '+ Novo aluno';
    if (activeView === 'competitions') return '+ Competição';
    if (activeView === 'material') return '+ Material necessário';
    if (activeView === 'dashboard') return 'Ver aulas';
    if (activeView === 'classes' || activeView === 'calendar') return 'Atualizar dados';
    return 'Dados de demonstração';
  }

  async function addStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStudentSaving(true);
    setStudentsError(null);
    try {
      const student = await createStudent(studentInputFromForm(event.currentTarget));
      setStudents((current) => [...current, student].sort(compareStudents));
      setSelectedStudentId(student.id);
      setModal(null);
    } catch (error) {
      setStudentsError(readableStudentError(error));
    } finally {
      setStudentSaving(false);
    }
  }

  async function editStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStudent) return;
    setStudentSaving(true);
    setStudentsError(null);
    try {
      const updated = await updateStudent(
        selectedStudent,
        studentInputFromForm(event.currentTarget),
      );
      setStudents((current) =>
        current
          .map((student) => (student.id === updated.id ? updated : student))
          .sort(compareStudents),
      );
      setModal(null);
    } catch (error) {
      setStudentsError(readableStudentError(error));
    } finally {
      setStudentSaving(false);
    }
  }

  async function toggleStudentArchive(student: Student) {
    setStudentSaving(true);
    setStudentsError(null);
    try {
      const updated = await setStudentArchived(student, student.status === 'ACTIVE');
      setStudents((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (error) {
      setStudentsError(readableStudentError(error));
    } finally {
      setStudentSaving(false);
    }
  }

  function requestStudentArchiveChange(student: Student) {
    const action = student.status === 'ACTIVE' ? 'arquivar' : 'reativar';
    if (!window.confirm(`Pretende ${action} ${student.name}?`)) return;
    void toggleStudentArchive(student);
  }

  function addCompetition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setCompetitions((current) => [
      ...current,
      {
        id: Date.now(),
        name: String(data.get('name')),
        location: String(data.get('location')),
        date: String(data.get('date')),
        deadline: String(data.get('deadline')),
        interested: 0,
        confirmed: 0,
        status: 'Planeamento',
      },
    ]);
    setModal(null);
  }

  function addOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setOrders((current) => [
      ...current,
      {
        id: Date.now(),
        item: String(data.get('item')),
        size: String(data.get('size')),
        quantity: Number(data.get('quantity')),
        recipient: String(data.get('recipient')),
        status: 'Necessário',
      },
    ]);
    setMaterialTab('orders');
    setModal(null);
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div>
            <strong>MAT CLUB</strong>
            <span>DEMO</span>
          </div>
        </div>
        <nav aria-label="Navegação principal">
          <p className="nav-kicker">GESTÃO</p>
          {navigation.map((item) => (
            <button
              className={activeView === item.id ? 'nav-item active' : 'nav-item'}
              key={item.id}
              onClick={() => setActiveView(item.id)}
            >
              <span>{item.code}</span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <span className="status-dot" />
          <div>
            <strong>Demonstração</strong>
            <small>Sem ligação externa</small>
          </div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">{pageTitles[activeView].eyebrow}</p>
            <h1>{pageTitles[activeView].title}</h1>
          </div>
          <div className="topbar-actions">
            <button
              className="secondary-button"
              onClick={() => {
                if (confirm('Repor todos os dados fictícios?')) {
                  resetDemo();
                  location.reload();
                }
              }}
            >
              Repor demo
            </button>
            <span className="demo-pill">Dados fictícios · apenas neste navegador</span>
            {activeView !== 'security' ? (
              <button className="primary-button" onClick={topbarAction}>
                {actionLabel()}
              </button>
            ) : null}
          </div>
        </header>

        {activeView === 'dashboard' && (
          <div className="dashboard">
            <section className="hero-panel">
              <div>
                <p className="eyebrow light">MAT CLUB JIU-JITSU · DEMO</p>
                <h2>A equipa, organizada.</h2>
                <p>Presenças, evolução e graduações com dados fictícios.</p>
              </div>
            </section>
            <section className="metric-grid" aria-label="Indicadores principais">
              <Metric
                label="ALUNOS ATIVOS"
                value={String(activeStudents.length)}
                detail={`${activeKids} kids · ${activeAdults} adultos`}
              />
              <Metric
                label="PRESENÇA · 30 DIAS"
                value={recentCompleted.length > 0 ? `${overallAttendance}%` : '—'}
                detail={`${recentCompleted.length} aulas concluídas`}
                positive={overallAttendance >= 75}
              />
              <Metric
                label="PERFIS PARA GRADUAÇÃO"
                value={String(graduationCandidates.length)}
                detail="Ordenados pelo tempo registado"
                attention
              />
              <Metric
                label="AULAS · 30 DIAS"
                value={String(recentCompleted.length)}
                detail={`${pendingCalls} chamada${pendingCalls === 1 ? '' : 's'} por concluir`}
              />
            </section>
            <section className="dashboard-grid">
              <article className="panel classes-panel">
                <PanelHeading
                  kicker="PRÓXIMAS AULAS"
                  title="Treinos de hoje"
                  action="Ver calendário"
                  onAction={() => setActiveView('calendar')}
                />
                {todaySchedule.length === 0 ? (
                  <p className="panel-footnote">Hoje não existem aulas regulares.</p>
                ) : null}
                {todaySchedule.map((slot) => (
                  <ClassRow
                    key={`${slot.group}:${slot.time}`}
                    time={slot.time}
                    group={studentGroupLabel(slot.group)}
                    count={`${slot.group === 'KIDS' ? activeKids : slot.group === 'KIDS_1' ? activeKids1 : slot.group === 'KIDS_2' ? activeKids2 : activeAdults} alunos ativos`}
                    session={findSessionForScheduledSlot(
                      classSessions,
                      todayKey,
                      slot.group,
                      slot.time,
                    )}
                  />
                ))}
              </article>
              <article className="panel attendance-panel">
                <PanelHeading
                  kicker="PRESENÇAS"
                  title="Últimos 30 dias"
                  figure={recentCompleted.length > 0 ? `${overallAttendance}%` : '—'}
                />
                <Progress label="Kids 1" value={kids1Attendance} />
                <Progress label="Kids 2" value={kids2Attendance} />
                <Progress label="Adultos" value={adultsAttendance} />
                <p className="panel-footnote">
                  Baseado em {recentCompleted.length} aulas concluídas.
                </p>
              </article>
              <article className="panel priority-panel">
                <PanelHeading kicker="PRIORIDADES" title="A precisar da tua atenção" />
                <Priority
                  number={String(graduationCandidates.length).padStart(2, '0')}
                  title="Perfis a rever para graduação"
                  detail="Ordenados pelas datas disponíveis no perfil."
                  action="Rever"
                  onAction={() => setActiveView('graduations')}
                />
                <Priority
                  number={String(pendingCalls).padStart(2, '0')}
                  title="Chamadas por concluir"
                  detail="Aulas abertas ou com alunos por responder."
                  action="Aulas"
                  onAction={() => setActiveView('classes')}
                />
              </article>
              <article className="panel evolution-panel">
                <div>
                  <span className="eyebrow">EVOLUÇÃO · 6 MESES</span>
                  <h3>Médias dos alunos avaliados</h3>
                  <p>Calculadas apenas com avaliações locais de alunos presentes.</p>
                  <div className="competition-meta">
                    <span>Comportamento {averageBehaviour?.toFixed(1) ?? '—'}</span>
                    <span>Técnica {averageTechnique?.toFixed(1) ?? '—'}</span>
                  </div>
                </div>
              </article>
            </section>
          </div>
        )}

        {activeView === 'students' && (
          <div className="page-content">
            <section className="section-toolbar">
              <div className="segmented">
                {(['ALL', ...CURRENT_STUDENT_GROUPS] as const).map((filter) => (
                  <button
                    className={studentFilter === filter ? 'selected' : ''}
                    key={filter}
                    onClick={() => setStudentFilter(filter)}
                  >
                    {filter === 'ALL' ? 'Todos' : studentGroupLabel(filter)}
                  </button>
                ))}
              </div>
              <div className="student-toolbar-actions">
                <button
                  className="archive-filter"
                  onClick={() => setShowArchivedStudents((current) => !current)}
                >
                  {showArchivedStudents ? 'Ocultar arquivados' : 'Mostrar arquivados'}
                </button>
                <input
                  className="search-input"
                  aria-label="Pesquisar alunos"
                  placeholder="Pesquisar aluno…"
                  value={studentSearch}
                  onChange={(event) => setStudentSearch(event.target.value)}
                />
              </div>
            </section>
            {studentsError ? (
              <section className="data-error" role="alert">
                <div>
                  <strong>Não foi possível atualizar os alunos</strong>
                  <span>{studentsError}</span>
                </div>
                <button onClick={() => void loadStudents()}>Tentar novamente</button>
              </section>
            ) : null}
            <section className="students-layout">
              <article className="data-card table-card">
                <div className="card-title">
                  <div>
                    <span>DEMO LOCAL</span>
                    <h2>{studentsLoading ? 'A carregar…' : `${filteredStudents.length} perfis`}</h2>
                  </div>
                  <div className="card-title-actions">
                    <small>Dados deste navegador</small>
                    <button disabled={studentsLoading} onClick={() => void loadStudents()}>
                      Atualizar
                    </button>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Aluno</th>
                        <th>Turma</th>
                        <th>Faixa</th>
                        <th>Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStudents.map((student) => (
                        <tr
                          className={selectedStudent?.id === student.id ? 'selected-row' : ''}
                          key={student.id}
                          onClick={() => setSelectedStudentId(student.id)}
                        >
                          <td>
                            <strong>{student.name}</strong>
                            <span>
                              {studentAgeLabel(student.birthYear)} · Início{' '}
                              {dateLabel(student.start)}
                            </span>
                          </td>
                          <td>
                            <Tag>{studentGroupLabel(student.group)}</Tag>
                          </td>
                          <td>
                            {beltLabel(student.beltColor)} · {student.degrees} grau
                            {student.degrees === 1 ? '' : 's'}
                          </td>
                          <td>
                            <Tag tone={student.status === 'ACTIVE' ? 'dark' : 'light'}>
                              {student.status === 'ACTIVE' ? 'Ativo' : 'Arquivado'}
                            </Tag>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!studentsLoading && filteredStudents.length === 0 ? (
                    <p className="empty-data">
                      Ainda não existem alunos neste filtro. Adiciona um aluno fictício.
                    </p>
                  ) : null}
                </div>
              </article>
              {selectedStudent ? (
                <aside className="profile-card">
                  <div className="profile-avatar">
                    {selectedStudent.name
                      .split(' ')
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join('')}
                  </div>
                  <span className="eyebrow">PERFIL DO ALUNO</span>
                  <h2>{selectedStudent.name}</h2>
                  <p>
                    Turma {studentGroupLabel(selectedStudent.group)} ·{' '}
                    {studentAgeLabel(selectedStudent.birthYear)}
                  </p>
                  <div className="profile-grid">
                    <ProfileStat
                      label="Ano de nascimento"
                      value={
                        selectedStudent.birthYear === null
                          ? 'Por indicar'
                          : String(selectedStudent.birthYear)
                      }
                    />
                    <ProfileStat label="Faixa" value={beltLabel(selectedStudent.beltColor)} />
                    <ProfileStat label="Graus" value={String(selectedStudent.degrees)} />
                    <ProfileStat label="Início" value={dateLabel(selectedStudent.start)} />
                    <ProfileStat
                      label="Última graduação"
                      value={dateLabel(selectedStudent.lastGraduation)}
                    />
                    <ProfileStat
                      label="Estado"
                      value={selectedStudent.status === 'ACTIVE' ? 'Ativo' : 'Arquivado'}
                    />
                  </div>
                  <div className="profile-grid metrics-grid">
                    <ProfileStat
                      label="Presença · 6 meses"
                      value={
                        selectedMetric?.attendanceRate === null || selectedMetric === null
                          ? '—'
                          : `${selectedMetric.attendanceRate}%`
                      }
                    />
                    <ProfileStat
                      label="Aulas registadas"
                      value={String(selectedMetric?.recordedClasses ?? 0)}
                    />
                    <ProfileStat
                      label="Comportamento"
                      value={selectedMetric?.behaviourAverage?.toFixed(1) ?? '—'}
                    />
                    <ProfileStat
                      label="Técnica"
                      value={selectedMetric?.technicalAverage?.toFixed(1) ?? '—'}
                    />
                  </div>
                  <div className="profile-grid">
                    <ProfileStat
                      label="Kimono da equipa"
                      value={selectedStudent.hasTeamKimono ? 'Sim' : 'Não'}
                    />
                  </div>
                  <div className="profile-actions">
                    <button
                      className="secondary-button"
                      disabled={studentSaving}
                      onClick={() => setModal('editStudent')}
                    >
                      Editar perfil
                    </button>
                    <button
                      className="secondary-button"
                      disabled={studentSaving}
                      onClick={() => requestStudentArchiveChange(selectedStudent)}
                    >
                      {selectedStudent.status === 'ACTIVE' ? 'Arquivar' : 'Reativar'}
                    </button>
                  </div>
                </aside>
              ) : (
                <aside className="profile-card empty-profile">
                  <span className="eyebrow">PERFIL DO ALUNO</span>
                  <h2>Nenhum aluno disponível</h2>
                  <p>Adiciona um aluno fictício.</p>
                </aside>
              )}
            </section>
          </div>
        )}

        {activeView === 'classes' && (
          <RealClassesView
            sessions={classSessions}
            loading={operationsLoading}
            error={operationsError}
            onRetry={() => void loadOperations()}
            onChanged={loadOperations}
          />
        )}

        {activeView === 'calendar' && <RealCalendar refreshToken={operationsRevision} />}

        {activeView === 'security' && <DataSafetyView />}

        {activeView === 'competitions' && (
          <div className="page-content">
            <section className="summary-strip">
              <Summary label="Próximas" value={String(competitions.length)} />
              <Summary
                label="Interessados"
                value={String(competitions.reduce((sum, item) => sum + item.interested, 0))}
              />
              <Summary
                label="Confirmados"
                value={String(competitions.reduce((sum, item) => sum + item.confirmed, 0))}
              />
              <Summary label="Inscrições a fechar" value="1" />
            </section>
            <section className="competition-list">
              {competitions.map((competition, index) => (
                <article className="competition-card" key={competition.id}>
                  <div className="competition-index">{String(index + 1).padStart(2, '0')}</div>
                  <div className="competition-main">
                    <Tag>{competition.status}</Tag>
                    <h2>{competition.name}</h2>
                    <p>
                      {competition.location} · {competition.date}
                    </p>
                    <span>
                      Prazo de inscrição: <strong>{competition.deadline}</strong>
                    </span>
                  </div>
                  <div className="interest-stats">
                    <div>
                      <strong>{competition.interested}</strong>
                      <span>Interessados</span>
                    </div>
                    <div>
                      <strong>{competition.confirmed}</strong>
                      <span>Confirmados</span>
                    </div>
                    <button>Gerir alunos</button>
                  </div>
                </article>
              ))}
            </section>
          </div>
        )}

        {activeView === 'material' && (
          <div className="page-content">
            <section className="section-toolbar">
              <div className="segmented">
                <button
                  className={materialTab === 'inventory' ? 'selected' : ''}
                  onClick={() => setMaterialTab('inventory')}
                >
                  Inventário
                </button>
                <button
                  className={materialTab === 'orders' ? 'selected' : ''}
                  onClick={() => setMaterialTab('orders')}
                >
                  Lista e encomendas
                </button>
              </div>
              <span className="toolbar-note">Stock demonstrativo · não persistente</span>
            </section>
            {materialTab === 'inventory' ? (
              <>
                <section className="summary-strip">
                  <Summary label="Artigos disponíveis" value="13" />
                  <Summary label="Reservados" value="3" />
                  <Summary label="Stock reduzido" value="3" />
                  <Summary label="Tipos de artigo" value="3" />
                </section>
                <article className="data-card table-card">
                  <div className="card-title">
                    <div>
                      <span>DISPENSA</span>
                      <h2>Inventário atual</h2>
                    </div>
                    <small>Kimono · Rashguard · Faixa</small>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Artigo</th>
                          <th>Tamanho</th>
                          <th>Disponível</th>
                          <th>Reservado</th>
                          <th>Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {inventory.map((row) => (
                          <tr key={`${row.item}-${row.variant}`}>
                            <td>
                              <strong>{row.item}</strong>
                            </td>
                            <td>{row.variant}</td>
                            <td>{row.available}</td>
                            <td>{row.reserved}</td>
                            <td>
                              {row.available <= row.minimum ? (
                                <Tag tone="dark">Repor stock</Tag>
                              ) : (
                                <Tag>Disponível</Tag>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              </>
            ) : (
              <article className="data-card order-card">
                <div className="card-title">
                  <div>
                    <span>ACOMPANHAMENTO</span>
                    <h2>Material necessário e encomendas</h2>
                  </div>
                  <small>{orders.length} linhas no histórico demonstrativo</small>
                </div>
                <div className="order-board">
                  {(['Necessário', 'Encomendado', 'Recebido', 'Entregue'] as const).map(
                    (status) => (
                      <section className="order-column" key={status}>
                        <header>
                          <span>{status}</span>
                          <b>{orders.filter((order) => order.status === status).length}</b>
                        </header>
                        {orders
                          .filter((order) => order.status === status)
                          .map((order) => (
                            <article className="order-ticket" key={order.id}>
                              <strong>
                                {order.quantity}× {order.item}
                              </strong>
                              <span>Tamanho {order.size}</span>
                              <small>Para: {order.recipient}</small>
                            </article>
                          ))}
                      </section>
                    ),
                  )}
                </div>
              </article>
            )}
          </div>
        )}

        {activeView === 'graduations' && (
          <div className="page-content">
            <section className="section-toolbar">
              <div className="segmented">
                <button
                  className={graduationTab === 'reviews' ? 'selected' : ''}
                  onClick={() => setGraduationTab('reviews')}
                >
                  Revisões
                </button>
                <button
                  className={graduationTab === 'rules' ? 'selected' : ''}
                  onClick={() => setGraduationTab('rules')}
                >
                  Critérios editáveis
                </button>
              </div>
              <span className="toolbar-note">A aplicação recomenda; o professor decide.</span>
            </section>
            {graduationTab === 'reviews' ? (
              <section className="graduation-grid">
                {graduationCandidates.map((candidate) => (
                  <article className="graduation-card" key={candidate.id}>
                    <div className="graduation-head">
                      <div className="profile-avatar small">
                        {candidate.name
                          .split(' ')
                          .map((part) => part[0])
                          .join('')}
                      </div>
                      <Tag>{candidate.review}</Tag>
                    </div>
                    <h2>{candidate.name}</h2>
                    <p>
                      {candidate.group} · {candidate.belt}
                    </p>
                    <div className="graduation-details">
                      <ProfileStat
                        label="Tempo registado"
                        value={
                          candidate.since === null ? 'Por indicar' : `${candidate.since} meses`
                        }
                      />
                      <ProfileStat
                        label="Presença 6M"
                        value={
                          candidate.metrics?.attendanceRate === null || !candidate.metrics
                            ? '—'
                            : `${candidate.metrics.attendanceRate}%`
                        }
                      />
                      <ProfileStat
                        label="Comportamento"
                        value={candidate.metrics?.behaviourAverage?.toFixed(1) ?? '—'}
                      />
                      <ProfileStat
                        label="Técnica"
                        value={candidate.metrics?.technicalAverage?.toFixed(1) ?? '—'}
                      />
                    </div>
                    <div className="graduation-actions">
                      <button className="secondary-button">Adiar revisão</button>
                      <button className="primary-button">Registar graduação</button>
                    </div>
                  </article>
                ))}
              </section>
            ) : (
              <article className="data-card rules-card">
                <div className="card-title">
                  <div>
                    <span>DOCUMENTO PLACEHOLDER</span>
                    <h2>Critérios de graduação</h2>
                  </div>
                  <Tag tone="dark">Editar antes de usar</Tag>
                </div>
                <p className="rules-warning">
                  Estes valores são apenas exemplos para testar a interface. Não representam uma
                  regra oficial da equipa ou federação.
                </p>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Turma</th>
                        <th>Faixa atual</th>
                        <th>Primeira revisão</th>
                        <th>Repetir revisão</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rules.map((rule) => (
                        <tr key={rule.id}>
                          <td>{rule.group}</td>
                          <td>
                            <strong>{rule.belt}</strong>
                          </td>
                          <td>
                            <label className="number-field">
                              <input
                                type="number"
                                value={rule.months}
                                onChange={(event) =>
                                  setRules((current) =>
                                    current.map((item) =>
                                      item.id === rule.id
                                        ? { ...item, months: Number(event.target.value) }
                                        : item,
                                    ),
                                  )
                                }
                              />{' '}
                              meses
                            </label>
                          </td>
                          <td>
                            <label className="number-field">
                              <input
                                type="number"
                                value={rule.repeat}
                                onChange={(event) =>
                                  setRules((current) =>
                                    current.map((item) =>
                                      item.id === rule.id
                                        ? { ...item, repeat: Number(event.target.value) }
                                        : item,
                                    ),
                                  )
                                }
                              />{' '}
                              meses
                            </label>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button className="secondary-button add-rule">+ Adicionar regra</button>
              </article>
            )}
          </div>
        )}
      </section>

      {modal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setModal(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button className="modal-close" aria-label="Fechar" onClick={() => setModal(null)}>
              ×
            </button>
            {modal === 'student' && (
              <StudentDataForm
                title="Adicionar aluno"
                student={null}
                onSubmit={addStudent}
                busy={studentSaving}
                error={studentsError}
              />
            )}
            {modal === 'editStudent' && selectedStudent && (
              <StudentDataForm
                title="Editar perfil"
                student={selectedStudent}
                onSubmit={editStudent}
                submitLabel="Guardar alterações"
                busy={studentSaving}
                error={studentsError}
              />
            )}
            {modal === 'competition' && (
              <DemoForm
                title="Nova competição"
                intro="Adiciona uma competição à lista desta sessão de demonstração."
                onSubmit={addCompetition}
              >
                <Field label="Nome">
                  <input name="name" required placeholder="Nome da competição" />
                </Field>
                <div className="form-grid">
                  <Field label="Local">
                    <input name="location" required placeholder="Arena A" />
                  </Field>
                  <Field label="Data">
                    <input name="date" required placeholder="14 set 2026" />
                  </Field>
                </div>
                <Field label="Prazo de inscrição">
                  <input name="deadline" required placeholder="05 set 2026" />
                </Field>
              </DemoForm>
            )}
            {modal === 'order' && (
              <DemoForm
                title="Material necessário"
                intro="Regista uma peça e o aluno para quem se destina."
                onSubmit={addOrder}
              >
                <div className="form-grid">
                  <Field label="Tipo">
                    <select name="item">
                      <option>Kimono branco</option>
                      <option>Kimono azul</option>
                      <option>Rashguard preta</option>
                      <option>Faixa branca</option>
                      <option>Faixa azul</option>
                    </select>
                  </Field>
                  <Field label="Tamanho">
                    <input name="size" required placeholder="A2, M, M2…" />
                  </Field>
                </div>
                <div className="form-grid">
                  <Field label="Quantidade">
                    <input name="quantity" type="number" min="1" defaultValue="1" />
                  </Field>
                  <Field label="Destinatário">
                    <select name="recipient">
                      {students.map((student) => (
                        <option key={student.id}>{student.name}</option>
                      ))}
                      <option>Stock geral</option>
                    </select>
                  </Field>
                </div>
              </DemoForm>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function Metric({
  label,
  value,
  detail,
  positive,
  attention,
}: {
  label: string;
  value: string;
  detail: string;
  positive?: boolean;
  attention?: boolean;
}) {
  return (
    <article className={attention ? 'metric-card attention' : 'metric-card'}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small className={positive ? 'positive' : ''}>{detail}</small>
    </article>
  );
}

function PanelHeading({
  kicker,
  title,
  action,
  onAction,
  figure,
}: {
  kicker: string;
  title: string;
  action?: string;
  onAction?: () => void;
  figure?: string;
}) {
  return (
    <div className="panel-heading">
      <div>
        <span>{kicker}</span>
        <h3>{title}</h3>
      </div>
      {action && <button onClick={onAction}>{action}</button>}
      {figure && <b>{figure}</b>}
    </div>
  );
}

function ClassRow({
  time,
  group,
  count,
  session,
}: {
  time: string;
  group: string;
  count: string;
  session: WebClassSession | null;
}) {
  const status =
    session?.status === 'COMPLETED'
      ? 'Concluída'
      : session?.status === 'CANCELLED'
        ? 'Cancelada'
        : session?.status === 'OPEN'
          ? 'Em curso'
          : 'Chamada pendente';
  return (
    <div className="class-row">
      <time>{time}</time>
      <div className={`class-marker ${group === 'Kids' ? 'kids' : 'adults'}`} />
      <div>
        <strong>{group}</strong>
        <span>{count}</span>
      </div>
      <span className="class-status">{status}</span>
    </div>
  );
}

function Progress({ label, value }: { label: string; value: number }) {
  return (
    <div className="progress-row">
      <div>
        <span>{label}</span>
        <strong>{value}%</strong>
      </div>
      <div className="progress-track">
        <span style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function Priority({
  number,
  title,
  detail,
  action,
  onAction,
}: {
  number: string;
  title: string;
  detail: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="priority-item">
      <span className="priority-number">{number}</span>
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      <button onClick={onAction}>{action}</button>
    </div>
  );
}

function Tag({ children, tone = 'light' }: { children: React.ReactNode; tone?: 'light' | 'dark' }) {
  return <span className={`tag ${tone}`}>{children}</span>;
}

function ProfileStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="profile-stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="summary-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function StudentDataForm({
  title,
  student,
  onSubmit,
  submitLabel = 'Adicionar',
  busy,
  error,
}: {
  title: string;
  student: Student | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  submitLabel?: string;
  busy: boolean;
  error: string | null;
}) {
  return (
    <DemoForm
      title={title}
      kicker="DEMO LOCAL"
      intro="Usa apenas dados fictícios. As alterações ficam neste navegador."
      onSubmit={onSubmit}
      submitLabel={submitLabel}
      busy={busy}
      error={error}
    >
      <Field label="Nome">
        <input name="name" required placeholder="Nome do aluno" defaultValue={student?.name} />
      </Field>
      <div className="form-grid">
        <Field label="Turma">
          <select
            name="group"
            defaultValue={student?.group === 'KIDS' ? 'KIDS_2' : (student?.group ?? 'KIDS_1')}
          >
            <option value="KIDS_1">Kids 1</option>
            <option value="KIDS_2">Kids 2</option>
            <option value="ADULTS">Adultos</option>
          </select>
        </Field>
        <Field label="Faixa">
          <select name="belt" defaultValue={student?.beltColor ?? 'WHITE'}>
            <option value="">Por indicar</option>
            {Object.entries(BELT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Ano de nascimento">
          <input
            name="birthYear"
            type="number"
            min="1901"
            max={new Date().getFullYear()}
            inputMode="numeric"
            defaultValue={student?.birthYear ?? ''}
          />
        </Field>
        <Field label="Início no jiu-jitsu">
          <input name="start" type="date" defaultValue={student?.start ?? ''} />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Graus">
          <input
            name="degrees"
            type="number"
            min="0"
            max="4"
            defaultValue={student?.degrees ?? 0}
          />
        </Field>
        <Field label="Última graduação">
          <input name="lastGraduation" type="date" defaultValue={student?.lastGraduation ?? ''} />
        </Field>
      </div>
      <label className="kimono-checkbox">
        <input
          name="hasTeamKimono"
          type="checkbox"
          defaultChecked={student?.hasTeamKimono ?? false}
          disabled={busy}
        />
        <span>Já tem kimono da equipa</span>
      </label>
    </DemoForm>
  );
}

function DemoForm({
  title,
  intro,
  onSubmit,
  children,
  submitLabel = 'Adicionar',
  kicker = 'DADOS DE DEMONSTRAÇÃO',
  busy = false,
  error = null,
}: {
  title: string;
  intro: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: React.ReactNode;
  submitLabel?: string;
  kicker?: string;
  busy?: boolean;
  error?: string | null;
}) {
  return (
    <form onSubmit={onSubmit}>
      <span className="eyebrow">{kicker}</span>
      <h2 id="modal-title">{title}</h2>
      <p>{intro}</p>
      {children}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="primary-button submit-button" disabled={busy} type="submit">
        {busy ? 'A guardar…' : submitLabel}
      </button>
    </form>
  );
}
