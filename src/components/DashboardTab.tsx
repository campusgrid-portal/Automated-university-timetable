import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  Database,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import {
  DAYS,
  DEFAULT_SHIFT_CONFIG,
  getEffectiveTimeSlots,
  getShiftTimeWindowLabel,
} from '../types/timetable';
import type {
  ActiveTab,
  AppState,
  AuditLogEntry,
  AuthSession,
  DayOfWeek,
} from '../types/timetable';
import { getSafeExportPrefix } from '../utils/branding';
import { computeIdleRoomsSnapshot, isBreakLikeSubject, isSubjectAssignedToDepartment } from '../utils/scheduler';

interface DashboardTabProps {
  state: AppState;
  session: AuthSession;
  departmentLogs?: AuditLogEntry[];
  lowRatedCount?: number;
  isGenerating: boolean;
  needsRegeneration: boolean;
  onGenerateTimetable: (departmentId?: string) => void;
  onMoveEntry?: (entryId: string, day: DayOfWeek, slotIndex: number, roomId: string) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onNavigateManage: (subTab: 'classes' | 'teachers' | 'subjects' | 'rooms' | 'departments') => void;
  onOpenChangePassword?: () => void;
  onOpenImportDataset?: () => void;
}

const DEPT_BADGE_STYLES: Record<string, string> = {
  'dept-it': 'bg-[#0F294A] text-white',
  'dept-cs': 'bg-[#1D4ED8] text-white',
  'dept-se': 'bg-[#B45309] text-white',
  'dept-ds': 'bg-slate-100 text-[#0F294A] border border-slate-300',
  'dept-bba': 'bg-emerald-700 text-white',
};

export const DashboardTab: React.FC<DashboardTabProps> = ({
  state,
  session,
  departmentLogs = [],
  lowRatedCount = 0,
  isGenerating,
  needsRegeneration,
  onGenerateTimetable,
  onMoveEntry,
  onNavigateTab,
  onNavigateManage,
  onOpenChangePassword,
  onOpenImportDataset,
}) => {
  const {
    departments,
    semestersCount,
    teachers,
    rooms,
    subjects,
    timetable,
    verification,
    absentRecords,
  } = state;

  const isAdmin = session.role === 'admin';
  const perms = session.permissions;

  const allowedDeptIds = useMemo(() => {
    if (!isAdmin) return departments.map((d) => d.id);
    if (session.allowedDepartmentIds && session.allowedDepartmentIds.length > 0 && !session.allowedDepartmentIds.includes('*')) {
      return session.allowedDepartmentIds;
    }
    return session.departmentId && session.departmentId !== 'all'
      ? [session.departmentId]
      : departments.map((d) => d.id);
  }, [isAdmin, session.allowedDepartmentIds, session.departmentId, departments]);

  const authorizedDepartments = useMemo(
    () => (isAdmin ? departments.filter((d) => allowedDeptIds.includes(d.id)) : departments),
    [isAdmin, departments, allowedDeptIds]
  );

  const [selectedDeptScope, setSelectedDeptScope] = useState<string>(() =>
    authorizedDepartments.length === 1 ? authorizedDepartments[0].id : 'authorized'
  );
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);
  const [energyDay, setEnergyDay] = useState<DayOfWeek>('Monday');
  const [energySlotIndex, setEnergySlotIndex] = useState<number>(effectiveSlots[0]?.index ?? 0);

  const activeScopeIds = useMemo(() => {
    if (!isAdmin) return departments.map((d) => d.id);
    if (selectedDeptScope !== 'authorized' && allowedDeptIds.includes(selectedDeptScope)) {
      return [selectedDeptScope];
    }
    return allowedDeptIds;
  }, [isAdmin, departments, selectedDeptScope, allowedDeptIds]);

  const scopedDepartments = useMemo(
    () => (isAdmin ? departments.filter((d) => activeScopeIds.includes(d.id)) : departments),
    [isAdmin, departments, activeScopeIds]
  );

  const scopedTeachers = useMemo(
    () => (isAdmin ? teachers.filter((t) => activeScopeIds.includes(t.departmentId)) : teachers),
    [isAdmin, teachers, activeScopeIds]
  );

  const scopedSubjects = useMemo(
    () =>
      (isAdmin
        ? subjects.filter((s) =>
            activeScopeIds.some((deptId) => isSubjectAssignedToDepartment(s, deptId))
          )
        : subjects
      ).filter((s) => !isBreakLikeSubject(s)),
    [isAdmin, subjects, activeScopeIds]
  );

  const scopedTimetable = useMemo(
    () => (isAdmin ? timetable.filter((e) => activeScopeIds.includes(e.departmentId)) : timetable),
    [isAdmin, timetable, activeScopeIds]
  );

  const scopedRooms = useMemo(
    () =>
      isAdmin
        ? rooms.filter((r) => !r.departmentId || activeScopeIds.includes(r.departmentId))
        : rooms,
    [isAdmin, rooms, activeScopeIds]
  );

  const scopedClasses = useMemo(
    () =>
      (state.classes ?? []).filter((c) => !isAdmin || activeScopeIds.includes(c.departmentId)),
    [state.classes, isAdmin, activeScopeIds]
  );

  const scopedSections = useMemo(() => {
    const classIdSet = new Set(scopedClasses.map((c) => c.id));
    return (state.sections ?? []).filter(
      (sec) => classIdSet.has(sec.classId) || !isAdmin || activeScopeIds.includes(sec.departmentId)
    );
  }, [state.sections, scopedClasses, isAdmin, activeScopeIds]);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const entryDeptMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of timetable) {
      map.set(e.id, e.departmentId);
    }
    return map;
  }, [timetable]);

  const conflicts = useMemo(() => {
    const allConflicts = verification.conflicts ?? [];
    if (!isAdmin) return allConflicts;
    return allConflicts.filter((c) => {
      if (!c.entryId) return true;
      const entryDept = entryDeptMap.get(c.entryId);
      return !entryDept || activeScopeIds.includes(entryDept);
    });
  }, [verification.conflicts, isAdmin, entryDeptMap, activeScopeIds]);

  const studentClashes = verification.studentClashes ?? 0;
  const capacityMismatches = verification.capacityMismatches ?? 0;
  const availabilityViolations = verification.availabilityViolations ?? 0;
  const labEquipmentMismatches = verification.labEquipmentMismatches ?? 0;
  const workloadImbalanceCount = verification.workloadImbalanceCount ?? 0;
  const labIssues = verification.labMismatches + labEquipmentMismatches;

  const totalClashes =
    verification.teacherClashes +
    studentClashes +
    verification.roomClashes +
    capacityMismatches +
    verification.freeGaps +
    labIssues +
    availabilityViolations +
    (verification.shiftMismatches || 0) +
    (verification.dailyLimitViolations || 0) +
    workloadImbalanceCount;

  const labRoomsCount = scopedRooms.filter((r) => r.type !== 'Lecture Hall').length;
  const operationalLabRooms = scopedRooms.filter(
    (r) => r.type !== 'Lecture Hall' && r.isOperational !== false
  ).length;
  const lectureHallsCount = scopedRooms.length - labRoomsCount;

  const morningTeachers = scopedTeachers.filter((t) => t.shift === 'Morning').length;
  const eveningTeachers = scopedTeachers.filter((t) => t.shift === 'Evening').length;
  const bothShiftTeachers = scopedTeachers.filter((t) => t.shift === 'Both').length;

  const morningSessionsCount = isAdmin
    ? scopedTimetable.filter((e) => e.shift === 'Morning').length
    : verification.morningSessions ?? timetable.filter((e) => e.shift === 'Morning').length;
  const eveningSessionsCount = isAdmin
    ? scopedTimetable.filter((e) => e.shift === 'Evening').length
    : verification.eveningSessions ?? timetable.filter((e) => e.shift === 'Evening').length;

  const labSubjectIds = useMemo(
    () => new Set(subjects.filter((s) => s.isLab).map((s) => s.id)),
    [subjects]
  );

  const labSessionsCount = isAdmin
    ? scopedTimetable.filter((e) => labSubjectIds.has(e.subjectId)).length
    : verification.labSessions ??
      timetable.filter((e) => labSubjectIds.has(e.subjectId)).length;

  const todayStr = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  })();

  const absentTodayCount = absentRecords.filter((r) => {
    if (r.date !== todayStr) return false;
    if (!isAdmin) return true;
    const t = teacherMap.get(r.teacherId);
    return t ? activeScopeIds.includes(t.departmentId) : false;
  }).length;

  const formattedTime = (() => {
    try {
      return new Date(verification.generatedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return 'Just now';
    }
  })();

  const canManageTeachers = !perms || perms.manageTeachers;
  const canManageSubjects = !perms || perms.manageSubjects;
  const canManageRooms = !perms || perms.manageRooms;
  const canGenerate = !perms || perms.generateTimetable;
  const canReschedule = !perms || perms.rescheduleTimetable;
  const canManageSubstitutes = !perms || perms.manageSubstitutes;
  const canViewReports = !perms || perms.viewReports;

  const defaultManageSubTab: 'classes' | 'teachers' | 'subjects' | 'rooms' = canManageSubjects
    ? 'classes'
    : canManageTeachers
    ? 'teachers'
    : 'rooms';

  const handleExportDeptCsv = () => {
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      'Department',
      'Semester',
      'Section',
      'Shift',
      'Day',
      'SlotIndex',
      'Subject Code',
      'Subject Title',
      'Teacher',
      'Room',
      'Substitute',
    ];
    const rows = [header.map(esc).join(',')];
    for (const e of scopedTimetable) {
      const dept = deptMap.get(e.departmentId);
      const sub = subjectMap.get(e.subjectId);
      const t = teacherMap.get(e.teacherId);
      const r = roomMap.get(e.roomId);
      rows.push(
        [
          dept?.name || e.departmentId,
          `Sem ${e.semester}`,
          e.section || 'A',
          e.shift,
          e.day,
          e.slotIndex + 1,
          sub?.code || '',
          sub?.name || '',
          t?.name || '',
          r ? `${r.code} (${r.name})` : '',
          e.isSubstitute ? 'Yes' : 'No',
        ]
          .map(esc)
          .join(',')
      );
    }
    const blob = new Blob([`\uFEFF${rows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const codeTag =
      scopedDepartments.length === 1 ? scopedDepartments[0].code : 'Assigned_Departments';
    a.href = url;
    a.download = `${getSafeExportPrefix(state)}_${codeTag}_Timetable_Report.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const generateTargetDeptId =
    isAdmin && scopedDepartments.length === 1 ? scopedDepartments[0].id : undefined;

  const constraintChecks = [
    {
      num: '01',
      name: 'Teacher Time Clash',
      count: verification.teacherClashes,
      okLabel: '0 Clashes · Alternative slots ready',
      failLabel: `${verification.teacherClashes} Clash(es) detected`,
      detail: 'Auto clash detection & alternative slot suggestions',
    },
    {
      num: '02',
      name: 'Student Class Clash',
      count: studentClashes,
      okLabel: '0 Subject Overlaps',
      failLabel: `${studentClashes} Overlap(s) detected`,
      detail: 'Semester & section-wise conflict prevention',
    },
    {
      num: '03',
      name: 'Classroom Double Booking',
      count: verification.roomClashes,
      okLabel: '0 Double Bookings',
      failLabel: `${verification.roomClashes} Room conflict(s)`,
      detail: 'Automatic room locking per time slot',
    },
    {
      num: '04',
      name: 'Room Capacity Mismatch',
      count: capacityMismatches,
      okLabel: 'All Cohorts Fit Seats',
      failLabel: `${capacityMismatches} Capacity overflow(s)`,
      detail: 'Best-fit seat allocation by student count',
    },
    {
      num: '05',
      name: 'Teacher Workload Balance',
      count: workloadImbalanceCount + (verification.dailyLimitViolations || 0),
      okLabel: `Avg ${verification.avgTeacherWeeklyLoad ?? 9} hrs/wk (${verification.minTeacherWeeklyLoad ?? 0}–${verification.maxTeacherWeeklyLoad ?? 12})`,
      failLabel: `${workloadImbalanceCount + (verification.dailyLimitViolations || 0)} Limit violation(s)`,
      detail: 'Daily & weekly caps with balanced distribution',
    },
    {
      num: '06',
      name: 'Student Long Free Gaps',
      count: verification.freeGaps,
      okLabel: '0 Free Gaps · Continuous',
      failLabel: `${verification.freeGaps} Gap hour(s) found`,
      detail: 'Compact back-to-back daily class blocks',
    },
    {
      num: '07',
      name: 'Teacher Availability',
      count: availabilityViolations,
      okLabel: '100% Shift & Day Matched',
      failLabel: `${availabilityViolations} Unavailable slot(s)`,
      detail: 'Honors unavailable days, time slots & shifts',
    },
    {
      num: '08',
      name: 'Lab & Equipment Ready',
      count: labIssues,
      okLabel: `${operationalLabRooms}/${labRoomsCount} Labs Operational`,
      failLabel: `${labIssues} Lab/Equip issue(s)`,
      detail: 'Equipment specs, lab availability & practicals',
    },
  ];

  const primaryDeptLabel =
    scopedDepartments.length === 1
      ? `${scopedDepartments[0].name} (${scopedDepartments[0].code})`
      : `${scopedDepartments.length} Assigned Departments`;

  return (
    <div className="space-y-7">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold tracking-tight text-[#0F294A]">
            {isAdmin ? `Department Dashboard · ${primaryDeptLabel}` : 'Quick Overview'}
          </h2>
          {isAdmin && session.fullName && (
            <p className="mt-0.5 text-xs font-semibold text-slate-500">
              Signed in as <strong className="text-[#0F294A]">{session.fullName}</strong>
              {session.userEmail ? ` (${session.userEmail})` : ''} · Scoped Department Admin
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && authorizedDepartments.length > 1 && (
            <select
              value={selectedDeptScope}
              onChange={(e) => setSelectedDeptScope(e.target.value)}
              aria-label="Filter authorized departments"
              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#0F294A] focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="authorized">All Assigned ({authorizedDepartments.length})</option>
              {authorizedDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          )}

          {isAdmin && onOpenImportDataset && (
            <button
              type="button"
              onClick={onOpenImportDataset}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#0F294A] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import Data (JSON/CSV)
            </button>
          )}

          {isAdmin && canViewReports && (
            <button
              type="button"
              onClick={handleExportDeptCsv}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#0F294A] shadow-xs hover:border-[#1D4ED8] hover:bg-slate-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Export Dept Report
            </button>
          )}

          {isAdmin && onOpenChangePassword && (
            <button
              type="button"
              onClick={onOpenChangePassword}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#0F294A] shadow-xs hover:border-[#D97706] hover:bg-amber-50/50 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
              Change Password
            </button>
          )}

          {totalClashes === 0 && verification.unscheduledSessions === 0 && !needsRegeneration ? (
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 shadow-xs">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>0 Clashes · All 8 Rules Verified</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 shadow-xs">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
              <span>
                {needsRegeneration
                  ? 'Data updated — Re-generate timetable'
                  : `${totalClashes} Conflict(s) Detected`}
              </span>
            </div>
          )}
        </div>
      </div>

      {(() => {
        const scopedUnscheduled = (verification.unscheduledSubjects ?? []).filter(
          (u) => !isAdmin || activeScopeIds.includes(u.departmentId)
        );
        if (scopedUnscheduled.length === 0) return null;
        return (
          <div
            role="alert"
            className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 shadow-xs"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="font-extrabold text-amber-900">
                  {scopedUnscheduled.length} Subject(s) Could Not Be Fully Scheduled
                </p>
                <ul className="space-y-1 list-disc pl-4 font-medium text-amber-900">
                  {scopedUnscheduled.map((u) => (
                    <li key={`${u.departmentId}|${u.subjectId}`}>
                      <strong>
                        {u.code} — {u.name}
                      </strong>{' '}
                      (Sem {u.semester} · Sec {u.section} · {u.shift}, {u.scheduledSessions}/{u.expectedSessions} hrs):{' '}
                      {u.reason}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 4 Summary KPI Cards */}
      <section aria-label="Department summary metrics" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-4">
        <button
          type="button"
          onClick={() =>
            isAdmin && canManageSubjects
              ? onNavigateManage('subjects')
              : onNavigateTab('timetable')
          }
          className="group flex flex-col justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0F294A] text-white shadow-xs">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#1D4ED8]" aria-hidden="true" />
          </div>
          <div className="mt-3.5">
            <p className="font-display text-2xl font-extrabold text-[#0F294A] tabular-nums sm:text-3xl">
              {isAdmin ? scopedSubjects.length : departments.length}
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-700">
              {isAdmin ? 'Department Subjects' : 'Departments'}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 tabular-nums">
              {isAdmin
                ? `${scopedSubjects.filter((s) => s.isLab).length} Labs · ${scopedSubjects.filter((s) => !s.isLab).length} Theory`
                : `${departments.filter((d) => d.faculty === 'Science').length} Science · ${departments.filter((d) => d.faculty === 'Arts').length} Arts`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('timetable')}
          className="group flex flex-col justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1D4ED8] text-white shadow-xs">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#1D4ED8]" aria-hidden="true" />
          </div>
          <div className="mt-3.5">
            <p className="font-display text-2xl font-extrabold text-[#0F294A] tabular-nums sm:text-3xl">
              {isAdmin ? scopedTimetable.length : semestersCount}
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-700">
              {isAdmin ? 'Scheduled Classes' : 'Semesters × 2 Shifts'}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 tabular-nums">
              Morning &amp; Evening ({scopedDepartments.length * semestersCount * 2} cohorts)
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            isAdmin && canManageTeachers
              ? onNavigateManage('teachers')
              : onNavigateTab('timetable')
          }
          className="group flex flex-col justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0284C7] text-white shadow-xs">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold text-[#1D4ED8]">
              {isAdmin ? 'Dept Faculty' : '100+ Cap'}
            </span>
          </div>
          <div className="mt-3.5">
            <p className="font-display text-2xl font-extrabold text-[#0F294A] tabular-nums sm:text-3xl">
              {scopedTeachers.length}
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-700">Teachers</p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 tabular-nums">
              {morningTeachers} Morning · {eveningTeachers} Evening · {bothShiftTeachers} Both
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('timetable')}
          className="group flex flex-col justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-xs ${
                totalClashes === 0 ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            >
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#1D4ED8]" aria-hidden="true" />
          </div>
          <div className="mt-3.5">
            <p
              className={`font-display text-2xl font-extrabold tabular-nums sm:text-3xl ${
                totalClashes === 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {totalClashes}
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-700">Clashes &amp; Issues</p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 tabular-nums">
              {morningSessionsCount} Morning · {eveningSessionsCount} Evening · {labSessionsCount} Labs
            </p>
          </div>
        </button>
      </section>

      {/* University ERP Quick Operations Strip */}
      {isAdmin && (() => {
        const admissionsList = (state.admissions ?? []).filter((a) =>
          activeScopeIds.includes(a.departmentId)
        );
        const pendingAdmissions = admissionsList.filter((a) => a.status === 'Pending').length;
        const selectedAdmissions = admissionsList.filter((a) => a.status === 'Selected').length;
        const scopedStudents = (state.students ?? []).filter((st) =>
          activeScopeIds.includes(st.departmentId)
        );
        const paidCount = scopedStudents.filter((st) => st.feeStatus === 'Paid').length;
        const unpaidCount = scopedStudents.length - paidCount;
        const shiftCfg = state.shiftConfig ?? DEFAULT_SHIFT_CONFIG;
        return (
          <section aria-label="University ERP modules" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => onNavigateTab('admissions')}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-xs hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Admissions &amp; Merit</p>
              <p className="mt-1 font-display text-lg font-extrabold text-[#0F294A] tabular-nums">
                {pendingAdmissions} Pending · {selectedAdmissions} Selected
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#1D4ED8]">Auto-verify docs &amp; fill seats →</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('fees')}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-xs hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Fees &amp; Exam Access</p>
              <p className="mt-1 font-display text-lg font-extrabold text-[#0F294A] tabular-nums">
                {paidCount} Paid · <span className="text-amber-700">{unpaidCount} Unpaid</span>
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#1D4ED8]">Fee alerts &amp; Paid-only exams →</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('attendance')}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-xs hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Attendance &amp; Shifts</p>
              <p className="mt-1 font-display text-lg font-extrabold text-[#0F294A] tabular-nums">
                {shiftCfg.lectureDurationMinutes}m Lectures · {(state.attendanceRecords ?? []).length} Logs
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#1D4ED8]">
                {shiftCfg.morningStart}–{shiftCfg.morningEnd} / {shiftCfg.eveningStart}–{shiftCfg.eveningEnd}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('notices')}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-xs hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Notice Board</p>
              <p className="mt-1 font-display text-lg font-extrabold text-[#0F294A] tabular-nums">
                {(state.notices ?? []).length} Active Notice(s)
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#1D4ED8]">Publish university announcements →</p>
            </button>
          </section>
        );
      })()}

      {/* Live Empty / Idle Rooms Energy Saver Strip */}
      {isAdmin && (() => {
        const activeSlot =
          effectiveSlots.find((s) => s.index === energySlotIndex) || effectiveSlots[0];
        const snap = computeIdleRoomsSnapshot({
          rooms: scopedRooms,
          timetable,
          day: energyDay,
          slotIndex: activeSlot?.index ?? 0,
          shift: activeSlot?.shift ?? 'Morning',
        });
        return (
          <section className="rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                    Empty Rooms &amp; Energy Control ({snap.idleRooms.length}/{snap.totalOperationalRooms} Idle)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Shut off AC &amp; lights in unused rooms (~{snap.estimatedAcUnitsSaved} HVAC zones · {snap.energyUtilizationPercent}% utilized).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Idle rooms day"
                  value={energyDay}
                  onChange={(e) => setEnergyDay(e.target.value as DayOfWeek)}
                  className="min-h-[34px] rounded-lg border border-slate-300 bg-[#F8FAFC] px-2 text-xs font-bold text-[#0F294A]"
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <select
                  aria-label="Idle rooms slot"
                  value={activeSlot?.index ?? 0}
                  onChange={(e) => setEnergySlotIndex(Number(e.target.value))}
                  className="min-h-[34px] rounded-lg border border-slate-300 bg-[#F8FAFC] px-2 text-xs font-bold text-[#0F294A] tabular-nums"
                >
                  {effectiveSlots.map((sl) => (
                    <option key={sl.index} value={sl.index}>
                      {sl.shift} · {sl.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {snap.idleRooms.slice(0, 10).map((r) => (
                <span
                  key={r.id}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900"
                >
                  {r.code} ({r.building}) · AC Off
                </span>
              ))}
              {snap.idleRooms.length > 10 && (
                <span className="self-center text-[11px] font-bold text-slate-500">
                  +{snap.idleRooms.length - 10} more idle
                </span>
              )}
            </div>
          </section>
        );
      })()}

      {/* Primary Action Card: Smart Auto-Scheduling Engine */}
      <section className="rounded-2xl border border-[#CBD5E1] border-t-4 border-t-[#0F294A] bg-white p-6 shadow-md shadow-slate-900/5 sm:p-7">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="font-display text-xl font-extrabold text-[#0F294A]">
              {isAdmin ? `Department Scheduling Engine (${primaryDeptLabel})` : 'Live University Timetable'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              {isAdmin
                ? `Schedules ${scopedSubjects.length} Morning & Evening subjects for ${primaryDeptLabel} across ${lectureHallsCount} lecture halls and ${labRoomsCount} labs while automatically locking other departments' existing classes to guarantee zero room or faculty clashes.`
                : `Browse the verified clash-free Morning (${getShiftTimeWindowLabel('Morning', effectiveSlots, state.shiftConfig)}) and Evening (${getShiftTimeWindowLabel('Evening', effectiveSlots, state.shiftConfig)}) weekly schedules across all ${departments.length} departments, ${semestersCount} semesters, and Practical Labs.`}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 tabular-nums">
              <span>
                Sessions:{' '}
                <strong className="font-bold text-[#0F294A]">
                  {isAdmin ? scopedTimetable.length : verification.totalScheduledSessions}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Unscheduled:{' '}
                <strong className="font-bold text-[#0F294A]">{verification.unscheduledSessions}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Lab Classes:{' '}
                <strong className="font-bold text-[#1D4ED8]">{labSessionsCount}/wk</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Last Run: <strong className="font-bold text-[#0F294A]">{formattedTime}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center shrink-0">
            {isAdmin ? (
              canGenerate ? (
                <button
                  type="button"
                  onClick={() => onGenerateTimetable(generateTargetDeptId)}
                  disabled={isGenerating}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#0F294A] px-6 py-3 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${isGenerating ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {isGenerating
                    ? 'Generating Schedule...'
                    : generateTargetDeptId
                    ? `Generate ${scopedDepartments[0].code} Timetable`
                    : 'Generate Assigned Timetables'}
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-xs font-bold text-slate-600">
                  <Lock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                  <span>Timetable generation restricted</span>
                </div>
              )
            ) : (
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-xs font-bold text-slate-600">
                <Lock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                <span>Admin-only editing</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigateTab('timetable')}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-[#F8FAFC] px-5 py-3 text-sm font-bold text-[#0F294A] transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarCheck2 className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              View {isAdmin ? 'Department' : 'Full'} Timetable
            </button>
          </div>
        </div>

        {/* 8-Point Conflict & Resource Verification Matrix */}
        <div className="mt-6 grid grid-cols-1 gap-3.5 border-t border-slate-200 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          {constraintChecks.map((item) => {
            const ok = item.count === 0;
            return (
              <div
                key={item.num}
                className={`rounded-xl border p-3.5 ${
                  ok ? 'border-slate-200 bg-[#F8FAFC]' : 'border-rose-200 bg-rose-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0F294A]">
                    {item.num}. {item.name}
                  </span>
                  <span
                    className={`font-mono text-xs font-extrabold tabular-nums ${
                      ok ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {ok ? 'OK' : item.count}
                  </span>
                </div>
                <p
                  className={`mt-1 text-xs font-bold tabular-nums ${
                    ok ? 'text-[#1D4ED8]' : 'text-rose-700'
                  }`}
                >
                  {ok ? item.okLabel : item.failLabel}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                  {item.detail}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Actionable Conflict Diagnostics */}
      {conflicts.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-white shadow-md shadow-slate-900/5 overflow-hidden">
          <div className="flex flex-col gap-2 border-b border-amber-200 bg-amber-50 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-extrabold text-[#0F294A]">
                Conflict Resolution &amp; Alternative Time Suggestions ({conflicts.length})
              </h2>
              <p className="text-xs font-medium text-amber-800">
                Apply a suggested clash-free slot below or re-run the Auto-Scheduler.
              </p>
            </div>
            {isAdmin && canGenerate && (
              <button
                type="button"
                onClick={() => onGenerateTimetable(generateTargetDeptId)}
                disabled={isGenerating}
                className="inline-flex items-center gap-1.5 self-start rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-amber-700 sm:self-auto cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Auto-Resolve Dept
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-200 bg-white">
            {conflicts.slice(0, 8).map((conf) => {
              const confDept = conf.entryId ? entryDeptMap.get(conf.entryId) : undefined;
              const canApplyMove = Boolean(
                isAdmin &&
                  canReschedule &&
                  onMoveEntry &&
                  conf.entryId &&
                  (!confDept || allowedDeptIds.includes(confDept))
              );
              return (
                <div key={conf.id} className="px-6 py-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-[#0F294A]">{conf.title}</p>
                      <p className="text-xs text-slate-600">{conf.description}</p>
                    </div>
                  </div>

                  {canApplyMove && conf.suggestions && conf.suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-[11px] font-bold text-[#1D4ED8]">
                        Alternative Clash-Free Slots:
                      </span>
                      {conf.suggestions.map((sug) => (
                        <button
                          key={`${sug.day}-${sug.slotIndex}-${sug.roomId}`}
                          type="button"
                          onClick={() =>
                            onMoveEntry!(conf.entryId!, sug.day, sug.slotIndex, sug.roomId)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1 text-xs font-bold text-[#0F294A] hover:border-[#0F294A] hover:bg-[#0F294A] hover:text-white transition-colors cursor-pointer"
                        >
                          <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                          {sug.day.slice(0, 3)} {sug.slotLabel} · {sug.roomCode} (Cap {sug.roomCapacity})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Admin Quick Access Modules */}
      {isAdmin && (
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onNavigateTab('timetable')}
            className="group flex items-center justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F294A] text-white">
                <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#0F294A]">Department Timetable</p>
                <p className="text-xs font-medium text-slate-500">
                  {canReschedule ? 'Alternative slots, Labs & PDF' : 'View schedules & print PDF'}
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 group-hover:translate-x-0.5 group-hover:text-[#1D4ED8] transition-transform" aria-hidden="true" />
          </button>

          {canManageSubstitutes && (
            <button
              type="button"
              onClick={() => onNavigateTab('substitute')}
              className="group flex items-center justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8] text-white">
                  <UserCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#0F294A]">Absent &amp; Substitutes</p>
                  <p className="text-xs font-medium text-slate-500 tabular-nums">
                    {absentTodayCount} absent today · Availability checked
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 group-hover:translate-x-0.5 group-hover:text-[#1D4ED8] transition-transform" aria-hidden="true" />
            </button>
          )}

          {(canManageTeachers || canManageSubjects || canManageRooms) && (
            <button
              type="button"
              onClick={() => onNavigateManage(defaultManageSubTab)}
              className="group flex items-center justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B45309] text-white">
                  <Database className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#0F294A]">Manage Classes, Sections &amp; Faculty</p>
                  <p className="text-xs font-medium text-slate-500 tabular-nums">
                    {scopedClasses.length} classes · {scopedSections.length} sections · {scopedTeachers.length} teachers
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 group-hover:translate-x-0.5 group-hover:text-[#1D4ED8] transition-transform" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateTab('notifications')}
            className="group flex items-center justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0284C7] text-white">
                <Mail className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#0F294A]">Email Alerts</p>
                <p className="text-xs font-medium text-slate-500">
                  Notify teachers &amp; admins
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 group-hover:translate-x-0.5 group-hover:text-[#1D4ED8] transition-transform" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('feedback')}
            className="group flex items-center justify-between rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-[#1D4ED8] hover:bg-[#F8FAFC] hover:shadow-md cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${
                  lowRatedCount > 0 ? 'bg-rose-600' : 'bg-emerald-700'
                }`}
              >
                <MessageSquare className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#0F294A]">Student Feedback &amp; Reassign</p>
                <p
                  className={`text-xs font-medium ${
                    lowRatedCount > 0 ? 'font-bold text-rose-600' : 'text-slate-500'
                  }`}
                >
                  {lowRatedCount > 0
                    ? `${lowRatedCount} teacher(s) below 3.5 ★`
                    : 'Review ratings & change teacher'}
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 group-hover:translate-x-0.5 group-hover:text-[#1D4ED8] transition-transform" aria-hidden="true" />
          </button>
        </section>
      )}

      {/* Department Breakdown Card (Strict Isolation for Dept Admin, University-Wide for Student) */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F294A] px-6 py-4">
          <h2 className="font-display text-base font-extrabold text-white">
            {isAdmin
              ? 'Authorized Department Overview (Morning & Evening)'
              : 'Department Breakdown (Morning & Evening)'}
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('timetable')}
            className="text-xs font-bold text-amber-300 hover:text-white hover:underline cursor-pointer"
          >
            View Schedules
          </button>
        </div>

        <div className="divide-y divide-slate-200 bg-white">
          {scopedDepartments.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs font-medium text-slate-500">
              No departments configured yet. Add departments or import a university dataset to get started.
            </div>
          ) : scopedDepartments.map((dept) => {
            const deptTeachers = teachers.filter((t) => t.departmentId === dept.id);
            const deptMorningT = deptTeachers.filter((t) => t.shift === 'Morning').length;
            const deptEveningT = deptTeachers.filter((t) => t.shift === 'Evening').length;
            const deptBothT = deptTeachers.filter((t) => t.shift === 'Both').length;

            const deptEntries = timetable.filter((e) => e.departmentId === dept.id);
            const deptMorningSessions = deptEntries.filter((e) => e.shift === 'Morning').length;
            const deptEveningSessions = deptEntries.filter((e) => e.shift === 'Evening').length;
            const deptLabSessions = deptEntries.filter((e) => labSubjectIds.has(e.subjectId)).length;

            const badgeStyle = DEPT_BADGE_STYLES[dept.id] || 'bg-[#0F294A] text-white';

            return (
              <div
                key={dept.id}
                className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-extrabold ${badgeStyle}`}
                  >
                    {dept.code}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#0F294A]">
                      {dept.name}
                      {isAdmin && (
                        <span className="ml-2 text-xs font-extrabold text-[#1D4ED8]">
                          (Assigned Admin Scope)
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-slate-600 tabular-nums">
                      {dept.faculty} · Semesters 1–{semestersCount} · {deptTeachers.length} Teachers ({deptMorningT} Morning, {deptEveningT} Evening, {deptBothT} Both)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:justify-end">
                  <span className="font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                    {deptMorningSessions} Morning · {deptEveningSessions} Evening · {deptLabSessions} Labs
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Department Activity Trail (Admin Only) */}
      {isAdmin && (
        <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 bg-[#F8FAFC] px-6 py-3.5">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-sm font-extrabold text-[#0F294A]">
                Recent Department Activity
              </h2>
            </div>
            <span className="text-[11px] font-bold text-slate-500">
              {departmentLogs.length} recorded event(s)
            </span>
          </div>

          <div className="divide-y divide-slate-200">
            {departmentLogs.length === 0 ? (
              <p className="px-6 py-6 text-center text-xs font-medium text-slate-500">
                No department actions logged yet. Changes made here are recorded in the university audit trail.
              </p>
            ) : (
              departmentLogs.slice(0, 8).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col gap-1 px-6 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-xs font-bold text-[#0F294A]">{log.details}</p>
                    <p className="text-[11px] font-medium text-slate-500">
                      {log.actorName} ({log.action})
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">
                    {new Date(log.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
};
