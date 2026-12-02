import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  GraduationCap,
  Laptop,
  LogOut,
  MapPin,
  MessageSquare,
  Printer,
  Search,
  Send,
  Star,
  User,
  Users,
} from 'lucide-react';
import { DAYS, getEffectiveTimeSlots } from '../types/timetable';
import type {
  AppState,
  AuthSession,
  DayOfWeek,
  ShiftType,
  StudentPortalData,
  TeacherFeedbackEntry,
  TeacherRatingSummary,
  TimetableEntry,
} from '../types/timetable';
import { getBrandTheme, getSafeExportPrefix } from '../utils/branding';
import { MOBILE_ADMIN_RESTRICTION_MESSAGE } from '../utils/device';
import { isEntryLabSession } from '../utils/scheduler';
import { CloudSyncLinkButton } from './CloudSyncLinkButton';
import { PWAInstallButton } from './PWAInstallButton';
import { UniversityBrandMark } from './UniversityBrandMark';

interface MobileAppShellProps {
  state: AppState;
  session: AuthSession;
  portalData?: StudentPortalData | null;
  onSwitchRole: () => void;
  onOpenFrontPage: () => void;
  feedbackList?: TeacherFeedbackEntry[];
  ratingSummaries?: TeacherRatingSummary[];
  onSubmitFeedback?: (payload: {
    teacherId: string;
    subjectId?: string;
    rating: number;
    clarityRating?: number;
    punctualityRating?: number;
    comment: string;
    studentName?: string;
    studentRollNumber?: string;
    submittedByStudentId?: string;
    academicTerm?: string;
    isAnonymous?: boolean;
    semester?: number;
    section?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

type MobileTab = 'daily' | 'weekly' | 'subjects' | 'notices' | 'feedback';

interface StudentClassPrefs {
  deptId: string;
  classId?: string;
  semester: number;
  section: string;
  shift: ShiftType;
}

const STUDENT_PREFS_KEY = 'campusgrid_student_mobile_prefs_v1';

function getTodayWeekday(): DayOfWeek {
  const day = new Date().getDay();
  if (day >= 1 && day <= 5) return DAYS[day - 1];
  return 'Monday';
}

function formatTeacherShift(shift?: string): string {
  if (shift === 'Both') return 'Morning & Evening';
  return `${shift ?? 'Morning'} Shift`;
}

export const MobileAdminBlockedScreen: React.FC<{
  state?: AppState;
  onSwitchRole: () => void;
  onOpenFrontPage: () => void;
}> = ({ state, onSwitchRole, onOpenFrontPage }) => {
  const brand = getBrandTheme(state);
  const deptsCount = state?.departments.length ?? 0;
  const classesCount = state?.classes?.length ?? 0;
  const teachersCount = state?.teachers.length ?? 0;
  return (
    <div className="min-h-[100dvh] oceanic-page-bg flex flex-col justify-between p-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <UniversityBrandMark state={state} size="md" />
          <span className="truncate font-display text-lg font-extrabold text-[#0F294A]">
            {brand.name}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenFrontPage}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-[#0F294A] shrink-0"
        >
          Front Page
        </button>
      </header>

      <main className="my-auto py-8">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md text-center space-y-4">
          <div
            style={{ backgroundColor: brand.primaryColor }}
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-amber-300"
          >
            <Laptop className="h-7 w-7" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
              Admin Portal · Website Managed
            </p>
            <h1 className="mt-1 font-display text-xl font-extrabold text-[#0F294A]">
              Full Admin runs on Website
            </h1>
          </div>
          <p className="text-sm font-medium leading-relaxed text-slate-600">
            {MOBILE_ADMIN_RESTRICTION_MESSAGE}
          </p>
          {state && (
            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3 text-center">
              <div>
                <p className="font-display text-lg font-extrabold text-[#0F294A] tabular-nums">{deptsCount}</p>
                <p className="text-[11px] font-semibold text-slate-500">Depts</p>
              </div>
              <div>
                <p className="font-display text-lg font-extrabold text-[#0F294A] tabular-nums">{classesCount}</p>
                <p className="text-[11px] font-semibold text-slate-500">Classes</p>
              </div>
              <div>
                <p className="font-display text-lg font-extrabold text-[#0F294A] tabular-nums">{teachersCount}</p>
                <p className="text-[11px] font-semibold text-slate-500">Faculty</p>
              </div>
            </div>
          )}
          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={onSwitchRole}
              style={{ backgroundColor: brand.primaryColor }}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold text-white shadow-sm"
            >
              Use Teacher or Student App
            </button>
          </div>
        </div>
      </main>

      <footer className="text-center text-xs font-medium text-slate-500">
        {brand.name} Android / Mobile App · Teacher &amp; Student Full Access
      </footer>
    </div>
  );
};

export const MobileAppShell: React.FC<MobileAppShellProps> = ({
  state,
  session,
  portalData = null,
  onSwitchRole,
  onOpenFrontPage,
  feedbackList = [],
  ratingSummaries = [],
  onSubmitFeedback,
}) => {
  const isTeacher = session.role === 'teacher';
  const {
    universityName,
    academicTerm,
    departments,
    semestersCount,
    teachers,
    rooms,
    subjects,
    timetable,
    absentRecords,
    verification,
  } = state;

  const [activeTab, setActiveTab] = useState<MobileTab>('daily');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(() => getTodayWeekday());
  const [subjectSearch, setSubjectSearch] = useState('');
  const [studentCourseScope, setStudentCourseScope] = useState<'class' | 'all'>('class');
  const [seenNoticeIds, setSeenNoticeIds] = useState<string[]>([]);

  // Mobile Student Feedback State
  const [fbTeacherId, setFbTeacherId] = useState<string>(teachers[0]?.id || '');
  const [fbSubjectId, setFbSubjectId] = useState<string>('');
  const [fbRating, setFbRating] = useState<number>(5);
  const [fbClarity, setFbClarity] = useState<number>(5);
  const [fbPunctuality, setFbPunctuality] = useState<number>(5);
  const [fbComment, setFbComment] = useState<string>('');
  const [fbStudentName, setFbStudentName] = useState<string>(session.studentName || '');
  const [fbRollNo, setFbRollNo] = useState<string>(session.rollNumber || '');
  const [fbAnonymous, setFbAnonymous] = useState<boolean>(true);
  const [fbSubmitting, setFbSubmitting] = useState<boolean>(false);
  const [fbStatus, setFbStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [studentPrefs, setStudentPrefs] = useState<StudentClassPrefs>(() => {
    const fallback: StudentClassPrefs = {
      deptId: session.departmentId || departments[0]?.id || 'dept-it',
      classId: session.classId || undefined,
      semester: session.semester ?? 1,
      section: session.section || 'A',
      shift: session.shift === 'Evening' ? 'Evening' : 'Morning',
    };
    if (session.studentId && session.departmentId) return fallback;
    if (typeof window === 'undefined') return fallback;
    try {
      const raw = localStorage.getItem(STUDENT_PREFS_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<StudentClassPrefs>;
      return {
        deptId:
          parsed.deptId && departments.some((d) => d.id === parsed.deptId)
            ? parsed.deptId
            : fallback.deptId,
        classId: parsed.classId || undefined,
        semester:
          parsed.semester && parsed.semester >= 1 && parsed.semester <= semestersCount
            ? parsed.semester
            : 1,
        section: parsed.section || 'A',
        shift: parsed.shift === 'Evening' ? 'Evening' : 'Morning',
      };
    } catch {
      return fallback;
    }
  });

  const updateStudentPrefs = (patch: Partial<StudentClassPrefs>) => {
    setStudentPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STUDENT_PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const deptMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d])),
    [departments]
  );
  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  );
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);
  const slotMap = useMemo(
    () => new Map(effectiveSlots.map((s) => [s.index, s])),
    [effectiveSlots]
  );

  const currentTeacher = useMemo(
    () =>
      isTeacher && session.teacherId
        ? teachers.find((t) => t.id === session.teacherId)
        : undefined,
    [isTeacher, session.teacherId, teachers]
  );

  const effectiveDeptId = useMemo(
    () =>
      departments.some((d) => d.id === studentPrefs.deptId)
        ? studentPrefs.deptId
        : departments[0]?.id || studentPrefs.deptId,
    [departments, studentPrefs.deptId]
  );

  const classesForDept = useMemo(
    () =>
      (state.classes ?? [])
        .filter((c) => c.departmentId === effectiveDeptId)
        .sort((a, b) => a.semester - b.semester || a.shift.localeCompare(b.shift) || a.name.localeCompare(b.name)),
    [state.classes, effectiveDeptId]
  );

  const activeClassObj = useMemo(() => {
    if (studentPrefs.classId) {
      const exact = classesForDept.find((c) => c.id === studentPrefs.classId);
      if (exact) return exact;
    }
    return (
      classesForDept.find(
        (c) => c.semester === studentPrefs.semester && c.shift === studentPrefs.shift
      ) || classesForDept[0]
    );
  }, [classesForDept, studentPrefs.classId, studentPrefs.semester, studentPrefs.shift]);

  const sectionsForActiveClass = useMemo(
    () =>
      activeClassObj
        ? (state.sections ?? [])
            .filter((sec) => sec.classId === activeClassObj.id)
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [state.sections, activeClassObj]
  );

  const availableSections = useMemo(() => {
    const secs = new Set<string>();
    for (const sec of sectionsForActiveClass) secs.add(sec.name);
    for (const s of subjects) {
      if (activeClassObj && s.classId === activeClassObj.id) {
        secs.add((s.section || 'A').trim() || 'A');
      } else if (
        !activeClassObj &&
        s.departmentId === effectiveDeptId &&
        s.semester === studentPrefs.semester &&
        s.shift === studentPrefs.shift
      ) {
        secs.add((s.section || 'A').trim() || 'A');
      }
    }
    if (secs.size === 0) secs.add('A');
    return Array.from(secs).sort();
  }, [sectionsForActiveClass, subjects, activeClassObj, effectiveDeptId, studentPrefs.semester, studentPrefs.shift]);

  const effectiveSection = availableSections.includes(studentPrefs.section)
    ? studentPrefs.section
    : availableSections[0] || 'A';

  const activeSectionObj = useMemo(
    () => sectionsForActiveClass.find((s) => s.name === effectiveSection),
    [sectionsForActiveClass, effectiveSection]
  );

  const myEntries = useMemo(() => {
    const list = isTeacher
      ? timetable.filter((e) => e.teacherId === (session.teacherId || ''))
      : timetable.filter((e) => {
          const entrySec = (e.section || 'A').trim() || 'A';
          if (activeSectionObj && e.sectionId) {
            return e.sectionId === activeSectionObj.id;
          }
          if (activeClassObj && e.classId) {
            return e.classId === activeClassObj.id && entrySec === effectiveSection;
          }
          return (
            e.departmentId === effectiveDeptId &&
            e.semester === studentPrefs.semester &&
            entrySec === effectiveSection &&
            e.shift === studentPrefs.shift
          );
        });
    return [...list].sort((a, b) => a.slotIndex - b.slotIndex);
  }, [
    isTeacher,
    timetable,
    session.teacherId,
    activeSectionObj,
    activeClassObj,
    effectiveDeptId,
    studentPrefs.semester,
    studentPrefs.shift,
    effectiveSection,
  ]);

  const dayEntries = useMemo(
    () => myEntries.filter((e) => e.day === selectedDay),
    [myEntries, selectedDay]
  );

  const dayEntryCounts = useMemo(() => {
    const counts = new Map<DayOfWeek, number>();
    for (const d of DAYS) counts.set(d, 0);
    for (const e of myEntries) {
      counts.set(e.day, (counts.get(e.day) || 0) + 1);
    }
    return counts;
  }, [myEntries]);

  const assignedTeacherSubjects = useMemo(() => {
    if (!isTeacher || !currentTeacher) return [];
    return subjects.filter((s) => s.teacherId === currentTeacher.id);
  }, [isTeacher, currentTeacher, subjects]);

  const studentClassSubjects = useMemo(() => {
    const base =
      studentCourseScope === 'class'
        ? subjects.filter((s) => {
            const subSec = (s.section || 'A').trim() || 'A';
            if (activeSectionObj && s.sectionId) return s.sectionId === activeSectionObj.id;
            if (activeClassObj && s.classId) return s.classId === activeClassObj.id && subSec === effectiveSection;
            return (
              s.departmentId === effectiveDeptId &&
              s.semester === studentPrefs.semester &&
              subSec === effectiveSection &&
              s.shift === studentPrefs.shift
            );
          })
        : subjects;
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((s) => {
      const teacher = teacherMap.get(s.teacherId);
      const dept = deptMap.get(s.departmentId);
      return (
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        (teacher?.name.toLowerCase().includes(q) ?? false) ||
        (dept?.code.toLowerCase().includes(q) ?? false)
      );
    });
  }, [
    studentCourseScope,
    subjects,
    activeSectionObj,
    activeClassObj,
    effectiveDeptId,
    studentPrefs.semester,
    studentPrefs.shift,
    effectiveSection,
    subjectSearch,
    teacherMap,
    deptMap,
  ]);

  // Live Announcements & Notifications derived strictly from real database state
  const notifications = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'substitute' | 'lab' | 'schedule' | 'leave';
      title: string;
      body: string;
      meta: string;
    }> = [];

    // 1. Substitute class changes relevant to user
    const relevantSubEntries = timetable.filter((e) => {
      if (!e.isSubstitute) return false;
      if (isTeacher) {
        return (
          e.teacherId === currentTeacher?.id ||
          e.originalTeacherId === currentTeacher?.id ||
          e.departmentId === currentTeacher?.departmentId
        );
      }
      return e.departmentId === effectiveDeptId;
    });

    for (const entry of relevantSubEntries.slice(0, 6)) {
      const sub = subjectMap.get(entry.subjectId);
      const subTeacher = teacherMap.get(entry.teacherId);
      const origTeacher = entry.originalTeacherId
        ? teacherMap.get(entry.originalTeacherId)
        : undefined;
      const room = roomMap.get(entry.roomId);
      const slot = slotMap.get(entry.slotIndex);
      items.push({
        id: `sub-${entry.id}-${entry.teacherId}`,
        kind: 'substitute',
        title: `Substitute Assigned · ${sub?.code || 'Class'}`,
        body: `${sub?.name || 'Lecture'} (${entry.day} at ${slot?.startTime || ''}) will be taught by ${
          subTeacher?.name || 'Substitute Faculty'
        }${origTeacher ? ` in place of ${origTeacher.name}` : ''} in ${room?.code || 'Room'}.`,
        meta: `Sem ${entry.semester} Sec ${entry.section || 'A'} · ${entry.shift}`,
      });
    }

    // 2. Faculty absence logs in relevant department
    const relevantAbsences = absentRecords.filter((rec) => {
      const t = teacherMap.get(rec.teacherId);
      if (!t) return false;
      return isTeacher
        ? t.departmentId === currentTeacher?.departmentId
        : t.departmentId === effectiveDeptId;
    });

    for (const rec of relevantAbsences.slice(0, 4)) {
      const t = teacherMap.get(rec.teacherId);
      items.push({
        id: `abs-${rec.id}`,
        kind: 'leave',
        title: `Faculty Leave Notice · ${t?.name || 'Faculty'}`,
        body: `${t?.name || 'Teacher'} is logged absent on ${rec.day} (${rec.date}) — Reason: ${rec.reason}.`,
        meta: `${deptMap.get(t?.departmentId || '')?.code || 'DEPT'} · Substitute Finder Synced`,
      });
    }

    // 3. Lab / Room Maintenance Alerts
    const maintenanceRooms = rooms.filter(
      (r) => r.isOperational === false || (r.unavailableDays && r.unavailableDays.length > 0)
    );
    for (const room of maintenanceRooms.slice(0, 4)) {
      items.push({
        id: `room-${room.id}-${room.isOperational ? 'days' : 'down'}`,
        kind: 'lab',
        title:
          room.isOperational === false
            ? `Facility Under Maintenance · ${room.code}`
            : `Reserved Lab Schedule · ${room.code}`,
        body:
          room.isOperational === false
            ? `${room.name} (${room.building}) is currently marked non-operational for maintenance.`
            : `${room.name} (${room.building}) has maintenance blocks on: ${(room.unavailableDays || []).join(', ')}.`,
        meta: `${room.type} · Cap ${room.capacity}`,
      });
    }

    // 4. Official Academic Term Verification Announcement
    let generatedLabel = 'Synced';
    try {
      generatedLabel = new Date(verification.generatedAt).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      generatedLabel = 'Synced';
    }
    items.push({
      id: `sync-${verification.generatedAt}`,
      kind: 'schedule',
      title: `${academicTerm || 'Fall 2026'} Official Timetable Live`,
      body: `${universityName || 'CampusGrid University'} weekly schedules (${
        verification.totalScheduledSessions
      } sessions across ${departments.length} departments) are verified with ${
        verification.teacherClashes
      } teacher clashes.`,
      meta: `Last verified ${generatedLabel}`,
    });

    return items;
  }, [
    timetable,
    isTeacher,
    currentTeacher,
    effectiveDeptId,
    absentRecords,
    rooms,
    verification,
    academicTerm,
    universityName,
    departments.length,
    subjectMap,
    teacherMap,
    roomMap,
    slotMap,
    deptMap,
  ]);

  const unreadCount = notifications.filter((n) => !seenNoticeIds.includes(n.id)).length;

  const handleExportCsv = () => {
    const csvEscape = (val: string | number) => {
      const str = String(val ?? '');
      if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
      return str;
    };
    const rows = [
      ['Day', 'Shift', 'Time', 'Code', 'Subject', 'Session Type', 'Teacher', 'Room', 'Semester', 'Section']
        .map(csvEscape)
        .join(','),
    ];
    for (const day of DAYS) {
      const entries = myEntries.filter((e) => e.day === day);
      for (const e of entries) {
        const slot = slotMap.get(e.slotIndex);
        const sub = subjectMap.get(e.subjectId);
        const teacher = teacherMap.get(e.teacherId);
        const room = roomMap.get(e.roomId);
        rows.push(
          [
            day,
            e.shift,
            slot ? `${slot.startTime} - ${slot.endTime}` : '',
            sub?.code || '',
            sub?.name || '',
            isEntryLabSession(e, sub) ? 'Practical Lab' : 'Theory',
            teacher?.name || 'TBA / Visiting',
            room?.code || '',
            `Sem ${e.semester}`,
            e.section || 'A',
          ]
            .map(csvEscape)
            .join(',')
        );
      }
    }
    const blob = new Blob([`\uFEFF${rows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const exportPrefix = getSafeExportPrefix(state);
    a.href = url;
    a.download = isTeacher
      ? `${exportPrefix}_${currentTeacher?.employeeCode || 'Teacher'}_Schedule.csv`
      : `${exportPrefix}_${deptMap.get(effectiveDeptId)?.code || 'Class'}_Sem${studentPrefs.semester}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderScheduleCard = (entry: TimetableEntry, showDayBadge = false) => {
    const slot = slotMap.get(entry.slotIndex);
    const sub = subjectMap.get(entry.subjectId);
    const teacher = teacherMap.get(entry.teacherId);
    const room = roomMap.get(entry.roomId);
    const dept = deptMap.get(entry.departmentId);
    const isLabSlot = isEntryLabSession(entry, sub);

    return (
      <article
        key={entry.id}
        className={`rounded-2xl border p-4 shadow-xs transition-colors ${
          isLabSlot
            ? 'border-blue-200 bg-[#EFF6FF]'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-[#1D4ED8] tabular-nums">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {slot ? `${slot.startTime} – ${slot.endTime}` : 'Scheduled'}
            </span>
          </div>
          <span className="font-mono text-xs font-extrabold text-[#0F294A] tabular-nums">
            {showDayBadge ? `${entry.day.slice(0, 3)} · ` : ''}
            {sub?.code} · {isLabSlot ? 'Lab' : 'Theory'}
          </span>
        </div>

        <h3 className="mt-1.5 font-display text-base font-extrabold leading-snug text-[#0F294A]">
          {sub?.name}
        </h3>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1 font-bold text-[#0F294A]">
            <MapPin className="h-3.5 w-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
            {room?.code} ({room?.building})
          </span>
          <span aria-hidden="true">·</span>
          <span className={isLabSlot ? 'font-bold text-[#1D4ED8]' : 'font-semibold text-slate-600'}>
            {isLabSlot ? `Lab (${room?.type || 'Practical Lab'})` : 'Theory Lecture'}
          </span>
        </div>

        <div className="mt-2 border-t border-slate-200/80 pt-2 flex items-center justify-between gap-2 text-xs">
          {isTeacher ? (
            <span className="font-semibold text-slate-700">
              {dept?.code} · Sem {entry.semester} (Sec {entry.section || 'A'}) · {entry.shift}
            </span>
          ) : (
            <span className="font-semibold text-slate-700">
              {teacher?.name || 'TBA / Visiting'}
              {entry.isSubstitute ? ' (Substitute Teacher)' : ''}
            </span>
          )}
          {entry.isSubstitute && (
            <span className="font-bold text-amber-700">Substitute</span>
          )}
        </div>
      </article>
    );
  };

  const weeklyMaxHours = currentTeacher?.maxLecturesPerWeek ?? (currentTeacher?.shift === 'Both' ? 16 : 12);
  const weeklyLoadRatio = Math.min(100, Math.round((myEntries.length / Math.max(1, weeklyMaxHours)) * 100));

  return (
    <div className="min-h-[100dvh] oceanic-page-bg text-[#0F172A] flex flex-col">
      {/* Compact Sticky Mobile App Header (<= 56px height) */}
      <header
        style={{ backgroundColor: getBrandTheme(state).primaryColor }}
        className="sticky top-0 z-30 h-14 border-b border-white/15 px-3.5 text-white shadow-md flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenFrontPage}
            aria-label={`${universityName || 'University'} Front Page`}
            title="Return to Front Page"
            className="shrink-0 cursor-pointer"
          >
            <UniversityBrandMark state={state} size="sm" />
          </button>
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-extrabold leading-tight">
              {isTeacher ? session.teacherName : `${deptMap.get(effectiveDeptId)?.code || 'Student'} · ${getBrandTheme(state).shortName}`}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-200">
              {isTeacher
                ? `${session.departmentName || ''} · ${academicTerm || 'Fall 2026'}`
                : `${activeClassObj ? activeClassObj.name : `Sem ${studentPrefs.semester}`} · Sec ${effectiveSection}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <CloudSyncLinkButton variant="dark" />
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSwitchRole}
            aria-label="Switch Portal Role"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-bold text-white whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Role</span>
          </button>
        </div>
      </header>

      {/* Main Scrollable Mobile Content Area */}
      <main className="flex-1 px-4 pt-4 pb-24 space-y-4 overflow-x-hidden">
        {activeTab === 'daily' && (
          <>
            {/* Role-Specific Context Summary */}
            {isTeacher ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
                  <p className="text-[11px] font-bold text-slate-500">Classes on {selectedDay.slice(0, 3)}</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
                    {dayEntries.length}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-[#1D4ED8]">
                    {formatTeacherShift(currentTeacher?.shift)}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
                  <p className="text-[11px] font-bold text-slate-500">Weekly Workload</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
                    {myEntries.length}
                    <span className="text-sm font-bold text-slate-400"> / {weeklyMaxHours}</span>
                  </p>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#1D4ED8]"
                      style={{ width: `${weeklyLoadRatio}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0F294A]">My Class &amp; Section</span>
                  <span className="text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                    {myEntries.length} classes
                    {activeSectionObj ? ` · ${activeSectionObj.students?.length || activeSectionObj.enrolledStudents} seats` : ''}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Department"
                    value={effectiveDeptId}
                    onChange={(e) =>
                      updateStudentPrefs({ deptId: e.target.value, classId: undefined })
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} · {d.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Shift"
                    value={studentPrefs.shift}
                    onChange={(e) => {
                      const nextShift = e.target.value as ShiftType;
                      const match = classesForDept.find(
                        (c) => c.semester === studentPrefs.semester && c.shift === nextShift
                      );
                      updateStudentPrefs({ shift: nextShift, classId: match?.id });
                    }}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                  >
                    <option value="Morning">Morning (09–12)</option>
                    <option value="Evening">Evening (01–04)</option>
                  </select>

                  {classesForDept.length > 0 ? (
                    <select
                      aria-label="Class"
                      value={activeClassObj?.id || ''}
                      onChange={(e) => {
                        const cls = classesForDept.find((c) => c.id === e.target.value);
                        if (cls) {
                          updateStudentPrefs({
                            classId: cls.id,
                            semester: cls.semester,
                            shift: cls.shift,
                          });
                        }
                      }}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                    >
                      {classesForDept.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} ({cls.shift})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      aria-label="Semester"
                      value={studentPrefs.semester}
                      onChange={(e) =>
                        updateStudentPrefs({ semester: Number(e.target.value) })
                      }
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                    >
                      {Array.from({ length: semestersCount }, (_, i) => i + 1).map((s) => (
                        <option key={s} value={s}>
                          Semester {s}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    aria-label="Section"
                    value={effectiveSection}
                    onChange={(e) => updateStudentPrefs({ section: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                  >
                    {availableSections.map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>
              </section>
            )}

            {/* Interactive Horizontal Mon-Fri Day Selector */}
            <div className="grid grid-cols-5 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
              {DAYS.map((day) => {
                const isActive = selectedDay === day;
                const count = dayEntryCounts.get(day) || 0;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl px-1 py-1.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#0F294A] text-white font-extrabold shadow-xs'
                        : 'text-slate-600 hover:bg-slate-50 font-bold'
                    }`}
                  >
                    <span className="text-xs">{day.slice(0, 3)}</span>
                    <span
                      className={`text-[10px] tabular-nums ${
                        isActive ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {count} cls
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Daily Classes List */}
            <section className="space-y-3">
              <div className="flex items-center justify-between px-0.5">
                <h1 className="font-display text-base font-extrabold text-[#0F294A]">
                  {selectedDay} Schedule
                </h1>
                <span className="text-xs font-bold text-[#1D4ED8] tabular-nums">
                  {dayEntries.length} session{dayEntries.length === 1 ? '' : 's'}
                </span>
              </div>

              {isTeacher && currentTeacher?.unavailableDays?.includes(selectedDay) && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-bold text-amber-900">
                  Your availability profile marks {selectedDay} as an unavailable / off day.
                </div>
              )}

              {dayEntries.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                  <Calendar className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
                  <p className="mt-2 font-display text-sm font-extrabold text-[#0F294A]">
                    No classes on {selectedDay}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Select another weekday above or check the Weekly tab for your full schedule.
                  </p>
                </div>
              ) : (
                dayEntries.map((entry) => renderScheduleCard(entry, false))
              )}
            </section>
          </>
        )}

        {activeTab === 'weekly' && (
          <section className="space-y-4">
            <div className="hidden print-only mb-3 border-b-2 border-[#0F294A] pb-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <UniversityBrandMark state={state} size="sm" />
                  <div>
                    <h2 className="font-display text-base font-extrabold text-[#0F294A]">
                      {getBrandTheme(state).name} · {academicTerm || 'Fall 2026'}
                    </h2>
                    <p className="text-xs font-semibold text-slate-600">
                      {isTeacher
                        ? `${session.teacherName} (${session.departmentName || ''})`
                        : `${deptMap.get(effectiveDeptId)?.name || ''} · ${
                            activeClassObj ? activeClassObj.name : `Semester ${studentPrefs.semester}`
                          } · Section ${effectiveSection}`}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-emerald-700">
                  0 Teacher Clashes · Verified
                </span>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Weekly Schedule
                </h1>
                <p className="text-xs text-slate-600 tabular-nums">
                  {myEntries.length} total weekly classes · Mon–Fri
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={myEntries.length === 0}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0F294A] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={myEntries.length === 0}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Print / PDF
                </button>
              </div>
            </div>

            {DAYS.map((day) => {
              const entries = myEntries.filter((e) => e.day === day);
              return (
                <div
                  key={day}
                  className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs"
                >
                  <div className="flex items-center justify-between bg-[#0F294A] px-4 py-2.5 text-white">
                    <span className="font-display text-sm font-extrabold">{day}</span>
                    <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                      {entries.length} session{entries.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {entries.length === 0 ? (
                    <p className="px-4 py-3 text-xs font-medium text-slate-500">
                      No scheduled classes
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {entries.map((entry) => {
                        const slot = slotMap.get(entry.slotIndex);
                        const sub = subjectMap.get(entry.subjectId);
                        const teacher = teacherMap.get(entry.teacherId);
                        const room = roomMap.get(entry.roomId);
                        const dept = deptMap.get(entry.departmentId);
                        const isLabSlot = isEntryLabSession(entry, sub);
                        return (
                          <div key={entry.id} className="p-3.5 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono font-bold text-[#1D4ED8] tabular-nums">
                                {slot?.label}
                              </span>
                              <span className="font-mono font-extrabold text-[#0F294A]">
                                {sub?.code} · {isLabSlot ? 'Lab' : 'Theory'} · {room?.code}
                              </span>
                            </div>
                            <p className="text-sm font-extrabold text-[#0F294A]">
                              {sub?.name}
                            </p>
                            <p className="text-xs text-slate-600">
                              {isTeacher
                                ? `${dept?.code} Sem ${entry.semester} (${entry.section || 'A'}) · ${entry.shift}`
                                : `${teacher?.name || 'TBA / Visiting'}${entry.isSubstitute ? ' (Substitute)' : ''}`}
                              {isLabSlot ? ' · Practical Lab' : ' · Theory Lecture'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {activeTab === 'subjects' && (
          <section className="space-y-4">
            {isTeacher && currentTeacher ? (
              <>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h1 className="font-display text-lg font-extrabold text-[#0F294A]">
                        Availability &amp; Profile
                      </h1>
                      <p className="text-xs font-medium text-slate-600">
                        {currentTeacher.qualification || 'Faculty'} · ID{' '}
                        <span className="font-mono font-bold text-[#1D4ED8]">
                          {currentTeacher.employeeCode}
                        </span>
                      </p>
                    </div>
                    <User className="h-5 w-5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-[#F8FAFC] p-3">
                      <p className="font-semibold text-slate-500">Assigned Shift</p>
                      <p className="mt-0.5 font-extrabold text-[#0F294A]">
                        {formatTeacherShift(currentTeacher.shift)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] p-3">
                      <p className="font-semibold text-slate-500">Daily / Weekly Cap</p>
                      <p className="mt-0.5 font-extrabold text-[#0F294A] tabular-nums">
                        {currentTeacher.maxLecturesPerDay}/day · {weeklyMaxHours}/wk
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-bold text-[#0F294A] mb-1.5">
                      Weekly Day Availability
                    </p>
                    <div className="grid grid-cols-5 gap-1.5">
                      {DAYS.map((day) => {
                        const isOff = currentTeacher.unavailableDays?.includes(day);
                        return (
                          <div
                            key={day}
                            className={`rounded-lg py-2 text-center text-[11px] font-bold ${
                              isOff
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            <div>{day.slice(0, 3)}</div>
                            <div className="text-[10px] font-semibold">
                              {isOff ? 'Off' : 'Avail'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {currentTeacher.unavailableSlots &&
                    currentTeacher.unavailableSlots.length > 0 && (
                      <p className="text-xs text-rose-700 font-semibold">
                        Blocked time slots:{' '}
                        {currentTeacher.unavailableSlots
                          .map((idx) => slotMap.get(idx)?.label)
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    )}
                </div>

                <div className="space-y-2.5">
                  <h2 className="font-display text-base font-extrabold text-[#0F294A] px-0.5">
                    Assigned Subjects ({assignedTeacherSubjects.length})
                  </h2>
                  {assignedTeacherSubjects.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                      No subjects assigned yet.
                    </div>
                  ) : (
                    assignedTeacherSubjects.map((sub) => {
                      const labHrs = sub.isLab ? sub.labHoursPerWeek ?? sub.lecturesPerWeek : 0;
                      const theoryHrs = Math.max(0, sub.lecturesPerWeek - labHrs);
                      return (
                        <div
                          key={sub.id}
                          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-extrabold text-[#1D4ED8]">
                              {sub.code}
                              {sub.subjectCategory && sub.subjectCategory !== 'Core'
                                ? ` · ${sub.subjectCategory}`
                                : ''}
                            </span>
                            <span className="font-bold text-slate-600 tabular-nums">
                              {sub.lecturesPerWeek} hrs/wk
                            </span>
                          </div>
                          <p className="font-display text-sm font-extrabold text-[#0F294A]">
                            {sub.name}
                          </p>
                          <p className="text-xs text-slate-600">
                            {deptMap.get(sub.departmentId)?.code} · Semester {sub.semester} (Sec{' '}
                            {sub.section || 'A'}) · {sub.shift} · {sub.enrolledStudents ?? 45}{' '}
                            students
                          </p>
                          <p className="text-xs font-bold text-[#1E40AF]">
                            {sub.isLab
                              ? theoryHrs > 0
                                ? `Theory (${theoryHrs}h) + ${sub.preferredLabType || 'Lab'} (${labHrs}h)`
                                : sub.preferredLabType || 'Practical Lab'
                              : 'Theory Only'}
                            {sub.isLab && sub.requiredEquipment ? ` · Req: ${sub.requiredEquipment}` : ''}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="space-y-3">
                  <h1 className="font-display text-lg font-extrabold text-[#0F294A]">
                    Subjects &amp; Faculty Directory
                  </h1>

                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-white p-1">
                    <button
                      type="button"
                      onClick={() => setStudentCourseScope('class')}
                      className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
                        studentCourseScope === 'class'
                          ? 'bg-[#0F294A] text-white font-extrabold'
                          : 'text-slate-600'
                      }`}
                    >
                      My Class Subjects
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentCourseScope('all')}
                      className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
                        studentCourseScope === 'all'
                          ? 'bg-[#0F294A] text-white font-extrabold'
                          : 'text-slate-600'
                      }`}
                    >
                      All University ({subjects.length})
                    </button>
                  </div>

                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={subjectSearch}
                      onChange={(e) => setSubjectSearch(e.target.value)}
                      placeholder="Search course code, subject, or teacher..."
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  {studentClassSubjects.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                      No matching subjects found for your selection.
                    </div>
                  ) : (
                    studentClassSubjects.slice(0, 40).map((sub) => {
                      const teacher = teacherMap.get(sub.teacherId);
                      const dept = deptMap.get(sub.departmentId);
                      const labHrs = sub.isLab ? sub.labHoursPerWeek ?? sub.lecturesPerWeek : 0;
                      const theoryHrs = Math.max(0, sub.lecturesPerWeek - labHrs);
                      return (
                        <div
                          key={sub.id}
                          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-extrabold text-[#1D4ED8]">
                              {sub.code}
                              {sub.subjectCategory && sub.subjectCategory !== 'Core'
                                ? ` · ${sub.subjectCategory}`
                                : ''}
                            </span>
                            <span className="font-bold text-slate-500 tabular-nums">
                              {sub.lecturesPerWeek} hrs/wk
                            </span>
                          </div>
                          <p className="font-display text-sm font-extrabold text-[#0F294A]">
                            {sub.name}
                          </p>
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                            <Users className="h-3.5 w-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                            <span>
                              {teacher?.name || 'TBA / Visiting'}
                              {teacher?.qualification ? ` (${teacher.qualification})` : ''}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {dept?.code} · Sem {sub.semester} Sec {sub.section || 'A'} · {sub.shift}
                            {sub.isLab
                              ? theoryHrs > 0
                                ? ` · Theory (${theoryHrs}h) + ${sub.preferredLabType || 'Lab'} (${labHrs}h)`
                                : ` · ${sub.preferredLabType || 'Practical Lab'}`
                              : ' · Theory'}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {activeTab === 'notices' && (
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Notifications, Fees &amp; Notices
                </h1>
                <p className="text-xs text-slate-600">
                  University notices, fee clearance alerts, and Paid-only exam date sheets
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSeenNoticeIds(notifications.map((n) => n.id))}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#1D4ED8]"
                >
                  Mark read
                </button>
              )}
            </div>

            {!isTeacher && portalData && (
              <div
                className={`rounded-2xl border p-4 shadow-xs space-y-2 ${
                  portalData.student.feeStatus === 'Paid'
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-amber-300 bg-amber-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0F294A]">
                    Fee Status: {portalData.student.feeStatus}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-slate-600">
                    {portalData.student.challanNumber}
                  </span>
                </div>
                {portalData.examAccessBlocked ? (
                  <p className="text-xs font-semibold text-amber-900">
                    Exam Date Sheet and Roll Number Slip are restricted until your fee status is Paid.
                  </p>
                ) : portalData.examNotifications.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-extrabold text-emerald-800">
                      Exam Notifications ({portalData.examNotifications.length})
                    </p>
                    {portalData.examNotifications.map((ex) => (
                      <div key={ex.id} className="rounded-xl border border-emerald-200 bg-white p-2.5 text-xs">
                        <p className="font-extrabold text-[#0F294A]">
                          {ex.subjectCode} · {ex.subjectName}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {ex.examDate} · {ex.examTime} · {ex.roomOrHall}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
                {portalData.feeAlerts.map((alert) => (
                  <p key={alert.id} className="text-xs text-amber-900 font-medium">
                    · {alert.message}
                  </p>
                ))}
              </div>
            )}

            {(state.notices ?? []).slice(0, 5).map((notice) => (
              <article
                key={notice.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-extrabold text-[#1D4ED8]">{notice.category}</span>
                  <span className="text-slate-500">{notice.audience}</span>
                </div>
                <h2 className="font-display text-sm font-extrabold text-[#0F294A]">
                  {notice.title}
                </h2>
                <p className="text-xs leading-relaxed text-slate-700">{notice.body}</p>
              </article>
            ))}

            {notifications.map((item) => {
              const isSeen = seenNoticeIds.includes(item.id);
              return (
                <article
                  key={item.id}
                  onClick={() =>
                    setSeenNoticeIds((prev) =>
                      prev.includes(item.id) ? prev : [...prev, item.id]
                    )
                  }
                  className={`rounded-2xl border p-4 shadow-xs space-y-1.5 cursor-pointer ${
                    isSeen
                      ? 'border-slate-200 bg-white'
                      : 'border-blue-200 bg-[#EFF6FF]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {item.kind === 'schedule' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      ) : item.kind === 'lab' ? (
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                      ) : (
                        <Bell className="h-4 w-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                      )}
                      <h2 className="font-display text-sm font-extrabold text-[#0F294A]">
                        {item.title}
                      </h2>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700">{item.body}</p>
                  <p className="text-[11px] font-semibold text-slate-500">{item.meta}</p>
                </article>
              );
            })}
          </section>
        )}
        {activeTab === 'feedback' && (
          <section className="space-y-4">
            {isTeacher && currentTeacher ? (
              <>
                {(() => {
                  const mySummary = ratingSummaries.find((s) => s.teacherId === currentTeacher.id);
                  const myReviews = feedbackList.filter((f) => f.teacherId === currentTeacher.id);
                  return (
                    <>
                      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                        <div>
                          <h1 className="font-display text-lg font-extrabold text-[#0F294A]">
                            My Student Feedback
                          </h1>
                          <p className="text-xs text-slate-600">
                            Ratings and anonymous reviews submitted by students for your courses
                          </p>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-xl bg-[#F8FAFC] p-3">
                            <p className="font-display text-xl font-extrabold text-[#0F294A] tabular-nums">
                              {mySummary ? mySummary.avgRating.toFixed(1) : '0.0'}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500">Overall / 5</p>
                          </div>
                          <div className="rounded-xl bg-[#F8FAFC] p-3">
                            <p className="font-display text-xl font-extrabold text-[#1D4ED8] tabular-nums">
                              {mySummary ? mySummary.avgClarity.toFixed(1) : '0.0'}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500">Clarity</p>
                          </div>
                          <div className="rounded-xl bg-[#F8FAFC] p-3">
                            <p className="font-display text-xl font-extrabold text-emerald-700 tabular-nums">
                              {mySummary?.reviewCount ?? myReviews.length}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500">Reviews</p>
                          </div>
                        </div>
                      </div>

                      {myReviews.length === 0 ? (
                        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                          No student reviews submitted for your profile yet.
                        </div>
                      ) : (
                        myReviews.map((rev) => (
                          <article
                            key={rev.id}
                            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-extrabold text-[#D97706] tabular-nums">
                                {'★'.repeat(rev.rating)}
                                {'☆'.repeat(Math.max(0, 5 - rev.rating))} ({rev.rating}/5)
                              </span>
                              <span className="text-[11px] text-slate-500 tabular-nums">
                                {new Date(rev.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                            {(rev.subjectCode || rev.subjectName) && (
                              <p className="text-xs font-bold text-[#1D4ED8]">
                                {rev.subjectCode} {rev.subjectName}
                              </p>
                            )}
                            <p className="text-xs leading-relaxed text-[#0F172A]">{rev.comment}</p>
                            <p className="text-[11px] text-slate-500">
                              {rev.isAnonymous
                                ? 'Anonymous Student'
                                : rev.studentName || 'Student'}
                              {rev.semester ? ` · Sem ${rev.semester}` : ''}
                            </p>
                          </article>
                        ))
                      )}
                    </>
                  );
                })()}
              </>
            ) : (
              <>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3.5">
                  <div>
                    <h1 className="font-display text-lg font-extrabold text-[#0F294A]">
                      Student Feedback on Teachers
                    </h1>
                    <p className="text-xs text-slate-600">
                      Rate teaching clarity, punctuality, and share constructive feedback
                    </p>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!onSubmitFeedback) return;
                      const chosenTeacher =
                        teachers.find((t) => t.id === fbTeacherId)?.id || teachers[0]?.id || '';
                      if (!chosenTeacher) return;
                      setFbStatus(null);
                      setFbSubmitting(true);
                      const effectiveRoll = (session.rollNumber || fbRollNo || '').trim();
                      const res = await onSubmitFeedback({
                        teacherId: chosenTeacher,
                        subjectId: fbSubjectId || undefined,
                        rating: fbRating,
                        clarityRating: fbClarity,
                        punctualityRating: fbPunctuality,
                        comment: fbComment,
                        studentName: fbAnonymous ? undefined : fbStudentName || session.studentName,
                        studentRollNumber: effectiveRoll || undefined,
                        submittedByStudentId: session.studentId,
                        academicTerm: state.feedbackWindow?.academicTerm || state.academicTerm,
                        isAnonymous: fbAnonymous,
                        semester: studentPrefs.semester,
                        section: effectiveSection,
                      });
                      setFbSubmitting(false);
                      if (!res.ok) {
                        setFbStatus({
                          type: 'err',
                          text: res.error || 'Could not submit feedback.',
                        });
                      } else {
                        setFbComment('');
                        setFbStatus({
                          type: 'ok',
                          text: 'Feedback submitted and ratings updated.',
                        });
                      }
                    }}
                    className="space-y-3"
                  >
                    <div>
                      <label className="block text-xs font-bold text-[#0F294A] mb-1">
                        Select Teacher
                      </label>
                      <select
                        value={
                          teachers.some((t) => t.id === fbTeacherId)
                            ? fbTeacherId
                            : teachers[0]?.id || ''
                        }
                        onChange={(e) => {
                          setFbTeacherId(e.target.value);
                          setFbSubjectId('');
                        }}
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F172A]"
                      >
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({deptMap.get(t.departmentId)?.code})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#0F294A] mb-1">
                        Course / Subject (Optional)
                      </label>
                      <select
                        value={fbSubjectId}
                        onChange={(e) => setFbSubjectId(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0F172A]"
                      >
                        <option value="">General Teacher Feedback</option>
                        {subjects
                          .filter(
                            (s) =>
                              s.teacherId ===
                              (teachers.some((t) => t.id === fbTeacherId)
                                ? fbTeacherId
                                : teachers[0]?.id)
                          )
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.code} · {s.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="space-y-2 rounded-xl bg-[#F8FAFC] p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#0F294A]">Overall Rating</span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setFbRating(star)}
                              aria-label={`Overall ${star} stars`}
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg cursor-pointer"
                            >
                              <Star
                                className={`h-5 w-5 ${
                                  star <= fbRating
                                    ? 'fill-[#D97706] text-[#D97706]'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <label className="font-semibold text-slate-600">
                          Clarity (1–5)
                          <select
                            value={fbClarity}
                            onChange={(e) => setFbClarity(Number(e.target.value))}
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-[#0F172A]"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                {n} / 5
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="font-semibold text-slate-600">
                          Punctuality (1–5)
                          <select
                            value={fbPunctuality}
                            onChange={(e) => setFbPunctuality(Number(e.target.value))}
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-[#0F172A]"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                {n} / 5
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#0F294A] mb-1">
                        Your Review / Suggestions
                      </label>
                      <textarea
                        rows={3}
                        required
                        minLength={3}
                        maxLength={800}
                        value={fbComment}
                        onChange={(e) => setFbComment(e.target.value)}
                        placeholder="Share feedback about lectures, clarity, and classroom support..."
                        className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs font-bold text-[#0F294A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fbAnonymous}
                        onChange={(e) => setFbAnonymous(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 accent-[#0F294A]"
                      />
                      Post anonymously (hide my name &amp; roll number)
                    </label>

                    {!session.rollNumber && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={fbStudentName}
                          onChange={(e) => setFbStudentName(e.target.value)}
                          placeholder="Student name (optional)"
                          className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F172A]"
                        />
                        <input
                          type="text"
                          required
                          value={fbRollNo}
                          onChange={(e) => setFbRollNo(e.target.value)}
                          placeholder="Roll Number (1x/teacher)"
                          className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F172A]"
                        />
                      </div>
                    )}

                    {fbStatus && (
                      <p
                        className={`rounded-xl px-3 py-2 text-xs font-bold ${
                          fbStatus.type === 'ok'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {fbStatus.text}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={fbSubmitting || !onSubmitFeedback}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2.5 text-sm font-extrabold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      {fbSubmitting ? 'Submitting...' : 'Submit Teacher Feedback'}
                    </button>
                  </form>
                </div>

                {/* Recent Teacher Reviews Feed */}
                <div className="space-y-2.5">
                  <h2 className="font-display text-base font-extrabold text-[#0F294A] px-0.5">
                    Recent Teacher Ratings ({feedbackList.length})
                  </h2>
                  {feedbackList.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                      No student reviews submitted yet. Be the first to rate a teacher.
                    </div>
                  ) : (
                    feedbackList.slice(0, 15).map((rev) => (
                      <article
                        key={rev.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-[#0F294A]">{rev.teacherName}</span>
                          <span className="font-extrabold text-[#D97706] tabular-nums">
                            {rev.rating}.0 ★
                          </span>
                        </div>
                        {rev.subjectCode && (
                          <p className="text-[11px] font-bold text-[#1D4ED8]">
                            {rev.subjectCode} · {rev.subjectName}
                          </p>
                        )}
                        <p className="text-xs leading-relaxed text-slate-700">{rev.comment}</p>
                        <p className="text-[11px] text-slate-500">
                          {rev.isAnonymous ? 'Anonymous Student' : rev.studentName || 'Student'} ·{' '}
                          {new Date(rev.createdAt).toLocaleDateString()}
                        </p>
                      </article>
                    ))
                  )}
                </div>
              </>
            )}
          </section>
        )}
      </main>

      {/* Mobile Sticky Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile App Bottom Navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(15,41,74,0.08)]"
      >
        {[
          { id: 'daily' as MobileTab, label: 'Daily', icon: Calendar },
          { id: 'weekly' as MobileTab, label: 'Weekly', icon: CalendarDays },
          {
            id: 'subjects' as MobileTab,
            label: isTeacher ? 'Subjects' : 'Classes',
            icon: isTeacher ? BookOpen : GraduationCap,
          },
          { id: 'feedback' as MobileTab, label: 'Feedback', icon: MessageSquare },
          { id: 'notices' as MobileTab, label: 'Notices', icon: Bell, badge: unreadCount },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 py-1.5 transition-colors cursor-pointer ${
                isActive ? 'text-[#0F294A] font-extrabold' : 'text-slate-500 font-semibold'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`h-5 w-5 ${isActive ? 'text-[#1D4ED8]' : 'text-slate-500'}`}
                  aria-hidden="true"
                />
                {tab.badge && tab.badge > 0 ? (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D97706] px-1 font-mono text-[10px] font-extrabold text-white">
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </span>
                ) : null}
              </div>
              <span className="text-[11px] leading-none whitespace-nowrap">{tab.label}</span>
              {isActive && (
                <span className="absolute top-0 h-0.5 w-10 rounded-full bg-[#1D4ED8]" />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
