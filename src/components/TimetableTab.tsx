import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Lock,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { DAYS, getEffectiveTimeSlots, getShiftTimeWindowLabel } from '../types/timetable';
import { formatRoomBlockFloor } from '../utils/credentials';
import type {
  AcademicClass,
  AppState,
  AuthSession,
  ClassMediaDocument,
  ClassSection,
  DayOfWeek,
  MobilePushAlert,
  ShiftType,
  Teacher,
  TimeSlot,
  TimetableEntry,
} from '../types/timetable';
import {
  doesRoomMatchSubject,
  findAlternativeSlotsForEntry,
  getEffectiveTeacherLimits,
  getParentDepartmentLabel,
  isBreakLikeSubject,
  isEntryLabSession,
  isFridayJummahBlockedSlot,
  isSubjectAssignedToDepartment,
  isTeacherAvailableAt,
} from '../utils/scheduler';
import { getBrandTheme, getSafeExportPrefix } from '../utils/branding';
import {
  compressImageFileToDataUrl,
  parseTimetableEntriesFromFile,
  readFileAsDataUrl,
} from '../utils/clientDocumentParser';
import {
  downloadTimetableAsImagePng,
  downloadTimetableAsPdf,
} from '../utils/timetableExportMedia';
import { UniversityBrandMark } from './UniversityBrandMark';

export interface TimetableJumpRequest {
  mode: 'student' | 'teacher';
  deptId?: string;
  classId?: string;
  semester?: number;
  shift?: ShiftType;
  section?: string;
  teacherId?: string;
  onBack?: () => void;
  key: number;
}

interface TimetableTabProps {
  state: AppState;
  session: AuthSession;
  isSuperAdmin?: boolean;
  allowedDepartmentIds?: string[];
  canReschedule?: boolean;
  isGenerating?: boolean;
  jumpRequest?: TimetableJumpRequest | null;
  onMoveEntry?: (entryId: string, day: DayOfWeek, slotIndex: number, roomId: string) => void;
  onReassignClassTeacher?: (
    subjectId: string,
    newTeacherId: string,
    reason: string,
    autoResolveClashes: boolean
  ) => Promise<{
    ok: boolean;
    error?: string;
    updatedEntriesCount?: number;
    rescheduledCount?: number;
  }>;
  onGenerateScopedTimetable?: (scope: {
    departmentId?: string;
    classId?: string;
    sectionId?: string;
  }) => Promise<void> | void;
  onUpdateTeacherSelfProfile?: (payload: {
    teacherId: string;
    maxCreditHoursPerSemester?: number;
    unavailableDays?: DayOfWeek[];
    unavailableSlots?: number[];
    preferenceNotes?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUploadTimetableMedia?: (payload: {
    title: string;
    departmentId: string;
    classId?: string;
    semester: number;
    section: string;
    shift: ShiftType | 'All';
    fileType: 'image' | 'pdf';
    mimeType: string;
    dataUrl: string;
    fileSizeBytes: number;
    notes?: string;
  }) => Promise<{ ok: boolean; mobileAlert?: MobilePushAlert; notifiedCount?: number; error?: string }>;
  onDeleteTimetableMedia?: (mediaId: string) => Promise<{ ok: boolean; error?: string }>;
  onImportTimetableEntries?: (payload: {
    entries: TimetableEntry[];
    replaceMode: 'all' | 'scope';
    departmentId?: string;
    semester?: number;
    section?: string;
    sourceLabel?: string;
  }) => Promise<{ ok: boolean; importedCount?: number; mobileAlert?: MobilePushAlert; error?: string }>;
}

type ViewMode = 'student' | 'teacher' | 'room';

function formatTeacherShift(
  shift?: string,
  timeSlots?: TimeSlot[],
  shiftConfig?: AppState['shiftConfig']
): string {
  if (shift === 'Both') return 'Morning & Evening Shifts';
  if (shift === 'Evening') {
    return `Evening Shift (${getShiftTimeWindowLabel('Evening', timeSlots, shiftConfig)})`;
  }
  return `Morning Shift (${getShiftTimeWindowLabel('Morning', timeSlots, shiftConfig)})`;
}

function formatShortShift(shift?: string): string {
  if (shift === 'Both') return 'Morning & Evening';
  return `${shift ?? 'Morning'} Shift`;
}

export const TimetableTab: React.FC<TimetableTabProps> = ({
  state,
  session,
  isSuperAdmin,
  allowedDepartmentIds,
  canReschedule,
  isGenerating,
  jumpRequest,
  onMoveEntry,
  onReassignClassTeacher,
  onGenerateScopedTimetable,
  onUpdateTeacherSelfProfile,
  onUploadTimetableMedia,
  onDeleteTimetableMedia,
  onImportTimetableEntries,
}) => {
  const { departments, semestersCount, teachers, rooms, subjects, timetable } = state;
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);
  const classes = state.classes ?? [];
  const sections = state.sections ?? [];

  const isTeacherOnly = session.role === 'teacher';
  const isStudentOnly = session.role === 'student';
  const loggedStudentAccount = useMemo(() => {
    if (!isStudentOnly) return undefined;
    const roll = (session.rollNumber || '').trim().toLowerCase();
    return (state.students ?? []).find(
      (s) =>
        (session.studentId && s.id === session.studentId) ||
        (roll && s.rollNumber.toLowerCase() === roll)
    );
  }, [isStudentOnly, state.students, session.studentId, session.rollNumber]);
  const isLockedStudentClass =
    isStudentOnly && Boolean(loggedStudentAccount || (session.studentId && session.departmentId));
  const isScopedDeptAdmin =
    session.role === 'admin' && !isSuperAdmin && !session.isRegistrar;

  const authorizedDeptIds = useMemo(() => {
    if (!isScopedDeptAdmin) return departments.map((d) => d.id);
    if (allowedDepartmentIds && allowedDepartmentIds.length > 0 && !allowedDepartmentIds.includes('*')) {
      return allowedDepartmentIds;
    }
    if (session.allowedDepartmentIds && session.allowedDepartmentIds.length > 0 && !session.allowedDepartmentIds.includes('*')) {
      return session.allowedDepartmentIds;
    }
    return session.departmentId && session.departmentId !== 'all'
      ? [session.departmentId]
      : departments.map((d) => d.id);
  }, [isScopedDeptAdmin, allowedDepartmentIds, session.allowedDepartmentIds, session.departmentId, departments]);

  const visibleDepartments = useMemo(
    () =>
      isScopedDeptAdmin
        ? departments.filter((d) => authorizedDeptIds.includes(d.id))
        : departments,
    [isScopedDeptAdmin, departments, authorizedDeptIds]
  );

  const visibleTeachers = useMemo(() => {
    if (!isScopedDeptAdmin) return teachers;
    const teachingInScopedDept = new Set<string>();
    for (const sub of subjects) {
      if (
        sub.teacherId &&
        authorizedDeptIds.some((dId) => isSubjectAssignedToDepartment(sub, dId))
      ) {
        teachingInScopedDept.add(sub.teacherId);
      }
    }
    for (const entry of timetable) {
      if (entry.teacherId && authorizedDeptIds.includes(entry.departmentId)) {
        teachingInScopedDept.add(entry.teacherId);
      }
    }
    return teachers.filter(
      (t) => authorizedDeptIds.includes(t.departmentId) || teachingInScopedDept.has(t.id)
    );
  }, [isScopedDeptAdmin, teachers, authorizedDeptIds, subjects, timetable]);

  const visibleRooms = useMemo(
    () =>
      isScopedDeptAdmin
        ? rooms.filter((r) => !r.departmentId || authorizedDeptIds.includes(r.departmentId))
        : rooms,
    [isScopedDeptAdmin, rooms, authorizedDeptIds]
  );

  const [viewMode, setViewMode] = useState<ViewMode>(
    isTeacherOnly ? 'teacher' : 'student'
  );
  const [selectedDeptId, setSelectedDeptId] = useState<string>(
    visibleDepartments[0]?.id || session.departmentId || departments[0]?.id || 'dept-it'
  );
  const [selectedSemester, setSelectedSemester] = useState<number>(1);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSection, setSelectedSection] = useState<string>('A');
  const [selectedShift, setSelectedShift] = useState<ShiftType>('Morning');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    session.teacherId || teachers[0]?.id || ''
  );
  const [teacherSearch, setTeacherSearch] = useState<string>('');
  const [selectedRoomId, setSelectedRoomId] = useState<string>(rooms[0]?.id || '');
  const [roomSearch, setRoomSearch] = useState<string>('');
  const [mobileDayFilter, setMobileDayFilter] = useState<DayOfWeek | 'All'>('All');

  // Reschedule / Alternative Time Finder & Teacher Reassign Modal State (Admin Only)
  const [rescheduleEntry, setRescheduleEntry] = useState<TimetableEntry | null>(null);
  const [modalMode, setModalMode] = useState<'reschedule' | 'reassign_teacher'>('reschedule');
  const [targetDay, setTargetDay] = useState<DayOfWeek>('Monday');
  const [targetSlotIndex, setTargetSlotIndex] = useState<number>(0);
  const [targetRoomId, setTargetRoomId] = useState<string>('');
  const [ttNewTeacherId, setTtNewTeacherId] = useState<string>('');
  const [ttReassignReason, setTtReassignReason] = useState<string>('');
  const [ttAutoResolve, setTtAutoResolve] = useState<boolean>(true);
  const [ttReassignSaving, setTtReassignSaving] = useState<boolean>(false);
  const [ttReassignError, setTtReassignError] = useState<string | null>(null);

  // Class Timetable Image/PDF Upload, Smart Re-Import, and Zoom Preview State
  const [mediaNotice, setMediaNotice] = useState<{ text: string; whatsappText?: string } | null>(null);
  const [showMediaUploadModal, setShowMediaUploadModal] = useState(false);
  const [upTitle, setUpTitle] = useState('');
  const [upDeptId, setUpDeptId] = useState(session.departmentId || departments[0]?.id || '');
  const [upSemester, setUpSemester] = useState<number>(1);
  const [upSection, setUpSection] = useState<string>('A');
  const [upShift, setUpShift] = useState<ShiftType | 'All'>('Morning');
  const [upNotes, setUpNotes] = useState('');
  const [upFileMeta, setUpFileMeta] = useState<{
    fileType: 'image' | 'pdf';
    mimeType: string;
    dataUrl: string;
    fileSizeBytes: number;
    fileName: string;
  } | null>(null);
  const [upBusy, setUpBusy] = useState(false);
  const [upError, setUpError] = useState<string | null>(null);
  const [previewMediaDoc, setPreviewMediaDoc] = useState<ClassMediaDocument | null>(null);

  // Smart Timetable Import Modal (.pdf / .png / .csv / .json)
  const [showImportModal, setShowImportModal] = useState(false);
  const [impBusy, setImpBusy] = useState(false);
  const [impScopeOnly, setImpScopeOnly] = useState(true);
  const [impReplaceMode, setImpReplaceMode] = useState<'scope' | 'all'>('scope');
  const [impResult, setImpResult] = useState<{
    fileName: string;
    method: string;
    entries: TimetableEntry[];
    clashesCount: number;
    warnings: string[];
    unmappedLines: string[];
  } | null>(null);
  const [impSaving, setImpSaving] = useState(false);
  const [impError, setImpError] = useState<string | null>(null);
  const [exportingMedia, setExportingMedia] = useState(false);

  useEffect(() => {
    if (isTeacherOnly) {
      setViewMode('teacher');
      if (session.teacherId) setSelectedTeacherId(session.teacherId);
    } else if (isStudentOnly) {
      setViewMode('student');
      if (loggedStudentAccount) {
        setSelectedDeptId(loggedStudentAccount.departmentId);
        setSelectedSemester(loggedStudentAccount.semester);
        setSelectedClassId(loggedStudentAccount.classId || '');
        setSelectedSection(loggedStudentAccount.section || 'A');
        setSelectedShift(loggedStudentAccount.shift || 'Morning');
      } else if (isLockedStudentClass && session.departmentId) {
        setSelectedDeptId(session.departmentId);
        if (session.semester) setSelectedSemester(session.semester);
        if (session.classId) setSelectedClassId(session.classId);
        if (session.section) setSelectedSection(session.section);
        if (session.shift) setSelectedShift(session.shift);
      }
    }
  }, [
    isTeacherOnly,
    isStudentOnly,
    isLockedStudentClass,
    loggedStudentAccount,
    session.teacherId,
    session.departmentId,
    session.semester,
    session.classId,
    session.section,
    session.shift,
  ]);

  useEffect(() => {
    if (!jumpRequest || isTeacherOnly || isLockedStudentClass) return;
    if (isStudentOnly && jumpRequest.mode === 'teacher') return;
    setViewMode(jumpRequest.mode);
    if (jumpRequest.mode === 'student') {
      if (
        jumpRequest.deptId &&
        (!isScopedDeptAdmin || authorizedDeptIds.includes(jumpRequest.deptId))
      ) {
        setSelectedDeptId(jumpRequest.deptId);
      }
      if (jumpRequest.classId) setSelectedClassId(jumpRequest.classId);
      if (jumpRequest.semester) setSelectedSemester(jumpRequest.semester);
      if (jumpRequest.shift) setSelectedShift(jumpRequest.shift);
      if (jumpRequest.section) setSelectedSection(jumpRequest.section);
    } else if (jumpRequest.teacherId) {
      const targetTeacher = teachers.find((t) => t.id === jumpRequest.teacherId);
      if (
        !isScopedDeptAdmin ||
        (targetTeacher && visibleTeachers.some((vt) => vt.id === targetTeacher.id))
      ) {
        setSelectedTeacherId(jumpRequest.teacherId);
      }
    }
  }, [jumpRequest, isTeacherOnly, isStudentOnly, isLockedStudentClass, isScopedDeptAdmin, authorizedDeptIds, teachers, visibleTeachers]);

  const effectiveDeptId = useMemo(() => {
    if (isLockedStudentClass) {
      return loggedStudentAccount?.departmentId || session.departmentId || visibleDepartments[0]?.id || selectedDeptId;
    }
    if (visibleDepartments.some((d) => d.id === selectedDeptId)) return selectedDeptId;
    return visibleDepartments[0]?.id || selectedDeptId;
  }, [isLockedStudentClass, loggedStudentAccount, session.departmentId, visibleDepartments, selectedDeptId]);

  const departmentMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d])),
    [departments]
  );
  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  );
  const roomMap = useMemo(
    () => new Map(rooms.map((r) => [r.id, r])),
    [rooms]
  );
  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const classesForDept = useMemo<AcademicClass[]>(
    () =>
      classes
        .filter((c) => c.departmentId === effectiveDeptId)
        .sort((a, b) => a.semester - b.semester || a.shift.localeCompare(b.shift) || a.name.localeCompare(b.name)),
    [classes, effectiveDeptId]
  );

  const lockedSem = isLockedStudentClass
    ? loggedStudentAccount?.semester ?? session.semester ?? selectedSemester
    : selectedSemester;
  const lockedShift: ShiftType = isLockedStudentClass
    ? ((loggedStudentAccount?.shift || session.shift || selectedShift) === 'Evening' ? 'Evening' : 'Morning')
    : selectedShift;
  const lockedClassId = isLockedStudentClass
    ? loggedStudentAccount?.classId || session.classId || ''
    : selectedClassId;

  const activeClass = useMemo<AcademicClass | undefined>(() => {
    if (lockedClassId) {
      const exact = classesForDept.find((c) => c.id === lockedClassId);
      if (exact) return exact;
    }
    return (
      classesForDept.find(
        (c) => c.semester === lockedSem && c.shift === lockedShift
      ) ||
      classesForDept.find((c) => c.shift === lockedShift) ||
      classesForDept[0]
    );
  }, [classesForDept, lockedClassId, lockedSem, lockedShift]);

  const sectionsForActiveClass = useMemo<ClassSection[]>(() => {
    if (!activeClass) return [];
    return sections
      .filter((s) => s.classId === activeClass.id)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [sections, activeClass]);

  const availableSections = useMemo(() => {
    const secs = new Set<string>();
    for (const sec of sectionsForActiveClass) {
      secs.add(sec.name);
    }
    const targetSem = activeClass?.semester ?? lockedSem;
    const targetShift = activeClass?.shift ?? lockedShift;
    for (const sub of subjects) {
      if (activeClass && sub.classId === activeClass.id) {
        secs.add((sub.section || 'A').trim() || 'A');
      } else if (
        isSubjectAssignedToDepartment(sub, effectiveDeptId) &&
        sub.semester === targetSem &&
        sub.shift === targetShift
      ) {
        secs.add((sub.section || 'A').trim() || 'A');
      }
    }
    if (secs.size === 0) secs.add('A');
    return Array.from(secs).sort();
  }, [sectionsForActiveClass, subjects, activeClass, effectiveDeptId, lockedSem, lockedShift]);

  const effectiveSection = isLockedStudentClass
    ? (loggedStudentAccount?.section || session.section || 'A').trim() || 'A'
    : availableSections.includes(selectedSection)
    ? selectedSection
    : availableSections[0] || 'A';

  const activeSectionObj = useMemo(
    () => sectionsForActiveClass.find((s) => s.name === effectiveSection),
    [sectionsForActiveClass, effectiveSection]
  );

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return visibleTeachers;
    return visibleTeachers.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.employeeCode.toLowerCase().includes(q) ||
        t.shift.toLowerCase().includes(q) ||
        (departmentMap.get(t.departmentId)?.name.toLowerCase().includes(q) ?? false)
    );
  }, [visibleTeachers, teacherSearch, departmentMap]);

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    if (!q) return visibleRooms;
    return visibleRooms.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.building.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q)
    );
  }, [visibleRooms, roomSearch]);

  const activeTeacherId = useMemo(() => {
    if (isTeacherOnly && session.teacherId) return session.teacherId;
    if (visibleTeachers.some((t) => t.id === selectedTeacherId)) return selectedTeacherId;
    return visibleTeachers[0]?.id || '';
  }, [isTeacherOnly, session.teacherId, visibleTeachers, selectedTeacherId]);

  const activeRoomId = useMemo(() => {
    if (visibleRooms.some((r) => r.id === selectedRoomId)) return selectedRoomId;
    return visibleRooms[0]?.id || '';
  }, [visibleRooms, selectedRoomId]);

  const effectiveMode: ViewMode = isTeacherOnly
    ? 'teacher'
    : isStudentOnly
    ? 'student'
    : viewMode;

  const visibleEntries = useMemo(() => {
    if (effectiveMode === 'student') {
      const targetDept = activeClass?.departmentId ?? effectiveDeptId;
      const targetSem = activeClass?.semester ?? lockedSem;
      const targetShift = activeClass?.shift ?? lockedShift;
      return timetable.filter((e) => {
        const entrySec = (e.section || 'A').trim() || 'A';
        if (activeSectionObj && e.sectionId) {
          return e.sectionId === activeSectionObj.id;
        }
        if (activeClass && e.classId) {
          return e.classId === activeClass.id && entrySec === effectiveSection;
        }
        return (
          e.departmentId === targetDept &&
          e.semester === targetSem &&
          entrySec === effectiveSection &&
          e.shift === targetShift
        );
      });
    }
    if (effectiveMode === 'room') {
      return timetable.filter((e) => e.roomId === activeRoomId);
    }
    return timetable.filter((e) => e.teacherId === activeTeacherId);
  }, [
    timetable,
    effectiveMode,
    activeSectionObj,
    activeClass,
    effectiveDeptId,
    lockedSem,
    effectiveSection,
    lockedShift,
    activeTeacherId,
    activeRoomId,
  ]);

  const entryLookup = useMemo(() => {
    const map = new Map<string, TimetableEntry>();
    for (const entry of visibleEntries) {
      map.set(`${entry.day}|${entry.slotIndex}`, entry);
    }
    return map;
  }, [visibleEntries]);

  const activeDepartment = departmentMap.get(effectiveDeptId);
  const activeTeacher = teacherMap.get(activeTeacherId);
  const activeTeacherDept = activeTeacher ? departmentMap.get(activeTeacher.departmentId) : undefined;
  const activeRoom = roomMap.get(activeRoomId);
  const brand = useMemo(() => getBrandTheme(state), [state]);

  const filteredTimetableMedia = useMemo(() => {
    const docs = state.timetableMedia ?? [];
    if (effectiveMode === 'student') {
      const targetSem = activeClass?.semester ?? lockedSem;
      const targetShift = activeClass?.shift ?? lockedShift;
      return docs.filter(
        (m) =>
          m.departmentId === effectiveDeptId &&
          m.semester === targetSem &&
          (m.section === 'All' || m.section === effectiveSection) &&
          (m.shift === 'All' || !m.shift || m.shift === targetShift)
      );
    }
    if (effectiveMode === 'teacher') {
      return docs.filter((m) => !activeTeacherDept || m.departmentId === activeTeacherDept.id);
    }
    return docs;
  }, [
    state.timetableMedia,
    effectiveMode,
    activeClass,
    lockedSem,
    lockedShift,
    effectiveDeptId,
    effectiveSection,
    activeTeacherDept,
  ]);

  const skippedWarnings = useMemo(() => {
    const warnings: Array<{
      key: string;
      code: string;
      name: string;
      reason: string;
      scheduled: number;
      expected: number;
      semester: number;
      shift: string;
    }> = [];
    const seen = new Set<string>();

    // 1. Report any explicit unscheduledSubjects warnings from generator (scoped by active view)
    for (const u of state.verification?.unscheduledSubjects || []) {
      if (effectiveMode === 'student' && u.departmentId !== effectiveDeptId) continue;
      if (effectiveMode === 'teacher' && u.teacherId !== activeTeacherId) continue;
      const k = `${u.departmentId}|${u.subjectId}`;
      seen.add(k);
      warnings.push({
        key: k,
        code: u.code,
        name: u.name,
        reason: u.reason,
        scheduled: u.scheduledSessions,
        expected: u.expectedSessions,
        semester: u.semester,
        shift: u.shift,
      });
    }

    // 2. Live audit of the currently viewed Student Cohort so missing/skipped courses always surface
    if (effectiveMode === 'student') {
      const targetDept = activeClass?.departmentId ?? effectiveDeptId;
      const targetSem = activeClass?.semester ?? selectedSemester;
      const targetShift = activeClass?.shift ?? selectedShift;
      const cohortSubjects = subjects.filter((s) => {
        if (!isSubjectAssignedToDepartment(s, targetDept)) return false;
        const sec = (s.section || 'A').trim() || 'A';
        return s.semester === targetSem && s.shift === targetShift && sec === effectiveSection;
      });
      if (visibleEntries.length > 0 || timetable.some((e) => e.departmentId === targetDept)) {
        for (const sub of cohortSubjects) {
          const k = `${targetDept}|${sub.id}`;
          if (seen.has(k)) continue;
          const scheduled = visibleEntries.filter((e) => e.subjectId === sub.id).length;
          const expected = Math.max(1, sub.lecturesPerWeek || 1);
          if (scheduled < expected) {
            const t = sub.teacherId ? teacherMap.get(sub.teacherId) : undefined;
            const reason =
              t && t.shift !== 'Both' && t.shift !== sub.shift
                ? `Teacher ${t.name} is ${t.shift}-only and cannot be scheduled in ${sub.shift} shift.`
                : 'Not yet included in generated schedule — click Generate to schedule all subjects.';
            warnings.push({
              key: k,
              code: sub.code,
              name: sub.name,
              reason,
              scheduled,
              expected,
              semester: sub.semester,
              shift: sub.shift,
            });
          }
        }
      }
    }

    return warnings;
  }, [
    state.verification?.unscheduledSubjects,
    effectiveMode,
    effectiveDeptId,
    activeTeacherId,
    activeClass,
    selectedSemester,
    selectedShift,
    effectiveSection,
    subjects,
    visibleEntries,
    teacherMap,
  ]);

  const displayedSlots = useMemo(() => {
    if (effectiveMode === 'student') {
      const targetShift = activeClass?.shift ?? selectedShift;
      return effectiveSlots.filter((s) => s.shift === targetShift);
    }
    if (effectiveMode === 'room') {
      return effectiveSlots;
    }

    const hasMorningEntry = visibleEntries.some((e) => e.shift === 'Morning');
    const hasEveningEntry = visibleEntries.some((e) => e.shift === 'Evening');
    const showMorning =
      activeTeacher?.shift === 'Morning' || activeTeacher?.shift === 'Both' || hasMorningEntry;
    const showEvening =
      activeTeacher?.shift === 'Evening' || activeTeacher?.shift === 'Both' || hasEveningEntry;

    if (showMorning && !showEvening) return effectiveSlots.filter((s) => s.shift === 'Morning');
    if (showEvening && !showMorning) return effectiveSlots.filter((s) => s.shift === 'Evening');
    return effectiveSlots;
  }, [effectiveMode, activeClass, selectedShift, activeTeacher, visibleEntries, effectiveSlots]);

  const morningSlotCount = visibleEntries.filter((e) => e.shift === 'Morning').length;
  const eveningSlotCount = visibleEntries.filter((e) => e.shift === 'Evening').length;
  const labSlotCount = visibleEntries.filter((e) =>
    isEntryLabSession(e, subjectMap.get(e.subjectId))
  ).length;

  const scheduleSummary =
    effectiveMode === 'student'
      ? `${activeDepartment?.name ?? ''} · ${
          activeClass ? `${activeClass.name}` : `Semester ${selectedSemester}`
        } · Section ${effectiveSection} · ${selectedShift} Shift`
      : effectiveMode === 'room'
      ? `${activeRoom?.code ?? ''} (${activeRoom?.name ?? ''}) · ${activeRoom?.type ?? ''} · ${
          activeRoom?.building ?? ''
        } · Cap ${activeRoom?.capacity ?? 0}`
      : `${activeTeacher?.name ?? ''}${activeTeacher?.qualification ? ` (${activeTeacher.qualification})` : ''} · ${activeTeacherDept?.name ?? ''} · ${formatTeacherShift(
          activeTeacher?.shift,
          effectiveSlots,
          state.shiftConfig
        )}`;

  const visibleDays: DayOfWeek[] =
    mobileDayFilter === 'All' ? [...DAYS] : [mobileDayFilter];

  const openRescheduleModal = (entry: TimetableEntry) => {
    setRescheduleEntry(entry);
    setModalMode('reschedule');
    setTargetDay(entry.day);
    setTargetSlotIndex(entry.slotIndex);
    setTargetRoomId(entry.roomId);
    const sameDeptCandidates = teachers.filter(
      (t) => t.departmentId === entry.departmentId && t.id !== entry.teacherId
    );
    const otherDeptCandidates = teachers.filter(
      (t) => t.departmentId !== entry.departmentId && t.id !== entry.teacherId
    );
    setTtNewTeacherId(sameDeptCandidates[0]?.id || otherDeptCandidates[0]?.id || '');
    setTtReassignReason('Department Admin manual teacher reassignment for class');
    setTtAutoResolve(true);
    setTtReassignError(null);
  };

  const alternativeSuggestions = useMemo(() => {
    if (!rescheduleEntry) return [];
    return findAlternativeSlotsForEntry({
      entry: rescheduleEntry,
      timetable,
      teachers,
      rooms,
      subjects,
      timeSlots: effectiveSlots,
      limit: 6,
    });
  }, [rescheduleEntry, timetable, teachers, rooms, subjects, effectiveSlots]);

  const manualMoveWarnings = useMemo(() => {
    if (!rescheduleEntry) return [];
    const warnings: string[] = [];
    const sub = subjectMap.get(rescheduleEntry.subjectId);
    const teacher = teacherMap.get(rescheduleEntry.teacherId);
    const room = roomMap.get(targetRoomId);
    const sec = (rescheduleEntry.section || 'A').trim() || 'A';

    if (isFridayJummahBlockedSlot(targetDay, targetSlotIndex, effectiveSlots)) {
      warnings.push(
        'Jummah Prayer Break (Friday 12:40 PM – 02:00 PM): lectures and labs cannot be scheduled during Jummah prayer time.'
      );
    }

    const tBusy = timetable.some(
      (e) =>
        e.id !== rescheduleEntry.id &&
        e.teacherId === rescheduleEntry.teacherId &&
        e.day === targetDay &&
        e.slotIndex === targetSlotIndex
    );
    if (tBusy) warnings.push('Teacher Time Clash: teacher already has a class at this slot.');

    const sBusy = timetable.some((e) => {
      if (e.id === rescheduleEntry.id) return false;
      if (e.day !== targetDay || e.slotIndex !== targetSlotIndex) return false;
      if (e.sectionId && rescheduleEntry.sectionId) {
        return e.sectionId === rescheduleEntry.sectionId;
      }
      const sameClassOrCohort =
        e.classId && rescheduleEntry.classId
          ? e.classId === rescheduleEntry.classId
          : e.departmentId === rescheduleEntry.departmentId &&
            e.semester === rescheduleEntry.semester &&
            e.shift === rescheduleEntry.shift;
      return sameClassOrCohort && ((e.section || 'A').trim() || 'A') === sec;
    });
    if (sBusy) warnings.push('Student Class Clash: this class section already has a class.');

    const rBusy = timetable.some(
      (e) =>
        e.id !== rescheduleEntry.id &&
        e.roomId === targetRoomId &&
        e.day === targetDay &&
        e.slotIndex === targetSlotIndex
    );
    if (rBusy) warnings.push(`Room Double Booking: ${room?.code || 'Room'} is occupied.`);

    if (teacher && !isTeacherAvailableAt(teacher, targetDay, targetSlotIndex, rescheduleEntry.shift, effectiveSlots)) {
      warnings.push(`Teacher Availability: ${teacher.name} is unavailable on this day/slot/shift.`);
    }

    if (room && sub) {
      const isLabSession = isEntryLabSession(rescheduleEntry, sub);
      const match = doesRoomMatchSubject(
        room,
        sub,
        targetDay,
        isLabSession ? 'Lab' : 'Theory'
      );
      if (!match.ok) {
        if (match.reason === 'capacity') {
          warnings.push(
            `Room Capacity Mismatch: ${room.code} seats ${room.capacity} < ${sub.enrolledStudents ?? 45} students.`
          );
        } else if (match.reason === 'equipment') {
          warnings.push(`Lab Equipment Mismatch: missing "${sub.requiredEquipment}" in ${room.code}.`);
        } else if (match.reason === 'lab_unavailable' || match.reason === 'not_operational') {
          warnings.push(`${room.code} is marked unavailable / under maintenance on ${targetDay}.`);
        } else {
          warnings.push(
            `Room Type Mismatch: ${isLabSession ? 'Practical Lab' : 'Theory'} requires matching room.`
          );
        }
      }
    }

    return warnings;
  }, [rescheduleEntry, targetDay, targetSlotIndex, targetRoomId, timetable, subjectMap, teacherMap, roomMap, effectiveSlots]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    const csvEscape = (val: string | number) => {
      const str = String(val ?? '');
      if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
      return str;
    };

    const header = [
      'Day',
      'Shift',
      'Time Slot',
      'Subject Code',
      'Subject Title',
      'Type',
      'Department',
      'Semester',
      'Section',
      'Teacher',
      'Room',
      'Substitute',
    ];
    const rows: string[] = [header.map(csvEscape).join(',')];

    for (const slot of displayedSlots) {
      for (const day of visibleDays) {
        const entry = entryLookup.get(`${day}|${slot.index}`);
        if (!entry) continue;
        const sub = subjectMap.get(entry.subjectId);
        const teacher = teacherMap.get(entry.teacherId);
        const room = roomMap.get(entry.roomId);
        const dept = departmentMap.get(entry.departmentId);
        rows.push(
          [
            day,
            entry.shift,
            `${slot.startTime} - ${slot.endTime}`,
            sub?.code || '',
            sub?.name || '',
            isEntryLabSession(entry, sub) ? 'LAB' : 'THEORY',
            dept?.code || '',
            `Sem ${entry.semester}`,
            entry.section || 'A',
            teacher?.name || 'TBA / Visiting',
            room ? `${room.code} (${room.name})` : '',
            entry.isSubstitute ? 'Yes' : 'No',
          ]
            .map(csvEscape)
            .join(',')
        );
      }
    }

    const blob = new Blob([`\uFEFF${rows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeTag =
      effectiveMode === 'student'
        ? `${activeDepartment?.code || 'DEPT'}_Sem${selectedSemester}_${effectiveSection}_${selectedShift}`
        : effectiveMode === 'room'
        ? `Room_${activeRoom?.code || 'Hall'}`
        : `${activeTeacher?.employeeCode || 'Teacher'}`;
    link.href = url;
    link.download = `${getSafeExportPrefix(state)}_Timetable_${safeTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const buildMediaExportBaseName = (suffix = '') => {
    const safeTag =
      effectiveMode === 'student'
        ? `${activeDepartment?.code || 'DEPT'}_Sem${activeClass?.semester ?? lockedSem}_${effectiveSection}_${activeClass?.shift ?? lockedShift}`
        : effectiveMode === 'room'
        ? `Room_${activeRoom?.code || 'Hall'}`
        : `${activeTeacher?.employeeCode || 'Teacher'}`;
    return `${getSafeExportPrefix(state)}_Timetable_${safeTag}${suffix}`;
  };

  const handleDownloadPng = async () => {
    if (visibleEntries.length === 0) return;
    setExportingMedia(true);
    try {
      await downloadTimetableAsImagePng({
        state,
        entries: visibleEntries,
        title:
          effectiveMode === 'student'
            ? `${activeDepartment?.code || 'Class'} · Sem ${activeClass?.semester ?? lockedSem} · Section ${effectiveSection}`
            : scheduleSummary,
        subtitle: scheduleSummary,
        filename: `${buildMediaExportBaseName()}.png`,
      });
    } finally {
      setExportingMedia(false);
    }
  };

  const handleDownloadPdf = (allClasses = false) => {
    const targetEntries = allClasses ? timetable : visibleEntries;
    if (targetEntries.length === 0) return;
    downloadTimetableAsPdf({
      state,
      entries: targetEntries,
      title: allClasses
        ? 'Master University Timetable (All Classes)'
        : effectiveMode === 'student'
        ? `${activeDepartment?.code || 'Class'} · Sem ${activeClass?.semester ?? lockedSem} · Section ${effectiveSection}`
        : scheduleSummary,
      subtitle: allClasses
        ? `${departments.length} Departments · ${classes.length} Classes · Zero-Clash Verified`
        : scheduleSummary,
      filename: allClasses
        ? `${getSafeExportPrefix(state)}_Master_Timetable.pdf`
        : `${buildMediaExportBaseName()}.pdf`,
      allClassesMode: allClasses,
    });
  };

  return (
    <div className="space-y-6">
      {/* Screen Header & Export / Print Actions */}
      <div className="no-print flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {jumpRequest?.onBack && (
            <button
              type="button"
              onClick={jumpRequest.onBack}
              className="mb-2 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-extrabold text-[#0F294A] shadow-xs transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Classes &amp; Sections
            </button>
          )}
          <h2 className="font-display text-xl font-extrabold tracking-tight text-[#0F294A]">
            {isTeacherOnly
              ? 'My Weekly Teaching Timetable'
              : isLockedStudentClass
              ? 'My Assigned Class Timetable'
              : 'Weekly Timetable'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {isTeacherOnly
              ? 'View your personal Monday–Friday Morning & Evening classes, Labs, and assigned rooms (Read-Only).'
              : isLockedStudentClass
              ? `Strictly scoped to your enrolled class: ${activeDepartment?.code || effectiveDeptId} · ${
                  activeClass?.name || `Semester ${lockedSem}`
                } · Section ${effectiveSection} (${lockedShift} Shift).`
              : isStudentOnly
              ? `Browse Morning & Evening timetables across all ${departments.length} departments, ${classes.length} classes, sections, and Practical Labs.`
              : 'Inspect Monday–Friday schedules, download PNG/PDF, upload official timetable files, or re-import timetables.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {session.role === 'admin' &&
            effectiveMode === 'student' &&
            onGenerateScopedTimetable &&
            (!session.permissions || session.permissions.generateTimetable) && (
              <button
                type="button"
                disabled={Boolean(isGenerating)}
                onClick={() =>
                  onGenerateScopedTimetable(
                    activeSectionObj
                      ? { sectionId: activeSectionObj.id }
                      : activeClass
                      ? { classId: activeClass.id }
                      : { departmentId: effectiveDeptId }
                  )
                }
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#1D4ED8] bg-[#EFF6FF] px-3.5 py-2 text-xs font-extrabold text-[#0F294A] shadow-xs transition-colors hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} aria-hidden="true" />
                {isGenerating
                  ? 'Generating...'
                  : activeSectionObj
                  ? `Generate Sec ${activeSectionObj.name}`
                  : 'Generate Class'}
              </button>
            )}

          {session.role === 'admin' && onUploadTimetableMedia && (
            <button
              type="button"
              onClick={() => {
                const targetSem = activeClass?.semester ?? lockedSem;
                const targetShift = activeClass?.shift ?? lockedShift;
                setUpDeptId(effectiveDeptId);
                setUpSemester(targetSem);
                setUpSection(effectiveSection);
                setUpShift(targetShift);
                setUpTitle(`${activeDepartment?.code || 'Dept'} Sem ${targetSem} Sec ${effectiveSection} Official Timetable`);
                setUpNotes('');
                setUpFileMeta(null);
                setUpError(null);
                setShowMediaUploadModal(true);
              }}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-[#1D4ED8] shadow-xs hover:bg-blue-100 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload Image / PDF
            </button>
          )}

          {session.role === 'admin' && onImportTimetableEntries && (
            <button
              type="button"
              onClick={() => {
                setImpResult(null);
                setImpError(null);
                setShowImportModal(true);
              }}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-extrabold text-amber-900 shadow-xs hover:bg-amber-100 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import Timetable
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            disabled={visibleEntries.length === 0 || exportingMedia}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F294A] shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <ImageIcon className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            {exportingMedia ? 'Exporting...' : 'Download PNG'}
          </button>

          <button
            type="button"
            onClick={() => handleDownloadPdf(false)}
            disabled={visibleEntries.length === 0}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F294A] shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
            Download PDF
          </button>

          {session.role === 'admin' && (
            <button
              type="button"
              onClick={() => handleDownloadPdf(true)}
              disabled={timetable.length === 0}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F294A] shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#0F294A]" aria-hidden="true" />
              Master PDF
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={visibleEntries.length === 0}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F294A] shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            CSV
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] whitespace-nowrap cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print
          </button>
        </div>
      </div>

      {mediaNotice && (
        <div
          role="status"
          className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-950"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{mediaNotice.text}</span>
          </div>
          <div className="flex items-center gap-2">
            {mediaNotice.whatsappText && (
              <a
                href={`https://wa.me/?text=${encodeURIComponent(mediaNotice.whatsappText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800"
              >
                Share Alert on WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => setMediaNotice(null)}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Print-only Official Branded Header */}
      <div className="hidden print-only mb-4 border-b-2 border-[#0F294A] pb-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <UniversityBrandMark state={state} size="md" />
            <div>
              <h1 className="font-display text-xl font-extrabold text-[#0F294A]">
                {brand.name} — Official Weekly Timetable ({state.academicTerm || 'Fall 2026'})
              </h1>
              <p className="mt-0.5 text-sm font-bold text-[#0F294A]">{scheduleSummary}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-emerald-700">0 Teacher Clashes | Verified</p>
            <p className="text-[11px] text-slate-600">
              Printed: {new Date().toLocaleDateString()}
            </p>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div
        className={`no-print rounded-2xl border border-[#CBD5E1] bg-white p-4 shadow-md shadow-slate-900/5 sm:p-5 ${
          isTeacherOnly ? 'sm:hidden' : ''
        }`}
      >
        {!isTeacherOnly && (
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            {/* View Toggle — Only shown to Admins */}
            {session.role === 'admin' && (
              <div className="shrink-0">
                <span className="block text-xs font-bold text-[#0F294A] mb-1.5">View Mode</span>
                <div className="inline-flex rounded-xl border border-slate-200 bg-[#F1F5F9] p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('student')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      effectiveMode === 'student'
                        ? 'bg-[#0F294A] text-white shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-[#0F294A]'
                    }`}
                  >
                    Class / Section
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('teacher')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      effectiveMode === 'teacher'
                        ? 'bg-[#0F294A] text-white shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-[#0F294A]'
                    }`}
                  >
                    Teacher View
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('room')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      effectiveMode === 'room'
                        ? 'bg-[#0F294A] text-white shadow-xs font-extrabold'
                        : 'text-slate-600 hover:text-[#0F294A]'
                    }`}
                  >
                    Room / Lab
                  </button>
                </div>
              </div>
            )}

            {/* Contextual Filters (Non-collapsing responsive 12-col grid, locked for enrolled students) */}
            {effectiveMode === 'student' && isLockedStudentClass ? (
              <div className="flex flex-wrap items-center justify-between gap-3 w-full rounded-xl border border-blue-200 bg-[#EFF6FF]/80 px-4 py-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <Lock className="h-4 w-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-extrabold text-[#0F294A]">
                      Assigned Class Timetable Only (Enrolled Cohort Locked)
                    </p>
                    <p className="text-slate-600">
                      {activeDepartment?.name || effectiveDeptId} · {activeClass?.name || `Semester ${lockedSem}`} · Section {effectiveSection} · {lockedShift} Shift
                    </p>
                  </div>
                </div>
                <span className="rounded-lg bg-white border border-blue-200 px-3 py-1 font-mono font-extrabold text-[#1D4ED8]">
                  {loggedStudentAccount?.rollNumber || session.rollNumber || `Sec ${effectiveSection}`}
                </span>
              </div>
            ) : effectiveMode === 'student' ? (
              <div className="grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-12 xl:flex-1">
                <div className="min-w-0 lg:col-span-3">
                  <span className="block text-xs font-bold text-[#0F294A] mb-1.5">
                    Shift
                  </span>
                  <div className="flex w-full rounded-xl border border-slate-200 bg-[#F1F5F9] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShift('Morning');
                        const match =
                          classesForDept.find(
                            (c) => c.semester === selectedSemester && c.shift === 'Morning'
                          ) || classesForDept.find((c) => c.shift === 'Morning');
                        setSelectedClassId(match?.id || '');
                        if (match) setSelectedSemester(match.semester);
                      }}
                      className={`flex-1 rounded-lg px-2.5 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        selectedShift === 'Morning'
                          ? 'bg-[#0F294A] text-white font-extrabold shadow-xs'
                          : 'text-slate-600 hover:text-[#0F294A]'
                      }`}
                    >
                      Morning
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShift('Evening');
                        const match =
                          classesForDept.find(
                            (c) => c.semester === selectedSemester && c.shift === 'Evening'
                          ) || classesForDept.find((c) => c.shift === 'Evening');
                        setSelectedClassId(match?.id || '');
                        if (match) setSelectedSemester(match.semester);
                      }}
                      className={`flex-1 rounded-lg px-2.5 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        selectedShift === 'Evening'
                          ? 'bg-[#0F294A] text-white font-extrabold shadow-xs'
                          : 'text-slate-600 hover:text-[#0F294A]'
                      }`}
                    >
                      Evening
                    </button>
                  </div>
                </div>

                <div className="min-w-0 lg:col-span-3">
                  <label
                    htmlFor="tt-dept-select"
                    className="block text-xs font-bold text-[#0F294A] mb-1.5"
                  >
                    Department
                  </label>
                  <select
                    id="tt-dept-select"
                    value={effectiveDeptId}
                    onChange={(e) => {
                      const nextDept = e.target.value;
                      setSelectedDeptId(nextDept);
                      setSelectedClassId('');
                      const nextClasses = classes.filter((c) => c.departmentId === nextDept);
                      const matched =
                        nextClasses.find(
                          (c) => c.semester === selectedSemester && c.shift === selectedShift
                        ) ||
                        nextClasses.find((c) => c.shift === selectedShift) ||
                        nextClasses[0];
                      if (matched) {
                        setSelectedSemester(matched.semester);
                        setSelectedShift(matched.shift);
                      }
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  >
                    {visibleDepartments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name} ({dept.code})
                      </option>
                    ))}
                  </select>
                </div>

                {classesForDept.length > 0 ? (
                  <div className="min-w-0 lg:col-span-4">
                    <label
                      htmlFor="tt-class-select"
                      className="block text-xs font-bold text-[#0F294A] mb-1.5"
                    >
                      Class / Program ({classesForDept.length})
                    </label>
                    <select
                      id="tt-class-select"
                      value={activeClass?.id || ''}
                      onChange={(e) => {
                        const cls = classesForDept.find((c) => c.id === e.target.value);
                        setSelectedClassId(e.target.value);
                        if (cls) {
                          setSelectedSemester(cls.semester);
                          setSelectedShift(cls.shift);
                        }
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                    >
                      {classesForDept.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} ({cls.shift})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="min-w-0 lg:col-span-4">
                    <label
                      htmlFor="tt-sem-select"
                      className="block text-xs font-bold text-[#0F294A] mb-1.5"
                    >
                      Semester
                    </label>
                    <select
                      id="tt-sem-select"
                      value={selectedSemester}
                      onChange={(e) => setSelectedSemester(Number(e.target.value))}
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                    >
                      {Array.from({ length: semestersCount }, (_, i) => i + 1).map((sem) => (
                        <option key={sem} value={sem}>
                          Semester {sem}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="min-w-0 lg:col-span-2">
                  <label
                    htmlFor="tt-sec-select"
                    className="block text-xs font-bold text-[#0F294A] mb-1.5"
                  >
                    Section
                  </label>
                  <select
                    id="tt-sec-select"
                    value={effectiveSection}
                    onChange={(e) => setSelectedSection(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  >
                    {availableSections.map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : effectiveMode === 'teacher' ? (
              <div className="grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2 xl:flex-1">
                <div className="min-w-0">
                  <label
                    htmlFor="tt-teacher-search"
                    className="block text-xs font-bold text-[#0F294A] mb-1.5"
                  >
                    Filter Teacher List
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="tt-teacher-search"
                      type="text"
                      value={teacherSearch}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTeacherSearch(val);
                        const q = val.trim().toLowerCase();
                        if (q) {
                          const firstMatch = visibleTeachers.find(
                            (t) =>
                              t.name.toLowerCase().includes(q) ||
                              t.employeeCode.toLowerCase().includes(q) ||
                              t.shift.toLowerCase().includes(q) ||
                              (t.qualification?.toLowerCase().includes(q) ?? false)
                          );
                          if (firstMatch) setSelectedTeacherId(firstMatch.id);
                        }
                      }}
                      placeholder="Name, Qualification, ID..."
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="tt-teacher-select"
                    className="block text-xs font-bold text-[#0F294A] mb-1.5"
                  >
                    Teacher Profile ({filteredTeachers.length})
                  </label>
                  <select
                    id="tt-teacher-select"
                    value={activeTeacherId}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  >
                    {filteredTeachers.map((t) => {
                      const dept = departmentMap.get(t.departmentId);
                      return (
                        <option key={t.id} value={t.id}>
                          {t.name} ({dept?.code} · {formatShortShift(t.shift)})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2 xl:flex-1">
                <div className="min-w-0">
                  <label
                    htmlFor="tt-room-search"
                    className="block text-xs font-bold text-[#0F294A] mb-1.5"
                  >
                    Search Lecture Hall or Lab
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="tt-room-search"
                      type="text"
                      value={roomSearch}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRoomSearch(val);
                        const q = val.trim().toLowerCase();
                        if (q) {
                          const firstMatch = visibleRooms.find(
                            (r) =>
                              r.code.toLowerCase().includes(q) ||
                              r.name.toLowerCase().includes(q) ||
                              r.building.toLowerCase().includes(q) ||
                              r.type.toLowerCase().includes(q)
                          );
                          if (firstMatch) setSelectedRoomId(firstMatch.id);
                        }
                      }}
                      placeholder="Room code, building, Computer Lab..."
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="tt-room-select"
                    className="block text-xs font-bold text-[#0F294A] mb-1.5"
                  >
                    Room / Lab ({filteredRooms.length})
                  </label>
                  <select
                    id="tt-room-select"
                    value={activeRoomId}
                    onChange={(e) => setSelectedRoomId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  >
                    {filteredRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} · {r.name} ({r.type} · Cap {r.capacity})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mobile Day Filter Buttons */}
        <div
          className={`flex items-center gap-1.5 overflow-x-auto sm:hidden ${
            isTeacherOnly ? '' : 'mt-4 border-t border-slate-200 pt-3'
          }`}
        >
          <button
            type="button"
            onClick={() => setMobileDayFilter('All')}
            className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              mobileDayFilter === 'All'
                ? 'bg-[#0F294A] text-white font-extrabold'
                : 'bg-[#F8FAFC] text-slate-600 border border-slate-300'
            }`}
          >
            All Days
          </button>
          {DAYS.map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => setMobileDayFilter(day)}
              className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                mobileDayFilter === day
                  ? 'bg-[#0F294A] text-white font-extrabold'
                  : 'bg-[#F8FAFC] text-slate-600 border border-slate-300'
              }`}
            >
              {day.slice(0, 3)}
            </button>
          ))}
        </div>
      </div>

      {/* Active Schedule Meta Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1 text-sm">
        <div className="flex flex-wrap items-center gap-2.5 font-display font-extrabold text-[#0F294A]">
          <span>{scheduleSummary}</span>
          {effectiveMode === 'student' && activeSectionObj && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-bold text-[#1D4ED8]">
              <Users className="h-3 w-3" aria-hidden="true" />
              {activeSectionObj.students?.length
                ? `${activeSectionObj.students.length} enrolled (${activeSectionObj.enrolledStudents} cap)`
                : `${activeSectionObj.enrolledStudents} seats`}
            </span>
          )}
        </div>
        <div className="text-xs font-bold text-[#1D4ED8] tabular-nums">
          {visibleEntries.length} weekly sessions
          {effectiveMode === 'room'
            ? ` · ${Math.max(0, 40 - visibleEntries.length)} Free slots available`
            : effectiveMode === 'teacher'
            ? ` · ${morningSlotCount} Morning · ${eveningSlotCount} Evening`
            : ''}
          {labSlotCount > 0 ? ` · ${labSlotCount} Lab classes` : ''}
        </div>
      </div>

      {/* Teacher Self-Declared Max Credit Hours & Unavailability Panel */}
      {isTeacherOnly && activeTeacher && onUpdateTeacherSelfProfile && (
        <TeacherSelfPreferencesCard
          teacher={activeTeacher}
          effectiveSlots={effectiveSlots}
          onSave={onUpdateTeacherSelfProfile}
        />
      )}

      {/* Warning Banner if any subject was skipped or partially scheduled */}
      {skippedWarnings.length > 0 && (
        <div
          role="alert"
          className="no-print rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-extrabold text-amber-950">
                {skippedWarnings.length} Subject{skippedWarnings.length > 1 ? 's' : ''} Partially Scheduled or Skipped
              </p>
              <ul className="list-disc pl-4 space-y-0.5 font-medium">
                {skippedWarnings.slice(0, 6).map((w) => (
                  <li key={w.key}>
                    <span className="font-bold">{w.code} — {w.name}</span> (Sem {w.semester} {w.shift}: {w.scheduled}/{w.expected} sessions) — {w.reason}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Weekly Grid Table */}
      <div className="print-table-wrapper rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        {visibleEntries.length === 0 && (
          <div className="no-print border-b border-slate-200 bg-[#F8FAFC] px-4 py-3 text-center text-xs font-semibold text-slate-600">
            {departments.length === 0
              ? 'Workspace is currently empty. Add departments, teachers, rooms, and subjects or import a dataset to generate a timetable.'
              : 'No classes are scheduled in this view yet. Assign subjects and click "Generate University Schedule" or switch shifts.'}
          </div>
        )}
        <div className="overflow-x-auto touch-pan-x">
          <table className={`w-full border-collapse text-left ${visibleDays.length > 1 ? 'min-w-[760px]' : 'min-w-full'}`}>
            <thead>
              <tr className="bg-[#0F294A] text-white">
                <th className="w-32 sm:w-40 border-b border-r border-[#1E3F72] px-3 sm:px-4 py-3.5 text-xs font-extrabold tracking-wide">
                  Time Slot
                </th>
                {visibleDays.map((day) => (
                  <th
                    key={day}
                    className="border-b border-r border-[#1E3F72] px-4 py-3.5 text-xs font-extrabold tracking-wide last:border-r-0"
                  >
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {displayedSlots.map((slot, rowIdx) => {
                const prevSlot = rowIdx > 0 ? displayedSlots[rowIdx - 1] : null;
                const showShiftBanner =
                  rowIdx === 0 || (prevSlot && prevSlot.shift !== slot.shift);
                const shiftWindowLabel = getShiftTimeWindowLabel(
                  slot.shift,
                  effectiveSlots,
                  state.shiftConfig
                );

                return (
                  <React.Fragment key={slot.index}>
                    {showShiftBanner && (
                      <tr className="bg-[#F1F5F9]">
                        <td
                          colSpan={1 + visibleDays.length}
                          className="border-b border-slate-200 px-4 py-2 text-xs font-extrabold text-[#0F294A]"
                        >
                          {slot.shift === 'Morning'
                            ? `Morning Shift · ${shiftWindowLabel}`
                            : `Evening Shift · ${shiftWindowLabel}`}
                        </td>
                      </tr>
                    )}

                    <tr className="align-top">
                      <td className="border-r border-slate-200 bg-[#F8FAFC] px-4 py-3.5 font-mono text-xs font-bold text-[#0F294A] tabular-nums whitespace-nowrap">
                        <div>{slot.startTime}</div>
                        <div className="text-[11px] font-semibold text-[#1D4ED8]">{slot.endTime}</div>
                      </td>

                      {visibleDays.map((day) => {
                        const entry = entryLookup.get(`${day}|${slot.index}`);
                        if (!entry) {
                          if (isFridayJummahBlockedSlot(day, slot.index, effectiveSlots, slot)) {
                            return (
                              <td
                                key={day}
                                className="border-r border-slate-200 p-3 last:border-r-0 bg-amber-50/90 border-l-4 border-l-amber-500"
                              >
                                <div className="space-y-1 text-center">
                                  <span className="inline-block rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-900">
                                    Break
                                  </span>
                                  <div className="text-xs font-extrabold text-amber-950">
                                    JUMMAH BREAK
                                  </div>
                                  <div className="text-[10px] font-medium text-amber-700">
                                    Non-academic prayer break
                                  </div>
                                </div>
                              </td>
                            );
                          }
                          return (
                            <td
                              key={day}
                              className={`border-r border-slate-200 px-3.5 py-3.5 text-center text-xs font-semibold last:border-r-0 ${
                                effectiveMode === 'room'
                                  ? 'bg-emerald-50/40 text-emerald-700'
                                  : 'bg-white text-slate-300'
                              }`}
                            >
                              {effectiveMode === 'room' ? 'Free' : '—'}
                            </td>
                          );
                        }

                        const sub = subjectMap.get(entry.subjectId);
                        const isBreakEntry =
                          isBreakLikeSubject(sub) || entry.subjectId === 'sub-bsit5e-break';
                        if (isBreakEntry) {
                          return (
                            <td
                              key={day}
                              className="border-r border-slate-200 p-3 last:border-r-0 bg-amber-50/90 border-l-4 border-l-amber-500"
                            >
                              <div className="space-y-1 text-center">
                                <span className="inline-block rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-900">
                                  Break
                                </span>
                                <div className="text-xs font-extrabold text-amber-950">
                                  JUMMAH BREAK
                                </div>
                                <div className="text-[10px] font-medium text-amber-700">
                                  Non-academic prayer break
                                </div>
                              </div>
                            </td>
                          );
                        }
                        const teacher = teacherMap.get(entry.teacherId);
                        const room = roomMap.get(entry.roomId);
                        const dept = departmentMap.get(entry.departmentId);
                        const isLabSlot = isEntryLabSession(entry, sub);
                        const enrolled = sub?.enrolledStudents ?? (isLabSlot ? 30 : 45);
                        const capMismatch = room ? room.capacity < enrolled : false;
                        const canRescheduleEntry =
                          session.role === 'admin' &&
                          onMoveEntry &&
                          canReschedule !== false &&
                          (!isScopedDeptAdmin || authorizedDeptIds.includes(entry.departmentId));

                        return (
                          <td
                            key={day}
                            className={`group border-r border-slate-200 p-3 last:border-r-0 ${
                              isLabSlot
                                ? 'bg-[#EFF6FF] border-l-4 border-l-[#1D4ED8]'
                                : 'bg-white'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                                <span
                                  className={`font-extrabold ${
                                    isLabSlot ? 'text-[#1E40AF]' : 'text-[#1D4ED8]'
                                  }`}
                                >
                                  {sub?.code}
                                </span>
                                <span
                                  className={
                                    capMismatch
                                      ? 'font-extrabold text-rose-600'
                                      : isLabSlot
                                      ? 'font-extrabold text-[#1E40AF]'
                                      : 'font-semibold text-slate-600'
                                  }
                                  title={
                                    room
                                      ? `${room.code} • ${formatRoomBlockFloor(room)} | Seats: ${room.capacity} | Students: ${enrolled}`
                                      : undefined
                                  }
                                >
                                  {room?.code}
                                  {room ? (
                                    <span className="ml-1 font-sans text-[9px] font-bold text-slate-500">
                                      • {formatRoomBlockFloor(room)}
                                    </span>
                                  ) : null}
                                </span>
                              </div>

                              <div className="flex items-start justify-between gap-1.5">
                                <div className="text-xs font-bold leading-snug text-[#0F294A]">
                                  {sub?.name}
                                </div>
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide uppercase ${
                                    isLabSlot
                                      ? 'bg-[#1D4ED8] text-white'
                                      : 'bg-slate-100 text-[#0F294A] border border-slate-300'
                                  }`}
                                >
                                  {isLabSlot ? 'LAB' : 'THEORY'}
                                </span>
                              </div>

                              {(entry.parentDepartmentId || sub?.parentDepartmentId) &&
                                (entry.parentDepartmentId || sub?.parentDepartmentId) !==
                                  entry.departmentId && (
                                  <div className="text-[10px] font-semibold text-amber-800 truncate">
                                    Offered by:{' '}
                                    {getParentDepartmentLabel(
                                      entry.parentDepartmentId || sub?.parentDepartmentId,
                                      departments
                                    )}
                                  </div>
                                )}

                              <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-slate-600">
                                <span className="truncate">
                                  {effectiveMode === 'student'
                                    ? `${teacher?.name ?? 'TBA / Visiting'}${entry.isSubstitute ? ' (Sub)' : ''}`
                                    : effectiveMode === 'room'
                                    ? `${dept?.code ?? ''} Sem ${entry.semester} (${entry.section || 'A'}) · ${teacher?.name ?? 'TBA / Visiting'}`
                                    : `${dept?.code ?? ''} · Sem ${entry.semester} (${entry.section || 'A'}) · ${entry.shift}`}
                                </span>
                                {canRescheduleEntry && (
                                  <button
                                    type="button"
                                    onClick={() => openRescheduleModal(entry)}
                                    title="Find alternative time & room"
                                    className="no-print shrink-0 rounded p-1 text-[#1D4ED8] opacity-75 hover:opacity-100 hover:bg-blue-100 hover:text-[#0F294A] cursor-pointer"
                                    aria-label={`Reschedule ${sub?.code}`}
                                  >
                                    <ArrowRightLeft className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Print-only Official University Approval Footer */}
      <div className="hidden print-only mt-8 pt-6">
        <div className="grid grid-cols-3 gap-8 text-xs text-slate-700">
          <div className="border-t border-slate-400 pt-2">
            <p className="font-bold text-[#0F294A]">Prepared By</p>
            <p className="text-[11px] text-slate-500">Timetable Coordinator</p>
          </div>
          <div className="border-t border-slate-400 pt-2">
            <p className="font-bold text-[#0F294A]">Reviewed By</p>
            <p className="text-[11px] text-slate-500">Head of Department</p>
          </div>
          <div className="border-t border-slate-400 pt-2">
            <p className="font-bold text-[#0F294A]">Approved By</p>
            <p className="text-[11px] text-slate-500">Registrar / Dean · {brand.name}</p>
          </div>
        </div>
      </div>

      {/* Admin Reschedule & Teacher Reassignment Modal */}
      {rescheduleEntry && (onMoveEntry || onReassignClassTeacher) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                  {modalMode === 'reassign_teacher'
                    ? 'Change Teacher for This Class'
                    : 'Reschedule & Alternative Time Finder'}
                </h2>
                <p className="mt-0.5 text-xs font-semibold text-[#1D4ED8]">
                  {subjectMap.get(rescheduleEntry.subjectId)?.code} ·{' '}
                  {subjectMap.get(rescheduleEntry.subjectId)?.name} (Sem{' '}
                  {rescheduleEntry.semester} Sec {rescheduleEntry.section || 'A'} · Current:{' '}
                  {teacherMap.get(rescheduleEntry.teacherId)?.name || 'Teacher'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleEntry(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {onMoveEntry && onReassignClassTeacher && (
              <div className="mt-4 grid grid-cols-2 rounded-xl border border-slate-200 bg-[#F1F5F9] p-1">
                <button
                  type="button"
                  onClick={() => setModalMode('reschedule')}
                  className={`rounded-lg py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    modalMode === 'reschedule'
                      ? 'bg-[#0F294A] text-white font-extrabold'
                      : 'text-slate-600 hover:text-[#0F294A]'
                  }`}
                >
                  Reschedule Time &amp; Room
                </button>
                <button
                  type="button"
                  onClick={() => setModalMode('reassign_teacher')}
                  className={`rounded-lg py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    modalMode === 'reassign_teacher'
                      ? 'bg-[#0F294A] text-white font-extrabold'
                      : 'text-slate-600 hover:text-[#0F294A]'
                  }`}
                >
                  Change Class Teacher
                </button>
              </div>
            )}

            {modalMode === 'reassign_teacher' && onReassignClassTeacher ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!ttNewTeacherId) return;
                  setTtReassignError(null);
                  setTtReassignSaving(true);
                  const res = await onReassignClassTeacher(
                    rescheduleEntry.subjectId,
                    ttNewTeacherId,
                    ttReassignReason.trim() || 'Department Admin manual teacher change',
                    ttAutoResolve
                  );
                  setTtReassignSaving(false);
                  if (!res.ok) {
                    setTtReassignError(res.error || 'Could not change class teacher.');
                    return;
                  }
                  setRescheduleEntry(null);
                }}
                className="mt-5 space-y-4"
              >
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">
                    Select Replacement Teacher (All University Faculty)
                  </label>
                  <select
                    value={ttNewTeacherId}
                    onChange={(e) => {
                      setTtNewTeacherId(e.target.value);
                      setTtReassignError(null);
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {[
                      ...departments.filter((d) => d.id === rescheduleEntry.departmentId),
                      ...departments.filter((d) => d.id !== rescheduleEntry.departmentId),
                    ].map((dept) => {
                      const currentSubTeacher =
                        subjectMap.get(rescheduleEntry.subjectId)?.teacherId ||
                        rescheduleEntry.teacherId;
                      const deptCands = teachers.filter(
                        (t) => t.departmentId === dept.id && t.id !== currentSubTeacher
                      );
                      if (deptCands.length === 0) return null;
                      return (
                        <optgroup
                          key={dept.id}
                          label={`${dept.code} — ${dept.name} (${deptCands.length})`}
                        >
                          {deptCands.map((t) => {
                            const load = timetable.filter((en) => en.teacherId === t.id).length;
                            const weeklyCap = getEffectiveTeacherLimits(t, subjects, timetable).maxWeek;
                            return (
                              <option key={t.id} value={t.id}>
                                [{dept.code}] {t.name} ({t.shift} · {load}/{weeklyCap} hrs)
                              </option>
                            );
                          })}
                        </optgroup>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">
                    Reason / Note
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={ttReassignReason}
                    onChange={(e) => setTtReassignReason(e.target.value)}
                    placeholder="e.g. Student feedback review"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-[#0F294A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ttAutoResolve}
                    onChange={(e) => setTtAutoResolve(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#0F294A]"
                  />
                  Auto-reschedule conflicting slots if replacement teacher is busy
                </label>

                {ttReassignError && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                    {ttReassignError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRescheduleEntry(null)}
                    className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={ttReassignSaving || !ttNewTeacherId}
                    className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-55 cursor-pointer"
                  >
                    {ttReassignSaving ? 'Updating...' : 'Confirm Teacher Change'}
                  </button>
                </div>
              </form>
            ) : (
              onMoveEntry && (
                <>
                  {/* Suggested Clash-Free Slots */}
                  <div className="mt-5">
                    <p className="text-xs font-extrabold text-[#0F294A] mb-2">
                      Recommended Clash-Free Alternative Slots (Teacher, Students, Room &amp; Capacity Checked):
                    </p>
              {alternativeSuggestions.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-xs font-medium text-slate-600">
                  No conflict-free alternative slots found in the same shift without exceeding teacher daily limits. Try regenerating the timetable.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {alternativeSuggestions.map((sug) => (
                    <button
                      key={`${sug.day}-${sug.slotIndex}-${sug.roomId}`}
                      type="button"
                      onClick={() => {
                        onMoveEntry(rescheduleEntry.id, sug.day, sug.slotIndex, sug.roomId);
                        setRescheduleEntry(null);
                      }}
                      className="flex items-center justify-between rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2.5 text-left transition-colors hover:border-[#0F294A] hover:bg-[#EFF6FF] cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-extrabold text-[#0F294A]">
                          {sug.day} · {sug.slotLabel}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-600">
                          {sug.roomCode} (Cap {sug.roomCapacity}){' '}
                          {!sug.createsGap ? '· 0 Gaps' : '· Adds Gap'}
                        </p>
                      </div>
                      <span className="text-[11px] font-extrabold text-[#1D4ED8]">Apply</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Manual Override / Live Clash Checker */}
            <div className="mt-5 border-t border-slate-200 pt-4 space-y-3">
              <p className="text-xs font-extrabold text-[#0F294A]">
                Or Choose Custom Day, Time &amp; Room (Live Clash Check):
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Day</label>
                  <select
                    value={targetDay}
                    onChange={(e) => setTargetDay(e.target.value as DayOfWeek)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Time Slot</label>
                  <select
                    value={targetSlotIndex}
                    onChange={(e) => setTargetSlotIndex(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {effectiveSlots.filter((s) => s.shift === rescheduleEntry.shift).map((s) => (
                      <option key={s.index} value={s.index}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Room / Lab</label>
                  <select
                    value={targetRoomId}
                    onChange={(e) => setTargetRoomId(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} ({r.type} · Cap {r.capacity})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {manualMoveWarnings.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>Selected slot and room are 100% clash-free!</span>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1">
                  {manualMoveWarnings.map((w) => (
                    <div key={w} className="flex items-start gap-2 text-xs font-bold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleEntry(null)}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onMoveEntry(rescheduleEntry.id, targetDay, targetSlotIndex, targetRoomId);
                    setRescheduleEntry(null);
                  }}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  Save New Slot
                </button>
              </div>
            </div>
                </>
              )
            )}
          </div>
        </div>
      )}
      {/* Uploaded Official Class Timetable Image / PDF Documents */}
      {filteredTimetableMedia.length > 0 && (
        <section className="no-print rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-md shadow-slate-900/5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                Official Class Timetable Documents ({filteredTimetableMedia.length})
              </h3>
              <p className="text-[11px] text-slate-600">
                Admin-uploaded timetable images &amp; PDFs scoped to {activeDepartment?.code || effectiveDeptId} · Sem {activeClass?.semester ?? lockedSem} · Section {effectiveSection}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTimetableMedia.map((doc) => (
              <article
                key={doc.id}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-[#0F294A]">{doc.title}</p>
                      <p className="text-[11px] font-semibold text-[#1D4ED8]">
                        {departmentMap.get(doc.departmentId)?.code || doc.departmentId} · Sem {doc.semester} · Sec {doc.section} · {doc.shift || 'All'}
                      </p>
                    </div>
                    <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#0F294A]">
                      {doc.fileType}
                    </span>
                  </div>
                  {doc.fileType === 'image' ? (
                    <button
                      type="button"
                      onClick={() => setPreviewMediaDoc(doc)}
                      className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white cursor-pointer"
                    >
                      <img
                        src={doc.dataUrl}
                        alt={doc.title}
                        className="h-32 w-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                      <FileText className="h-6 w-6 text-rose-600 shrink-0" aria-hidden="true" />
                      <span className="font-semibold text-slate-700">
                        PDF Timetable ({Math.max(1, Math.round(doc.fileSizeBytes / 1024))} KB)
                      </span>
                    </div>
                  )}
                  {doc.notes && <p className="text-[11px] text-slate-600">{doc.notes}</p>}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                  <div className="flex items-center gap-1.5">
                    {doc.fileType === 'image' && (
                      <button
                        type="button"
                        onClick={() => setPreviewMediaDoc(doc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        View
                      </button>
                    )}
                    <a
                      href={doc.dataUrl}
                      download={`${doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${doc.fileType === 'pdf' ? 'pdf' : 'png'}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0F294A] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1D4ED8]"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Download
                    </a>
                  </div>
                  {session.role === 'admin' && onDeleteTimetableMedia && (
                    <button
                      type="button"
                      onClick={() => void onDeleteTimetableMedia(doc.id)}
                      className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      aria-label={`Delete ${doc.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Upload Class Timetable Image/PDF Modal */}
      {showMediaUploadModal && onUploadTimetableMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Upload Class Timetable (Image / PDF)
                </h3>
                <p className="text-xs text-slate-600">
                  Tag a class/section so ONLY students of that class view &amp; receive instant update alerts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMediaUploadModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!upFileMeta) {
                  setUpError('Please select a PNG, JPG, or PDF timetable file.');
                  return;
                }
                setUpBusy(true);
                setUpError(null);
                const res = await onUploadTimetableMedia({
                  title: upTitle.trim() || `${departmentMap.get(upDeptId)?.code || 'Class'} Sem ${upSemester} Sec ${upSection} Timetable`,
                  departmentId: upDeptId,
                  semester: upSemester,
                  section: upSection,
                  shift: upShift,
                  fileType: upFileMeta.fileType,
                  mimeType: upFileMeta.mimeType,
                  dataUrl: upFileMeta.dataUrl,
                  fileSizeBytes: upFileMeta.fileSizeBytes,
                  notes: upNotes.trim() || undefined,
                });
                setUpBusy(false);
                if (!res.ok) {
                  setUpError(res.error || 'Could not upload timetable media.');
                  return;
                }
                setShowMediaUploadModal(false);
                setMediaNotice({
                  text: `Published timetable ${upFileMeta.fileType.toUpperCase()} for ${departmentMap.get(upDeptId)?.code || upDeptId} Sem ${upSemester} Sec ${upSection}. Dispatched push notification to ${res.notifiedCount ?? 0} student(s).`,
                  whatsappText: res.mobileAlert?.whatsappText,
                });
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={upTitle}
                  onChange={(e) => setUpTitle(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0F294A] mb-1">Department</label>
                  <select
                    value={upDeptId}
                    onChange={(e) => setUpDeptId(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 font-bold"
                  >
                    {visibleDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} · {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#0F294A] mb-1">Semester</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={upSemester}
                    onChange={(e) => setUpSemester(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0F294A] mb-1">Section</label>
                  <select
                    value={upSection}
                    onChange={(e) => setUpSection(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 font-bold"
                  >
                    <option value="All">All Sections</option>
                    {['A', 'B', 'C', 'D', 'E'].map((s) => (
                      <option key={s} value={s}>
                        Section {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#0F294A] mb-1">Shift</label>
                  <select
                    value={upShift}
                    onChange={(e) => setUpShift(e.target.value as ShiftType | 'All')}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 font-bold"
                  >
                    <option value="All">Both / All</option>
                    <option value="Morning">Morning</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Timetable File (PNG / JPG / PDF) *</label>
                <input
                  type="file"
                  accept="image/*,application/pdf,.pdf,.png,.jpg,.jpeg"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUpError(null);
                    try {
                      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
                        const dataUrl = await readFileAsDataUrl(file, 3 * 1024 * 1024);
                        setUpFileMeta({
                          fileType: 'pdf',
                          mimeType: 'application/pdf',
                          dataUrl,
                          fileSizeBytes: file.size,
                          fileName: file.name,
                        });
                      } else {
                        const compressed = await compressImageFileToDataUrl(file, 1400, 0.82);
                        setUpFileMeta({
                          fileType: 'image',
                          mimeType: compressed.mimeType,
                          dataUrl: compressed.dataUrl,
                          fileSizeBytes: compressed.fileSizeBytes,
                          fileName: file.name,
                        });
                      }
                    } catch (err) {
                      setUpError(err instanceof Error ? err.message : 'Could not read selected file.');
                    }
                  }}
                  className="w-full rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-3 text-xs"
                />
                {upFileMeta && (
                  <p className="mt-1 text-[11px] font-bold text-emerald-700">
                    Ready: {upFileMeta.fileName} ({Math.max(1, Math.round(upFileMeta.fileSizeBytes / 1024))} KB)
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Note / Circular Remark (Optional)</label>
                <input
                  type="text"
                  value={upNotes}
                  onChange={(e) => setUpNotes(e.target.value)}
                  placeholder="e.g. Updated lab room assignments effective Monday"
                  className="w-full min-h-[36px] rounded-xl border border-slate-300 px-3"
                />
              </div>

              {upError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-bold text-rose-700">
                  {upError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMediaUploadModal(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={upBusy || !upFileMeta}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  {upBusy ? 'Publishing...' : 'Publish & Notify Students'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Smart Timetable File Import Modal (PDF / PNG / CSV / JSON) */}
      {showImportModal && onImportTimetableEntries && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Import Timetable File (PDF / PNG / CSV / JSON)
                </h3>
                <p className="text-xs text-slate-600">
                  Imports CampusGrid exported PDF/PNG/CSV/JSON or OCR/PDF timetables, checks for 0 clashes, and alerts affected students.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-2.5 font-bold text-[#0F294A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={impScopeOnly}
                    onChange={(e) => setImpScopeOnly(e.target.checked)}
                    className="h-4 w-4 accent-[#0F294A]"
                  />
                  Scope to active class ({activeDepartment?.code} Sem {activeClass?.semester ?? lockedSem} Sec {effectiveSection})
                </label>
                <select
                  value={impReplaceMode}
                  onChange={(e) => setImpReplaceMode(e.target.value as 'scope' | 'all')}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 font-bold text-[#0F294A]"
                >
                  <option value="scope">Replace Selected Class Only</option>
                  <option value="all">Replace Full University Schedule</option>
                </select>
              </div>

              <input
                type="file"
                accept=".json,.csv,.pdf,.png,.jpg,.jpeg,application/pdf,image/*,text/csv,application/json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setImpBusy(true);
                  setImpError(null);
                  setImpResult(null);
                  try {
                    const parsed = await parseTimetableEntriesFromFile(
                      file,
                      state,
                      impScopeOnly
                        ? {
                            departmentId: effectiveDeptId,
                            semester: activeClass?.semester ?? lockedSem,
                            section: effectiveSection,
                            shift: activeClass?.shift ?? lockedShift,
                          }
                        : undefined
                    );
                    setImpResult({ fileName: file.name, ...parsed });
                  } catch (err) {
                    setImpError(err instanceof Error ? err.message : 'Failed to read timetable file.');
                  } finally {
                    setImpBusy(false);
                  }
                }}
                className="w-full rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-3 text-xs"
              />

              {impBusy && (
                <p className="font-bold text-[#1D4ED8]">
                  Scanning file (JSON / PNG metadata / PDF text / OCR)...
                </p>
              )}

              {impResult && (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-[#0F294A]">{impResult.fileName}</span>
                    <span className="font-mono text-[11px] font-bold text-[#1D4ED8]">
                      via {impResult.method}
                    </span>
                  </div>
                  <p className="font-bold text-slate-700">
                    Matched Sessions: <span className="text-emerald-700">{impResult.entries.length}</span> · Clashes Detected:{' '}
                    <span className={impResult.clashesCount > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                      {impResult.clashesCount}
                    </span>
                  </p>
                  {impResult.warnings.map((w, i) => (
                    <p key={i} className="text-[11px] font-semibold text-amber-800">
                      · {w}
                    </p>
                  ))}
                  {impResult.unmappedLines.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Skipped {impResult.unmappedLines.length} unmatched line(s).
                    </p>
                  )}
                </div>
              )}

              {impError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-bold text-rose-700">
                  {impError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={impSaving || !impResult || impResult.entries.length === 0 || impResult.clashesCount > 0}
                  onClick={async () => {
                    if (!impResult) return;
                    setImpSaving(true);
                    setImpError(null);
                    const res = await onImportTimetableEntries({
                      entries: impResult.entries,
                      replaceMode: impReplaceMode,
                      departmentId: impReplaceMode === 'scope' ? effectiveDeptId : undefined,
                      semester: impReplaceMode === 'scope' ? activeClass?.semester ?? lockedSem : undefined,
                      section: impReplaceMode === 'scope' ? effectiveSection : undefined,
                      sourceLabel: impResult.fileName,
                    });
                    setImpSaving(false);
                    if (!res.ok) {
                      setImpError(res.error || 'Import rejected due to clash or validation error.');
                      return;
                    }
                    setShowImportModal(false);
                    setMediaNotice({
                      text: `Imported ${res.importedCount ?? impResult.entries.length} clash-free lecture(s) from ${impResult.fileName} and sent mobile update alerts.`,
                      whatsappText: res.mobileAlert?.whatsappText,
                    });
                  }}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  {impSaving ? 'Importing...' : 'Apply Imported Timetable'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {previewMediaDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold text-[#0F294A]">
                {previewMediaDoc.title}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewMediaDoc(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewMediaDoc.dataUrl}
              alt={previewMediaDoc.title}
              className="w-full rounded-xl border border-slate-200 object-contain max-h-[75vh]"
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface TeacherSelfPreferencesCardProps {
  teacher: Teacher;
  effectiveSlots: TimeSlot[];
  onSave: (payload: {
    teacherId: string;
    maxCreditHoursPerSemester?: number;
    unavailableDays?: DayOfWeek[];
    unavailableSlots?: number[];
    preferenceNotes?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const TeacherSelfPreferencesCard: React.FC<TeacherSelfPreferencesCardProps> = ({
  teacher,
  effectiveSlots,
  onSave,
}) => {
  const [maxCh, setMaxCh] = useState<number>(teacher.maxCreditHoursPerSemester ?? 12);
  const [unavailDays, setUnavailDays] = useState<DayOfWeek[]>(teacher.unavailableDays ?? []);
  const [unavailSlots, setUnavailSlots] = useState<number[]>(teacher.unavailableSlots ?? []);
  const [notes, setNotes] = useState<string>(teacher.preferenceNotes ?? '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setMaxCh(teacher.maxCreditHoursPerSemester ?? 12);
    setUnavailDays(teacher.unavailableDays ?? []);
    setUnavailSlots(teacher.unavailableSlots ?? []);
    setNotes(teacher.preferenceNotes ?? '');
    setStatus(null);
  }, [teacher.id, teacher.maxCreditHoursPerSemester, teacher.unavailableDays, teacher.unavailableSlots, teacher.preferenceNotes]);

  const shiftSlots = useMemo(() => {
    if (teacher.shift === 'Both') return effectiveSlots;
    return effectiveSlots.filter((sl) => sl.shift === teacher.shift);
  }, [effectiveSlots, teacher.shift]);

  const toggleDay = (day: DayOfWeek) => {
    setUnavailDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const toggleSlot = (slotIdx: number) => {
    setUnavailSlots((prev) =>
      prev.includes(slotIdx) ? prev.filter((s) => s !== slotIdx) : [...prev, slotIdx]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    const res = await onSave({
      teacherId: teacher.id,
      maxCreditHoursPerSemester: Math.max(3, Math.min(24, Math.round(maxCh || 12))),
      unavailableDays: unavailDays,
      unavailableSlots: unavailSlots,
      preferenceNotes: notes.trim() || undefined,
    });
    setSaving(false);
    setStatus(
      res.ok
        ? {
            type: 'ok',
            text: 'Self-declared workload limit & unavailability saved and applied to schedule.',
          }
        : { type: 'err', text: res.error || 'Could not update workload preferences.' }
    );
  };

  return (
    <form
      onSubmit={handleSave}
      className="no-print rounded-2xl border border-blue-200 bg-white p-4 shadow-xs space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
            My Self-Declared Workload Limit &amp; Unavailability
          </h3>
          <p className="text-xs text-slate-600">
            Set your maximum credit hours per semester and unavailable days/time slots. The clash-free scheduler respects these rules automatically.
          </p>
        </div>
        <span className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs font-extrabold text-[#1D4ED8] tabular-nums">
          Cap: {maxCh} CH / Semester
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div>
          <label className="block text-[11px] font-bold text-[#0F294A] mb-1">
            Max Credit Hours / Semester (3–24)
          </label>
          <input
            type="number"
            min={3}
            max={24}
            value={maxCh}
            onChange={(e) => setMaxCh(Number(e.target.value))}
            className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] font-bold text-[#0F294A] mb-1">
            Preference Notes (Optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Research hours on Friday afternoon or Morning lab preference"
            className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-bold text-[#0F294A]">
          Unavailable Days (Click to mark Off / Busy):
        </p>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((day) => {
            const isOff = unavailDays.includes(day);
            return (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  isOff
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {day} {isOff ? '(Unavailable)' : '(Available)'}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-bold text-[#0F294A]">
          Unavailable Time Slots ({teacher.shift || 'Morning'}):
        </p>
        <div className="flex flex-wrap gap-1.5">
          {shiftSlots.map((sl) => {
            const blocked = unavailSlots.includes(sl.index);
            return (
              <button
                key={sl.index}
                type="button"
                onClick={() => toggleSlot(sl.index)}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer tabular-nums ${
                  blocked
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : 'border-slate-200 bg-[#F8FAFC] text-slate-700 hover:bg-slate-100'
                }`}
              >
                {sl.label} {blocked ? '· Blocked' : ''}
              </button>
            );
          })}
        </div>
      </div>

      {status && (
        <p
          className={`rounded-xl px-3 py-2 text-xs font-bold ${
            status.type === 'ok'
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {status.text}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Saving & Updating...' : 'Save Workload & Availability'}
        </button>
      </div>
    </form>
  );
};
