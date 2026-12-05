import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Settings,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { getEffectiveTimeSlots } from '../types/timetable';
import type {
  AppState,
  AuthSession,
  FeedbackWindowConfig,
  TeacherFeedbackEntry,
  TeacherRatingSummary,
} from '../types/timetable';
import { isTeacherAvailableAt } from '../utils/scheduler';

interface TeacherFeedbackTabProps {
  state: AppState;
  session: AuthSession;
  feedbackList: TeacherFeedbackEntry[];
  summaries: TeacherRatingSummary[];
  isLoading: boolean;
  onRefresh: () => void;
  onSubmitFeedback: (payload: {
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
  onDeleteFeedback?: (feedbackId: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateFeedbackWindow?: (
    input: Partial<FeedbackWindowConfig>
  ) => Promise<{ ok: boolean; error?: string }>;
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
}

export const TeacherFeedbackTab: React.FC<TeacherFeedbackTabProps> = ({
  state,
  session,
  feedbackList,
  summaries,
  isLoading,
  onRefresh,
  onSubmitFeedback,
  onDeleteFeedback,
  onUpdateFeedbackWindow,
  onReassignClassTeacher,
}) => {
  const { departments, teachers, subjects, timetable } = state;
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);
  const classes = state.classes ?? [];
  const isStudent = session.role === 'student';
  const isTeacher = session.role === 'teacher';
  const isAdmin = session.role === 'admin';
  const isSuperAdmin =
    isAdmin && (session.rbacRole === 'SUPER_ADMIN' || Boolean(session.isRegistrar));

  const allowedDeptSet = useMemo(() => {
    if (!isAdmin || isSuperAdmin) return null;
    const ids =
      session.allowedDepartmentIds && session.allowedDepartmentIds.length > 0
        ? session.allowedDepartmentIds
        : session.departmentId
        ? [session.departmentId]
        : [];
    return new Set(ids);
  }, [isAdmin, isSuperAdmin, session.allowedDepartmentIds, session.departmentId]);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const slotMap = useMemo(() => new Map(effectiveSlots.map((s) => [s.index, s])), [effectiveSlots]);
  const summaryMap = useMemo(
    () => new Map(summaries.map((s) => [s.teacherId, s])),
    [summaries]
  );

  const feedbackWindow: FeedbackWindowConfig = useMemo(
    () =>
      state.feedbackWindow || {
        isOpen: true,
        title: 'Faculty Teaching Evaluation',
        academicTerm: state.academicTerm || 'Fall 2026',
        startsAt: new Date(Date.now() - 86400000).toISOString(),
        endsAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      },
    [state.feedbackWindow, state.academicTerm]
  );

  // Live 1-second ticking countdown timer
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const windowStartMs = Date.parse(feedbackWindow.startsAt);
  const windowEndMs = Date.parse(feedbackWindow.endsAt);
  const isWithinTimeRange =
    !Number.isNaN(windowStartMs) &&
    !Number.isNaN(windowEndMs) &&
    nowMs >= windowStartMs &&
    nowMs <= windowEndMs;
  const isWindowActive = Boolean(feedbackWindow.isOpen) && isWithinTimeRange;
  const remainingMs = Math.max(0, (Number.isNaN(windowEndMs) ? nowMs : windowEndMs) - nowMs);
  const remDays = Math.floor(remainingMs / 86400000);
  const remHours = Math.floor((remainingMs % 86400000) / 3600000);
  const remMins = Math.floor((remainingMs % 3600000) / 60000);
  const remSecs = Math.floor((remainingMs % 60000) / 1000);

  // Admin Feedback Window Settings state
  const [showWindowConfig, setShowWindowConfig] = useState(false);
  const [winOpen, setWinOpen] = useState(feedbackWindow.isOpen);
  const [winTitle, setWinTitle] = useState(feedbackWindow.title);
  const [winTerm, setWinTerm] = useState(feedbackWindow.academicTerm);
  const [winStartsAt, setWinStartsAt] = useState(feedbackWindow.startsAt.slice(0, 16));
  const [winEndsAt, setWinEndsAt] = useState(feedbackWindow.endsAt.slice(0, 16));
  const [savingWindow, setSavingWindow] = useState(false);
  const [windowStatusMsg, setWindowStatusMsg] = useState<string | null>(null);

  const [filterDeptId, setFilterDeptId] = useState<string>(
    isStudent && session.departmentId ? session.departmentId : 'all'
  );
  const [hasManuallyChangedDeptFilter, setHasManuallyChangedDeptFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState<string>(
    isTeacher && session.teacherId ? session.teacherId : 'all'
  );

  // Student Submission Form State
  const [formTeacherId, setFormTeacherId] = useState<string>(teachers[0]?.id || '');
  const [formSubjectId, setFormSubjectId] = useState<string>('');
  const [rating, setRating] = useState<number>(5);
  const [clarityRating, setClarityRating] = useState<number>(5);
  const [punctualityRating, setPunctualityRating] = useState<number>(5);
  const [semester, setSemester] = useState<string>(String(session.semester || 1));
  const [section, setSection] = useState<string>(session.section || 'A');
  const [isAnonymous, setIsAnonymous] = useState<boolean>(true);
  const [studentName, setStudentName] = useState<string>(session.studentName || '');
  const [studentRollNumber, setStudentRollNumber] = useState<string>(session.rollNumber || '');
  const [comment, setComment] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitStatus, setSubmitStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Moderation confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Admin Teacher Reassignment Modal State
  const [reassignTeacher, setReassignTeacher] = useState<TeacherRatingSummary | null>(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [replacementTeacherId, setReplacementTeacherId] = useState<string>('');
  const [reassignReason, setReassignReason] = useState<string>('');
  const [autoResolveClashes, setAutoResolveClashes] = useState<boolean>(true);
  const [reassigning, setReassigning] = useState<boolean>(false);
  const [reassignError, setReassignError] = useState<string | null>(null);
  const [reassignBanner, setReassignBanner] = useState<string | null>(null);

  const studentAccount = useMemo(() => {
    if (!isStudent) return undefined;
    const roll = (session.rollNumber || studentRollNumber || '').trim().toLowerCase();
    return (state.students ?? []).find(
      (s) =>
        (session.studentId && s.id === session.studentId) ||
        (roll && s.rollNumber.toLowerCase() === roll)
    );
  }, [isStudent, state.students, session.studentId, session.rollNumber, studentRollNumber]);

  const studentOwnDeptId = useMemo(
    () => (isStudent ? studentAccount?.departmentId || session.departmentId || '' : ''),
    [isStudent, studentAccount?.departmentId, session.departmentId]
  );

  useEffect(() => {
    if (!isStudent || hasManuallyChangedDeptFilter) return;
    if (studentOwnDeptId && departments.some((d) => d.id === studentOwnDeptId)) {
      setFilterDeptId(studentOwnDeptId);
    } else if (!studentOwnDeptId) {
      setFilterDeptId('all');
    }
  }, [isStudent, hasManuallyChangedDeptFilter, studentOwnDeptId, departments]);

  const studentCourseReg = useMemo(() => {
    if (!studentAccount) return undefined;
    return (state.courseRegistrations ?? []).find((r) => r.studentId === studentAccount.id);
  }, [state.courseRegistrations, studentAccount]);

  const enrolledClassSubjects = useMemo(() => {
    if (!isStudent) return subjects;
    const registeredIds = new Set((studentCourseReg?.courses ?? []).map((c) => c.subjectId));
    const targetDeptId = studentAccount?.departmentId || session.departmentId;
    const targetSem = studentAccount?.semester ?? session.semester;
    const targetSec = (studentAccount?.section || session.section || '').trim();
    const targetSectionId = studentAccount?.sectionId;
    const targetClassId = studentAccount?.classId || session.classId;

    const strict = subjects.filter((s) => {
      if (registeredIds.has(s.id)) return true;
      if (targetSectionId && s.sectionId === targetSectionId) return true;
      if (targetClassId && s.classId === targetClassId && (!targetSec || (s.section || 'A') === targetSec)) {
        return true;
      }
      if (targetDeptId && targetSem && s.departmentId === targetDeptId && s.semester === targetSem) {
        return !targetSec || (s.section || 'A') === targetSec;
      }
      return false;
    });
    if (strict.length > 0) return strict;
    if (targetDeptId && targetSem) {
      return subjects.filter((s) => s.departmentId === targetDeptId && s.semester === targetSem);
    }
    return strict;
  }, [isStudent, subjects, studentCourseReg, studentAccount, session.departmentId, session.semester, session.section, session.classId]);

  const formEligibleTeachers = useMemo(() => {
    if (!isStudent) return teachers;
    const ids = new Set(enrolledClassSubjects.map((s) => s.teacherId).filter(Boolean));
    if (ids.size > 0) {
      return teachers.filter((t) => ids.has(t.id));
    }
    if (studentAccount) return [];
    return teachers;
  }, [isStudent, teachers, enrolledClassSubjects, studentAccount]);

  const activeFormTeacherId = useMemo(() => {
    if (formEligibleTeachers.some((t) => t.id === formTeacherId)) return formTeacherId;
    return formEligibleTeachers[0]?.id || '';
  }, [formEligibleTeachers, formTeacherId]);

  const subjectsForFormTeacher = useMemo(() => {
    const base = isStudent && enrolledClassSubjects.length > 0 ? enrolledClassSubjects : subjects;
    return base.filter((s) => s.teacherId === activeFormTeacherId);
  }, [isStudent, enrolledClassSubjects, subjects, activeFormTeacherId]);

  const scopedSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summaries.filter((sum) => {
      if (isTeacher && session.teacherId && sum.teacherId !== session.teacherId) return false;
      if (allowedDeptSet && !allowedDeptSet.has(sum.departmentId)) return false;
      if (filterDeptId !== 'all' && sum.departmentId !== filterDeptId) return false;
      if (!q) return true;
      return (
        sum.teacherName.toLowerCase().includes(q) ||
        sum.employeeCode.toLowerCase().includes(q) ||
        (deptMap.get(sum.departmentId)?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [summaries, isTeacher, session.teacherId, allowedDeptSet, filterDeptId, searchQuery, deptMap]);

  const filteredFeedback = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return feedbackList.filter((item) => {
      if (isTeacher && session.teacherId && item.teacherId !== session.teacherId) return false;
      if (allowedDeptSet && !allowedDeptSet.has(item.departmentId)) return false;
      if (filterDeptId !== 'all' && item.departmentId !== filterDeptId) return false;
      if (selectedTeacherFilter !== 'all' && item.teacherId !== selectedTeacherFilter) return false;
      if (!q) return true;
      return (
        item.teacherName.toLowerCase().includes(q) ||
        item.comment.toLowerCase().includes(q) ||
        (item.subjectCode?.toLowerCase().includes(q) ?? false) ||
        (item.subjectName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [
    feedbackList,
    isTeacher,
    session.teacherId,
    allowedDeptSet,
    filterDeptId,
    selectedTeacherFilter,
    searchQuery,
  ]);

  const myTeacherSummary = useMemo(() => {
    if (!isTeacher || !session.teacherId) return undefined;
    return summaries.find((s) => s.teacherId === session.teacherId);
  }, [isTeacher, session.teacherId, summaries]);

  const lowRatedTeachers = useMemo(
    () =>
      scopedSummaries.filter(
        (sum) => sum.reviewCount > 0 && sum.avgRating < 3.5
      ),
    [scopedSummaries]
  );

  const subjectsByTeacher = useMemo(() => {
    const map = new Map<string, typeof subjects>();
    for (const s of subjects) {
      const arr = map.get(s.teacherId) || [];
      arr.push(s);
      map.set(s.teacherId, arr);
    }
    return map;
  }, [subjects]);

  const reassignTeacherSubjects = useMemo(() => {
    if (!reassignTeacher) return [];
    return subjects.filter((s) => s.teacherId === reassignTeacher.teacherId);
  }, [reassignTeacher, subjects]);

  const activeReassignSubject = useMemo(
    () =>
      reassignTeacherSubjects.find((s) => s.id === selectedSubjectId) ||
      reassignTeacherSubjects[0],
    [reassignTeacherSubjects, selectedSubjectId]
  );

  const activeSubjectEntries = useMemo(() => {
    if (!activeReassignSubject) return [];
    return timetable.filter((e) => e.subjectId === activeReassignSubject.id);
  }, [timetable, activeReassignSubject]);

  const replacementCandidates = useMemo(() => {
    if (!activeReassignSubject) return [];
    return teachers
      .filter((t) => t.id !== activeReassignSubject.teacherId)
      .map((t) => {
        const weeklyLoad = timetable.filter((e) => e.teacherId === t.id).length;
        const weeklyCap = t.maxLecturesPerWeek ?? (t.shift === 'Both' ? 16 : 12);
        let conflictCount = 0;
        for (const entry of activeSubjectEntries) {
          const slotClash = timetable.some(
            (other) =>
              other.id !== entry.id &&
              other.teacherId === t.id &&
              other.day === entry.day &&
              other.slotIndex === entry.slotIndex
          );
          const available = isTeacherAvailableAt(
            t,
            entry.day,
            entry.slotIndex,
            entry.shift,
            effectiveSlots
          );
          if (slotClash || !available) conflictCount++;
        }
        const candSummary = summaryMap.get(t.id);
        const sameDept =
          t.departmentId === activeReassignSubject.departmentId ||
          t.departmentId === activeReassignSubject.parentDepartmentId;
        return {
          teacher: t,
          sameDept,
          weeklyLoad,
          weeklyCap,
          conflictCount,
          avgRating: candSummary?.reviewCount ? candSummary.avgRating : null,
          reviewCount: candSummary?.reviewCount || 0,
        };
      })
      .sort(
        (a, b) =>
          (a.sameDept !== b.sameDept ? (a.sameDept ? -1 : 1) : 0) ||
          a.conflictCount - b.conflictCount ||
          (b.avgRating ?? 0) - (a.avgRating ?? 0) ||
          a.weeklyLoad - b.weeklyLoad
      );
  }, [activeReassignSubject, teachers, timetable, activeSubjectEntries, summaryMap]);

  const activeReplacementId = useMemo(() => {
    if (replacementCandidates.some((c) => c.teacher.id === replacementTeacherId)) {
      return replacementTeacherId;
    }
    return replacementCandidates[0]?.teacher.id || '';
  }, [replacementCandidates, replacementTeacherId]);

  const selectedCandidateMeta = useMemo(
    () => replacementCandidates.find((c) => c.teacher.id === activeReplacementId),
    [replacementCandidates, activeReplacementId]
  );

  const openReassignModal = (summary: TeacherRatingSummary) => {
    const teacherClasses = subjects.filter((s) => s.teacherId === summary.teacherId);
    const firstSub = teacherClasses[0];
    setReassignTeacher(summary);
    setSelectedSubjectId(firstSub?.id || '');
    setReplacementTeacherId('');
    setReassignReason(
      summary.reviewCount > 0 && summary.avgRating < 3.5
        ? `Low student feedback (${summary.avgRating.toFixed(1)}/5.0 across ${summary.reviewCount} review(s))`
        : 'Department Admin manual teacher change for class'
    );
    setAutoResolveClashes(true);
    setReassignError(null);
  };

  const handleConfirmReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onReassignClassTeacher || !activeReassignSubject || !activeReplacementId) return;
    setReassignError(null);
    setReassigning(true);
    const res = await onReassignClassTeacher(
      activeReassignSubject.id,
      activeReplacementId,
      reassignReason.trim() || 'Manual class teacher reassignment',
      autoResolveClashes
    );
    setReassigning(false);
    if (!res.ok) {
      setReassignError(res.error || 'Could not reassign teacher for this class.');
      return;
    }
    const chosenName =
      replacementCandidates.find((c) => c.teacher.id === activeReplacementId)?.teacher.name ||
      'replacement teacher';
    const slotsMsg = res.updatedEntriesCount
      ? `${res.updatedEntriesCount} timetable slot(s) updated`
      : 'Course assignment updated';
    const autoMsg = res.rescheduledCount
      ? ` (${res.rescheduledCount} conflicting slot(s) auto-rescheduled)`
      : '';
    setReassignBanner(
      `Changed teacher for ${activeReassignSubject.code} ${activeReassignSubject.name} (Sem ${activeReassignSubject.semester} Sec ${activeReassignSubject.section || 'A'}) to ${chosenName} — ${slotsMsg}${autoMsg}.`
    );
    setReassignTeacher(null);
  };

  const resolvedStudentIdentity = (
    session.studentId ||
    session.rollNumber ||
    studentRollNumber
  )
    .trim()
    .toUpperCase();

  const alreadyReviewedSelection = useMemo(() => {
    if (!resolvedStudentIdentity || !activeFormTeacherId) return false;
    const termVal = (feedbackWindow.academicTerm || state.academicTerm || 'Fall 2026')
      .trim()
      .toLowerCase();
    return feedbackList.some((fb) => {
      const fbId = (fb.submittedByStudentId || fb.studentRollNumber || '').trim().toUpperCase();
      if (!fbId || fbId !== resolvedStudentIdentity) return false;
      if (fb.teacherId !== activeFormTeacherId) return false;
      const fbTerm = (fb.academicTerm || state.academicTerm || 'Fall 2026').trim().toLowerCase();
      return fbTerm === termVal;
    });
  }, [
    feedbackList,
    resolvedStudentIdentity,
    activeFormTeacherId,
    feedbackWindow.academicTerm,
    state.academicTerm,
  ]);

  const handleSaveWindowConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateFeedbackWindow) return;
    setSavingWindow(true);
    setWindowStatusMsg(null);
    const res = await onUpdateFeedbackWindow({
      isOpen: winOpen,
      title: winTitle.trim() || 'Faculty Evaluation',
      academicTerm: winTerm.trim() || state.academicTerm || 'Fall 2026',
      startsAt: new Date(winStartsAt).toISOString(),
      endsAt: new Date(winEndsAt).toISOString(),
    });
    setSavingWindow(false);
    if (!res.ok) {
      setWindowStatusMsg(res.error || 'Could not update feedback window.');
      return;
    }
    setWindowStatusMsg('Feedback timer window saved.');
    setShowWindowConfig(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFormTeacherId || !isWindowActive || alreadyReviewedSelection) return;
    const rollToSend = (session.rollNumber || studentRollNumber).trim();
    const idToSend = (session.studentId || rollToSend).trim();
    if (!idToSend) {
      setSubmitStatus({
        type: 'err',
        text: 'Please enter your Student Roll Number to verify your single-submission eligibility.',
      });
      return;
    }
    setSubmitStatus(null);
    setSubmitting(true);
    const res = await onSubmitFeedback({
      teacherId: activeFormTeacherId,
      subjectId: formSubjectId || undefined,
      rating,
      clarityRating,
      punctualityRating,
      comment: comment.trim(),
      studentName: isAnonymous ? undefined : (session.studentName || studentName).trim() || undefined,
      studentRollNumber: rollToSend || undefined,
      submittedByStudentId: idToSend,
      academicTerm: feedbackWindow.academicTerm,
      isAnonymous,
      semester: Number(semester) || session.semester || undefined,
      section: (session.section || section).trim() || undefined,
    });
    setSubmitting(false);

    if (!res.ok) {
      setSubmitStatus({ type: 'err', text: res.error || 'Could not submit feedback.' });
      return;
    }

    setComment('');
    setSubmitStatus({
      type: 'ok',
      text: 'Your teacher feedback has been recorded (1 review per teacher/course/semester enforced).',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <span>
                {isTeacher
                  ? 'Faculty Evaluation Summary'
                  : isAdmin
                  ? 'Faculty Quality Assurance & Moderation'
                  : 'Student Voice · Faculty Teaching Reviews'}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
              {isTeacher
                ? 'My Student Feedback & Ratings'
                : 'Student Feedback on Teachers'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isTeacher
                ? 'Review anonymous and attributed ratings submitted by students across your assigned courses.'
                : isAdmin
                ? 'Inspect faculty teaching clarity, punctuality, and student sentiment across departments.'
                : 'Share constructive teaching feedback for any faculty member and browse verified department rating summaries.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
            {isAdmin && onUpdateFeedbackWindow && (
              <button
                type="button"
                onClick={() => {
                  setWinOpen(feedbackWindow.isOpen);
                  setWinTitle(feedbackWindow.title);
                  setWinTerm(feedbackWindow.academicTerm);
                  setWinStartsAt(feedbackWindow.startsAt.slice(0, 16));
                  setWinEndsAt(feedbackWindow.endsAt.slice(0, 16));
                  setShowWindowConfig((v) => !v);
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-blue-100 cursor-pointer whitespace-nowrap"
              >
                <Settings className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                Feedback Timer Settings
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-slate-100 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh Reviews
            </button>
          </div>
        </div>

        {/* Live Time-Bound Feedback Window Countdown Bar */}
        <div
          className={`mt-4 flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
            isWindowActive
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-rose-200 bg-rose-50/70'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {isWindowActive ? (
              <Clock className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
            ) : (
              <Lock className="h-4 w-4 shrink-0 text-rose-700 mt-0.5" aria-hidden="true" />
            )}
            <div className="text-xs">
              <p className={`font-extrabold ${isWindowActive ? 'text-emerald-900' : 'text-rose-900'}`}>
                {feedbackWindow.title} ({feedbackWindow.academicTerm}) ·{' '}
                {isWindowActive ? 'Feedback Window Open' : 'Feedback Window Closed / Expired'}
              </p>
              <p className="mt-0.5 text-slate-600">
                Strict database rule: 1 review per student per teacher per semester/course while timer is active.
              </p>
            </div>
          </div>

          <div className="font-mono text-xs font-extrabold tabular-nums text-[#0F294A] bg-white border border-slate-200 rounded-lg px-3 py-1.5 self-start sm:self-auto whitespace-nowrap">
            {isWindowActive
              ? `Closes in ${remDays}d ${String(remHours).padStart(2, '0')}h ${String(remMins).padStart(2, '0')}m ${String(remSecs).padStart(2, '0')}s`
              : '00d 00h 00m 00s · Locked'}
          </div>
        </div>

        {showWindowConfig && isAdmin && onUpdateFeedbackWindow && (
          <form
            onSubmit={handleSaveWindowConfig}
            className="mt-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Title</label>
                <input
                  type="text"
                  value={winTitle}
                  onChange={(e) => setWinTitle(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Academic Term</label>
                <input
                  type="text"
                  value={winTerm}
                  onChange={(e) => setWinTerm(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Starts At</label>
                <input
                  type="datetime-local"
                  value={winStartsAt}
                  onChange={(e) => setWinStartsAt(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#0F172A] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Ends At (Deadline)</label>
                <input
                  type="datetime-local"
                  value={winEndsAt}
                  onChange={(e) => setWinEndsAt(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#0F172A] tabular-nums"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs font-bold text-[#0F294A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={winOpen}
                  onChange={(e) => setWinOpen(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0F294A]"
                />
                Evaluation Window Active
              </label>
              <div className="flex items-center gap-2">
                {windowStatusMsg && (
                  <span className="text-xs font-bold text-[#1D4ED8]">{windowStatusMsg}</span>
                )}
                <button
                  type="submit"
                  disabled={savingWindow}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                >
                  {savingWindow ? 'Saving...' : 'Save Feedback Window'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Teacher Personal Summary Row */}
        {isTeacher && myTeacherSummary && (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-slate-200 pt-4">
            <div className="rounded-xl bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-semibold text-slate-500">Overall Rating</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
                {myTeacherSummary.avgRating.toFixed(1)}{' '}
                <span className="text-sm text-[#D97706]">/ 5.0</span>
              </p>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-semibold text-slate-500">Lecture Clarity</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
                {myTeacherSummary.avgClarity.toFixed(1)}
              </p>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-semibold text-slate-500">Punctuality</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
                {myTeacherSummary.avgPunctuality.toFixed(1)}
              </p>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-semibold text-slate-500">Total Reviews</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700 tabular-nums">
                {myTeacherSummary.reviewCount}
              </p>
            </div>
          </div>
        )}
      </section>

      {reassignBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-xs font-bold text-emerald-900 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{reassignBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setReassignBanner(null)}
            className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Low Student Feedback Action Banner (Department Admin / Super Admin) */}
      {isAdmin && lowRatedTeachers.length > 0 && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 sm:p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-display text-sm font-extrabold text-rose-900">
                  Low Student Feedback Alert ({lowRatedTeachers.length} Faculty Below 3.5 ★)
                </h3>
                <p className="mt-0.5 text-xs font-medium text-rose-800">
                  Department Admins can manually reassign any affected class to another department teacher with live clash checking.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {lowRatedTeachers.map((low) => {
              const clsCount = (subjectsByTeacher.get(low.teacherId) || []).length;
              return (
                <div
                  key={low.teacherId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-[#0F294A]">
                      {low.teacherName}{' '}
                      <span className="font-mono text-[11px] font-bold text-slate-500">
                        ({deptMap.get(low.departmentId)?.code})
                      </span>
                    </p>
                    <p className="text-[11px] font-bold text-rose-700 tabular-nums">
                      {low.avgRating.toFixed(1)} ★ avg · {low.reviewCount} review(s) · {clsCount} class(es)
                    </p>
                  </div>
                  {onReassignClassTeacher && clsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => openReassignModal(low)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F294A] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                    >
                      <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                      Change Teacher
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className={`grid grid-cols-1 gap-6 ${isStudent ? 'lg:grid-cols-12' : ''}`}>
        {/* Student Submission Form */}
        {isStudent && (
          <section className="lg:col-span-5 rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5 h-fit">
            <h3 className="font-display text-base font-extrabold text-[#0F294A]">
              Submit Teacher Feedback
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Your review helps improve course delivery across departments.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="fb-teacher"
                  className="block text-xs font-bold text-[#0F294A] mb-1"
                >
                  Faculty Member (Your Class / Courses Only)
                </label>
                <select
                  id="fb-teacher"
                  value={activeFormTeacherId}
                  onChange={(e) => {
                    setFormTeacherId(e.target.value);
                    setFormSubjectId('');
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                >
                  {formEligibleTeachers.length === 0 ? (
                    <option value="">No assigned class teachers found yet</option>
                  ) : (
                    formEligibleTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({deptMap.get(t.departmentId)?.code})
                      </option>
                    ))
                  )}
                </select>
                <p className="mt-1 text-[11px] font-medium text-slate-500">
                  Restricted strictly to teachers assigned to your enrolled class &amp; registered subjects.
                </p>
              </div>

              <div>
                <label
                  htmlFor="fb-subject"
                  className="block text-xs font-bold text-[#0F294A] mb-1"
                >
                  Course / Subject (Optional)
                </label>
                <select
                  id="fb-subject"
                  value={formSubjectId}
                  onChange={(e) => setFormSubjectId(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="">General Faculty Evaluation</option>
                  {subjectsForFormTeacher.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name} (Sem {s.semester})
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F294A]">Overall Star Rating</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        aria-label={`Rate ${star} out of 5`}
                        className="rounded-md p-1 hover:bg-amber-50 cursor-pointer"
                      >
                        <Star
                          className={`h-5 w-5 ${
                            star <= rating
                              ? 'fill-[#D97706] text-[#D97706]'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="fb-clarity"
                      className="block text-[11px] font-bold text-slate-600 mb-1"
                    >
                      Lecture Clarity
                    </label>
                    <select
                      id="fb-clarity"
                      value={clarityRating}
                      onChange={(e) => setClarityRating(Number(e.target.value))}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} / 5
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="fb-punctuality"
                      className="block text-[11px] font-bold text-slate-600 mb-1"
                    >
                      Punctuality
                    </label>
                    <select
                      id="fb-punctuality"
                      value={punctualityRating}
                      onChange={(e) => setPunctualityRating(Number(e.target.value))}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} / 5
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="fb-sem"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    Semester
                  </label>
                  <select
                    id="fb-sem"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A]"
                  >
                    {Array.from({ length: state.semestersCount || 8 }, (_, i) => i + 1).map((s) => (
                      <option key={s} value={String(s)}>
                        Semester {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fb-sec"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    Section
                  </label>
                  <input
                    id="fb-sec"
                    type="text"
                    maxLength={10}
                    value={section}
                    onChange={(e) => setSection(e.target.value.toUpperCase())}
                    placeholder="A"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="fb-comment"
                  className="block text-xs font-bold text-[#0F294A] mb-1"
                >
                  Written Feedback (3–800 characters)
                </label>
                <textarea
                  id="fb-comment"
                  rows={4}
                  required
                  minLength={3}
                  maxLength={800}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share constructive feedback on teaching style, examples, lab guidance, and clarity..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F294A] flex items-center justify-between gap-2">
                <span>Student Verification Roll #</span>
                {session.rollNumber ? (
                  <span className="font-mono font-extrabold text-[#1D4ED8]">{session.rollNumber}</span>
                ) : (
                  <input
                    type="text"
                    required
                    value={studentRollNumber}
                    onChange={(e) => setStudentRollNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. BSCS-F26-001"
                    className="w-40 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs font-bold text-[#0F172A]"
                  />
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-[#0F294A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0F294A]"
                />
                Hide my name on the public reviews feed
              </label>

              {!isAnonymous && !session.studentName && (
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Student Display Name"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A]"
                />
              )}

              {!isWindowActive && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
                  <Lock className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
                  <span>Submissions are locked because the feedback window has closed or expired.</span>
                </div>
              )}

              {alreadyReviewedSelection && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900">
                  <Lock className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                  <span>
                    Already Submitted: One student can submit feedback for a specific teacher only once during {feedbackWindow.academicTerm || state.academicTerm || 'this term'}.
                  </span>
                </div>
              )}

              {submitStatus && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                    submitStatus.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
                  }`}
                >
                  {submitStatus.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
                  )}
                  <span>{submitStatus.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !activeFormTeacherId || !isWindowActive || alreadyReviewedSelection}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {!isWindowActive
                  ? 'Feedback Window Closed'
                  : alreadyReviewedSelection
                  ? 'Already Reviewed This Teacher'
                  : submitting
                  ? 'Submitting...'
                  : 'Submit Feedback'}
              </button>
            </form>
          </section>
        )}

        {/* Faculty Ratings Directory + Student Reviews Feed */}
        <div className={`${isStudent ? 'lg:col-span-7' : ''} space-y-6`}>
          {/* Filters */}
          {!isTeacher && (
            <section className="rounded-2xl border border-[#CBD5E1] bg-white p-4 shadow-sm flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search teacher, course code, or feedback..."
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-[#F8FAFC] pl-9 pr-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter feedback by department"
                value={filterDeptId}
                onChange={(e) => {
                  setHasManuallyChangedDeptFilter(true);
                  setFilterDeptId(e.target.value);
                  setSelectedTeacherFilter('all');
                }}
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F294A]"
              >
                <option value="all">All Departments</option>
                {departments
                  .filter((d) => !allowedDeptSet || allowedDeptSet.has(d.id))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
              </select>

              {selectedTeacherFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedTeacherFilter('all')}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-[#1D4ED8] hover:bg-slate-100 cursor-pointer"
                >
                  Show All Teachers
                </button>
              )}
            </section>
          )}

          {/* Teacher Rating Summaries Table */}
          {!isTeacher && (
            <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
              <div className="border-b border-[#1E3F72] bg-[#0F294A] px-5 py-3.5 flex items-center justify-between">
                <h3 className="font-display text-sm font-extrabold text-white">
                  Faculty Rating Summaries ({scopedSummaries.length})
                </h3>
                <span className="text-[11px] font-semibold text-amber-200">
                  Click any teacher to filter reviews
                </span>
              </div>

              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F1F5F9] text-xs font-extrabold text-[#0F294A]">
                      <th className="px-5 py-2.5">Teacher</th>
                      <th className="px-4 py-2.5">Dept</th>
                      <th className="px-4 py-2.5 text-right">Overall</th>
                      <th className="px-4 py-2.5 text-right">Clarity</th>
                      <th className="px-4 py-2.5 text-right">Punctuality</th>
                      <th className="px-4 py-2.5 text-right">Reviews</th>
                      {isAdmin && <th className="px-4 py-2.5">Standing</th>}
                      {isAdmin && onReassignClassTeacher && (
                        <th className="px-5 py-2.5 text-right">Class Teacher</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {scopedSummaries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6 + (isAdmin ? 1 : 0) + (isAdmin && onReassignClassTeacher ? 1 : 0)}
                          className="px-5 py-8 text-center text-xs font-medium text-slate-500"
                        >
                          No faculty rating summaries match the current department or search filter yet.
                        </td>
                      </tr>
                    ) : (
                      scopedSummaries.map((sum) => {
                      const active = selectedTeacherFilter === sum.teacherId;
                      const isLowRated = sum.reviewCount > 0 && sum.avgRating < 3.5;
                      const isWatch = sum.reviewCount > 0 && sum.avgRating >= 3.5 && sum.avgRating < 4.0;
                      const taughtCount = (subjectsByTeacher.get(sum.teacherId) || []).length;
                      return (
                        <tr
                          key={sum.teacherId}
                          onClick={() =>
                            setSelectedTeacherFilter(active ? 'all' : sum.teacherId)
                          }
                          className={`cursor-pointer transition-colors ${
                            active
                              ? 'bg-blue-50'
                              : isLowRated
                              ? 'bg-rose-50/40 hover:bg-rose-50/70'
                              : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <td className="px-5 py-2.5">
                            <p className="font-bold text-[#0F294A]">{sum.teacherName}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {sum.employeeCode}
                              {taughtCount > 0 ? ` · ${taughtCount} class(es)` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 text-xs font-bold text-slate-600">
                            {deptMap.get(sum.departmentId)?.code}
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right font-mono text-xs font-extrabold tabular-nums ${
                              isLowRated ? 'text-rose-600' : 'text-[#D97706]'
                            }`}
                          >
                            {sum.reviewCount > 0 ? `${sum.avgRating.toFixed(1)} ★` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                            {sum.reviewCount > 0 ? sum.avgClarity.toFixed(1) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-slate-700 tabular-nums">
                            {sum.reviewCount > 0 ? sum.avgPunctuality.toFixed(1) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs font-bold text-[#0F294A] tabular-nums">
                            {sum.reviewCount}
                          </td>
                          {isAdmin && (
                            <td className="px-4 py-2.5 text-xs font-bold whitespace-nowrap">
                              {sum.reviewCount === 0 ? (
                                <span className="text-slate-400">No Reviews</span>
                              ) : isLowRated ? (
                                <span className="text-rose-600">Low Rating (&lt; 3.5)</span>
                              ) : isWatch ? (
                                <span className="text-amber-700">Needs Watch</span>
                              ) : (
                                <span className="text-emerald-700">Good Standing</span>
                              )}
                            </td>
                          )}
                          {isAdmin && onReassignClassTeacher && (
                            <td
                              className="px-5 py-2.5 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {taughtCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => openReassignModal(sum)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition-colors cursor-pointer ${
                                    isLowRated
                                      ? 'border-rose-300 bg-rose-600 text-white hover:bg-rose-700'
                                      : 'border-slate-300 bg-white text-[#0F294A] hover:border-[#0F294A] hover:bg-[#0F294A] hover:text-white'
                                  }`}
                                >
                                  <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                                  Change Teacher
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">No classes</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Reviews Feed */}
          <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
            <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                Student Reviews ({filteredFeedback.length})
              </h3>
            </div>

            <div className="divide-y divide-slate-200">
              {filteredFeedback.length === 0 ? (
                <div className="p-10 text-center text-sm font-medium text-slate-500">
                  No student feedback entries match the current filter.
                </div>
              ) : (
                filteredFeedback.map((rev) => {
                  const canDelete =
                    isAdmin &&
                    Boolean(onDeleteFeedback) &&
                    (!allowedDeptSet || allowedDeptSet.has(rev.departmentId));
                  const isConfirmingDelete = confirmDeleteId === rev.id;

                  return (
                    <article key={rev.id} className="p-5 hover:bg-[#F8FAFC] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-extrabold text-[#0F294A]">{rev.teacherName}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-bold text-[#1D4ED8]">
                            {deptMap.get(rev.departmentId)?.code}
                          </span>
                          {(rev.subjectCode || rev.subjectName) && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-medium text-slate-600">
                                {rev.subjectCode} {rev.subjectName}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-xs">
                          <span className="font-extrabold text-[#D97706] tabular-nums">
                            {'★'.repeat(rev.rating)}
                            {'☆'.repeat(Math.max(0, 5 - rev.rating))} ({rev.rating}.0)
                          </span>
                          {canDelete && (
                            isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteFeedback!(rev.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer"
                                >
                                  Confirm Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(rev.id)}
                                aria-label={`Remove feedback by ${rev.studentName || 'student'}`}
                                className="rounded-lg p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <p className="text-sm leading-relaxed text-[#0F172A]">{rev.comment}</p>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>
                          {rev.isAnonymous
                            ? 'Anonymous Student'
                            : `${rev.studentName || 'Student'}${
                                rev.studentRollNumber ? ` (${rev.studentRollNumber})` : ''
                              }`}
                          {rev.semester ? ` · Sem ${rev.semester}` : ''}
                          {rev.section ? ` Sec ${rev.section}` : ''}
                          {rev.clarityRating ? ` · Clarity ${rev.clarityRating}/5` : ''}
                          {rev.punctualityRating ? ` · Punctuality ${rev.punctualityRating}/5` : ''}
                        </span>
                        <span className="tabular-nums">
                          {new Date(rev.createdAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Manual Class Teacher Reassignment Modal (Department Admin / Super Admin) */}
      {isAdmin && reassignTeacher && onReassignClassTeacher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Change Teacher for Specific Class
                </h3>
                <p className="mt-0.5 text-xs font-semibold text-slate-600">
                  Current Faculty:{' '}
                  <strong className="text-[#0F294A]">{reassignTeacher.teacherName}</strong>
                  {reassignTeacher.reviewCount > 0 && (
                    <span
                      className={`ml-2 font-extrabold ${
                        reassignTeacher.avgRating < 3.5 ? 'text-rose-600' : 'text-[#D97706]'
                      }`}
                    >
                      ({reassignTeacher.avgRating.toFixed(1)} ★ · {reassignTeacher.reviewCount} reviews)
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReassignTeacher(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reassignTeacherSubjects.length === 0 ? (
              <div className="mt-5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs font-semibold text-slate-600">
                This teacher currently has no classes assigned in the timetable.
              </div>
            ) : (
              <form onSubmit={handleConfirmReassign} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="reassign-class-select"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    1. Select Specific Class / Subject ({reassignTeacherSubjects.length})
                  </label>
                  <select
                    id="reassign-class-select"
                    value={activeReassignSubject?.id || ''}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      setReplacementTeacherId('');
                      setReassignError(null);
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {reassignTeacherSubjects.map((sub) => {
                      const cls = sub.classId ? classMap.get(sub.classId) : undefined;
                      const slotCount = timetable.filter((e) => e.subjectId === sub.id).length;
                      return (
                        <option key={sub.id} value={sub.id}>
                          {sub.code} — {sub.name} ({cls?.name || `Sem ${sub.semester}`} · Sec{' '}
                          {sub.section || 'A'} · {sub.shift} · {slotCount} slots/wk)
                        </option>
                      );
                    })}
                  </select>

                  {activeSubjectEntries.length > 0 && (
                    <p className="mt-1.5 text-[11px] font-medium text-slate-500">
                      Current schedule:{' '}
                      {activeSubjectEntries
                        .map(
                          (en) =>
                            `${en.day.slice(0, 3)} ${slotMap.get(en.slotIndex)?.label || ''}`
                        )
                        .join(', ')}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reassign-new-teacher"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    2. Select Replacement Teacher ({replacementCandidates.length} University Faculty)
                  </label>
                  {replacementCandidates.length === 0 ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">
                      No other teachers exist yet. Add a teacher first under Manage Data.
                    </p>
                  ) : (
                    <select
                      id="reassign-new-teacher"
                      value={activeReplacementId}
                      onChange={(e) => {
                        setReplacementTeacherId(e.target.value);
                        setReassignError(null);
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    >
                      {replacementCandidates.map((cand) => (
                        <option key={cand.teacher.id} value={cand.teacher.id}>
                          [{deptMap.get(cand.teacher.departmentId)?.code || 'DEPT'}] {cand.teacher.name} ({cand.teacher.shift} · {cand.weeklyLoad}/
                          {cand.weeklyCap} hrs
                          {cand.avgRating ? ` · ${cand.avgRating.toFixed(1)}★` : ''}) —{' '}
                          {cand.conflictCount === 0
                            ? 'Clash-free'
                            : `${cand.conflictCount} slot conflict(s)`}
                        </option>
                      ))}
                    </select>
                  )}

                  {selectedCandidateMeta && (
                    <div
                      className={`mt-2 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                        selectedCandidateMeta.conflictCount === 0
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {selectedCandidateMeta.conflictCount === 0 ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          <span>
                            100% clash-free across all {activeSubjectEntries.length} class slot(s).
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                          <span>
                            {selectedCandidateMeta.conflictCount} slot conflict(s) detected with{' '}
                            {selectedCandidateMeta.teacher.name}&apos;s current schedule.
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reassign-reason"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    3. Reason / Audit Note
                  </label>
                  <input
                    id="reassign-reason"
                    type="text"
                    maxLength={200}
                    value={reassignReason}
                    onChange={(e) => setReassignReason(e.target.value)}
                    placeholder="e.g. Low student feedback on lecture clarity"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-[#0F294A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoResolveClashes}
                    onChange={(e) => setAutoResolveClashes(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#0F294A]"
                  />
                  Auto-reschedule conflicting slots if replacement teacher is busy
                </label>

                {reassignError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                    <span>{reassignError}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
                  <button
                    type="button"
                    onClick={() => setReassignTeacher(null)}
                    className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reassigning || !activeReplacementId}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-55 cursor-pointer"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    {reassigning ? 'Updating Teacher...' : 'Confirm Teacher Change'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
