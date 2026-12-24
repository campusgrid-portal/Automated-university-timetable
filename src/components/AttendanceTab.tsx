import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, CheckCircle2, Lock, QrCode, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import QRCode from 'qrcode';
import { DAYS, getEffectiveTimeSlots } from '../types/timetable';
import type {
  AppState,
  AttendanceEntryItem,
  AttendanceStatus,
  AuthSession,
  DayOfWeek,
  QrAttendanceSession,
} from '../types/timetable';
import {
  QR_GRACE_WINDOW_MS,
  loadActiveQrSessionsFromStorage,
  mergeActiveQrSessions,
  normalizeQrToken,
  saveActiveQrSessionsToStorage,
} from '../utils/credentials';

interface AttendanceTabProps {
  state: AppState;
  session: AuthSession;
  onSaveAttendance?: (payload: {
    date: string;
    departmentId: string;
    classId: string;
    sectionId: string;
    semester: number;
    section: string;
    subjectId: string;
    teacherId: string;
    slotIndex: number;
    entries: AttendanceEntryItem[];
  }) => Promise<{ ok: boolean; error?: string }>;
  onCreateQrSession?: (payload: {
    teacherId: string;
    subjectId: string;
    departmentId: string;
    classId: string;
    sectionId: string;
    semester: number;
    section: string;
    slotIndex: number;
    day: DayOfWeek;
    date?: string;
    roomId?: string;
    rotationSeconds?: number;
  }) => Promise<{ ok: boolean; qrSession?: QrAttendanceSession; error?: string }>;
  onScanQrToken?: (payload: {
    token: string;
    studentId?: string;
    rollNumber?: string;
  }) => Promise<{ ok: boolean; qrSession?: QrAttendanceSession; error?: string }>;
}

export const AttendanceTab: React.FC<AttendanceTabProps> = ({
  state,
  session,
  onSaveAttendance,
  onCreateQrSession,
  onScanQrToken,
}) => {
  const { departments, teachers, subjects } = state;
  const classes = state.classes ?? [];
  const sections = state.sections ?? [];
  const students = state.students ?? [];
  const attendanceRecords = state.attendanceRecords ?? [];
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);

  const isStudent = session.role === 'student';
  const isTeacher = session.role === 'teacher';
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const slotMap = useMemo(() => new Map(effectiveSlots.map((s) => [s.index, s])), [effectiveSlots]);

  // Student personal attendance view
  const studentAttendance = useMemo(() => {
    if (!isStudent) return null;
    const roll = (session.rollNumber || '').toLowerCase();
    const stuId = session.studentId || '';
    const relevant: Array<{
      date: string;
      subjectCode: string;
      subjectName: string;
      status: AttendanceStatus;
      slotLabel: string;
    }> = [];
    for (const rec of attendanceRecords) {
      for (const entry of rec.entries) {
        if (
          (stuId && entry.studentId === stuId) ||
          (roll && entry.rollNumber.toLowerCase() === roll)
        ) {
          relevant.push({
            date: rec.date,
            subjectCode: rec.subjectCode || rec.subjectId,
            subjectName: rec.subjectName || 'Course Lecture',
            status: entry.status,
            slotLabel: slotMap.get(rec.slotIndex)?.label || `Slot ${rec.slotIndex + 1}`,
          });
        }
      }
    }
    const total = relevant.length;
    const presentOrLate = relevant.filter((r) => r.status === 'Present' || r.status === 'Late').length;
    const pct = total > 0 ? Math.round((presentOrLate / total) * 100) : 100;
    return { items: relevant, total, presentOrLate, pct };
  }, [isStudent, attendanceRecords, session.rollNumber, session.studentId, slotMap]);

  // Teacher / Admin Marking Controls
  const availableSubjects = useMemo(() => {
    if (isTeacher && session.teacherId) {
      const own = subjects.filter((s) => s.teacherId === session.teacherId);
      return own.length > 0 ? own : subjects;
    }
    if (session.role === 'admin' && session.departmentId && session.departmentId !== 'all') {
      return subjects.filter((s) => s.departmentId === session.departmentId);
    }
    return subjects;
  }, [subjects, isTeacher, session.teacherId, session.role, session.departmentId]);

  const [selectedSubjectId, setSelectedSubjectId] = useState(availableSubjects[0]?.id || '');
  const activeSubject = useMemo(
    () => availableSubjects.find((s) => s.id === selectedSubjectId) || availableSubjects[0],
    [availableSubjects, selectedSubjectId]
  );

  const matchingSection = useMemo(() => {
    if (!activeSubject) return undefined;
    return (
      sections.find((s) => s.id === activeSubject.sectionId) ||
      sections.find((s) => {
        const cls = classes.find((c) => c.id === s.classId);
        return (
          cls &&
          cls.departmentId === activeSubject.departmentId &&
          cls.semester === activeSubject.semester &&
          cls.shift === activeSubject.shift &&
          s.name === (activeSubject.section || 'A')
        );
      })
    );
  }, [activeSubject, sections, classes]);

  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(effectiveSlots[0]?.index ?? 0);

  const rosterStudents = useMemo(() => {
    if (!activeSubject) return [];
    const portalMatches = students.filter(
      (s) =>
        (matchingSection && s.sectionId === matchingSection.id) ||
        (s.departmentId === activeSubject.departmentId &&
          s.semester === activeSubject.semester &&
          s.section === (activeSubject.section || 'A'))
    );
    if (portalMatches.length > 0) {
      return portalMatches.map((s) => ({
        studentId: s.id,
        rollNumber: s.rollNumber,
        studentName: s.name,
      }));
    }
    if (matchingSection && Array.isArray(matchingSection.students) && matchingSection.students.length > 0) {
      return matchingSection.students.map((st) => ({
        studentId: st.id,
        rollNumber: st.rollNumber,
        studentName: st.name,
      }));
    }
    return [
      {
        studentId: `demo-${activeSubject.id}-1`,
        rollNumber: `${deptMap.get(activeSubject.departmentId)?.code || 'STD'}-01`,
        studentName: 'Class Representative',
      },
    ];
  }, [activeSubject, matchingSection, students, deptMap]);

  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  // Anti-Proxy Rotating QR State
  const [qrRotationSeconds, setQrRotationSeconds] = useState<number>(25);
  const [qrAutoRotate, setQrAutoRotate] = useState<boolean>(false);
  const [qrBusy, setQrBusy] = useState<boolean>(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [activeQrSession, setActiveQrSession] = useState<QrAttendanceSession | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrNowMs, setQrNowMs] = useState<number>(() => Date.now());

  // Student QR Token Input State
  const [studentQrToken, setStudentQrToken] = useState<string>('');
  const [studentRollInput, setStudentRollInput] = useState<string>(session.rollNumber || '');
  const [qrScanBusy, setQrScanBusy] = useState<boolean>(false);
  const [qrScanFeedback, setQrScanFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const [qrCopied, setQrCopied] = useState<boolean>(false);

  const syncedQrSession = useMemo(() => {
    const merged = mergeActiveQrSessions(state.qrSessions, loadActiveQrSessionsFromStorage());
    if (activeQrSession) {
      const fresh = merged.find((q) => q.id === activeQrSession.id);
      if (fresh) return fresh;
      return activeQrSession;
    }
    if (!activeSubject) return null;
    return (
      merged.find(
        (q) =>
          q.subjectId === activeSubject.id &&
          q.section === (activeSubject.section || 'A') &&
          Date.parse(q.expiresAt) + QR_GRACE_WINDOW_MS > Date.now()
      ) || null
    );
  }, [activeQrSession, state.qrSessions, activeSubject]);

  const qrRemainingSeconds = useMemo(() => {
    if (!syncedQrSession) return 0;
    return Math.max(0, Math.ceil((Date.parse(syncedQrSession.expiresAt) - qrNowMs) / 1000));
  }, [syncedQrSession, qrNowMs]);

  const qrGraceRemainingSeconds = useMemo(() => {
    if (!syncedQrSession) return 0;
    return Math.max(0, Math.ceil((Date.parse(syncedQrSession.expiresAt) + QR_GRACE_WINDOW_MS - qrNowMs) / 1000));
  }, [syncedQrSession, qrNowMs]);

  useEffect(() => {
    if (!syncedQrSession) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(syncedQrSession.token, { width: 220, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [syncedQrSession]);

  const handleGenerateQr = useCallback(async () => {
    if (!onCreateQrSession || !activeSubject || qrBusy) return;
    setQrBusy(true);
    setQrError(null);
    const dayIdx = new Date(selectedDate).getDay();
    const dayName: DayOfWeek = dayIdx >= 1 && dayIdx <= 5 ? DAYS[dayIdx - 1] : 'Monday';
    const res = await onCreateQrSession({
      teacherId: activeSubject.teacherId || session.teacherId || teachers[0]?.id || '',
      subjectId: activeSubject.id,
      departmentId: activeSubject.departmentId,
      classId: activeSubject.classId || matchingSection?.classId || '',
      sectionId: activeSubject.sectionId || matchingSection?.id || '',
      semester: activeSubject.semester,
      section: activeSubject.section || 'A',
      slotIndex: selectedSlotIdx,
      day: dayName,
      date: selectedDate,
      rotationSeconds: qrRotationSeconds,
    });
    setQrBusy(false);
    if (!res.ok || !res.qrSession) {
      setQrError(res.error || 'Could not start QR attendance session.');
      setQrAutoRotate(false);
      return;
    }
    const normalizedSession: QrAttendanceSession = {
      ...res.qrSession,
      token: normalizeQrToken(res.qrSession.token),
    };
    saveActiveQrSessionsToStorage(
      mergeActiveQrSessions([normalizedSession], loadActiveQrSessionsFromStorage())
    );
    setActiveQrSession(normalizedSession);
    setQrNowMs(Date.now());
  }, [
    onCreateQrSession,
    activeSubject,
    qrBusy,
    selectedDate,
    session.teacherId,
    teachers,
    matchingSection,
    selectedSlotIdx,
    qrRotationSeconds,
  ]);

  useEffect(() => {
    if (!syncedQrSession && !qrAutoRotate) return;
    const id = window.setInterval(() => {
      setQrNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [syncedQrSession, qrAutoRotate]);

  useEffect(() => {
    if (!qrAutoRotate || qrBusy || !onCreateQrSession || !activeSubject) return;
    if (!syncedQrSession || qrRemainingSeconds <= 0) {
      void handleGenerateQr();
    }
  }, [qrAutoRotate, qrBusy, onCreateQrSession, activeSubject, syncedQrSession, qrRemainingSeconds, handleGenerateQr]);

  const handleStudentQrScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedToken = normalizeQrToken(studentQrToken);
    if (!onScanQrToken || !normalizedToken) return;
    setQrScanBusy(true);
    setQrScanFeedback(null);
    const res = await onScanQrToken({
      token: normalizedToken,
      studentId: session.studentId,
      rollNumber: session.rollNumber || studentRollInput.trim() || undefined,
    });
    setQrScanBusy(false);
    if (!res.ok) {
      setQrScanFeedback({
        type: 'err',
        text: res.error || 'QR verification failed.',
      });
      return;
    }
    setStudentQrToken('');
    setQrScanFeedback({
      type: 'ok',
      text: `Verified Present via live QR for ${res.qrSession?.subjectCode || 'class'} (${res.qrSession?.date || 'today'}).`,
    });
  };

  useEffect(() => {
    const existing = attendanceRecords.find(
      (r) =>
        r.date === selectedDate &&
        r.subjectId === (activeSubject?.id || '') &&
        r.slotIndex === selectedSlotIdx
    );
    const next: Record<string, AttendanceStatus> = {};
    for (const stu of rosterStudents) {
      const prevEntry = existing?.entries.find(
        (e) => e.studentId === stu.studentId || e.rollNumber === stu.rollNumber
      );
      next[stu.studentId] = prevEntry?.status || 'Present';
    }
    setStatusMap(next);
  }, [attendanceRecords, selectedDate, activeSubject?.id, selectedSlotIdx, rosterStudents]);

  const handleMarkAll = (st: AttendanceStatus) => {
    const next: Record<string, AttendanceStatus> = {};
    for (const stu of rosterStudents) {
      next[stu.studentId] = st;
    }
    setStatusMap(next);
  };

  const handleSave = async () => {
    if (!onSaveAttendance || !activeSubject) return;
    setSaving(true);
    setBanner(null);
    const entries: AttendanceEntryItem[] = rosterStudents.map((stu) => ({
      studentId: stu.studentId,
      rollNumber: stu.rollNumber,
      studentName: stu.studentName,
      status: statusMap[stu.studentId] || 'Present',
    }));
    const res = await onSaveAttendance({
      date: selectedDate,
      departmentId: activeSubject.departmentId,
      classId: activeSubject.classId || matchingSection?.classId || '',
      sectionId: activeSubject.sectionId || matchingSection?.id || '',
      semester: activeSubject.semester,
      section: activeSubject.section || 'A',
      subjectId: activeSubject.id,
      teacherId: activeSubject.teacherId || session.teacherId || teachers[0]?.id || '',
      slotIndex: selectedSlotIdx,
      entries,
    });
    setSaving(false);
    if (!res.ok) {
      setBanner(res.error || 'Could not save attendance.');
      return;
    }
    setBanner(
      `Saved attendance for ${activeSubject.code} (${entries.filter((e) => e.status === 'Present').length}/${entries.length} Present) on ${selectedDate}.`
    );
  };

  if (isStudent && studentAttendance) {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
                <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                <span>Verified Attendance Ledger</span>
              </div>
              <h2 className="mt-1 font-display text-2xl font-extrabold text-[#0F294A]">
                My Class Attendance ({studentAttendance.pct}%)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                {session.studentName || 'Student'} · {session.rollNumber || 'Roll #'} · Minimum 75% required for final exams.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-right">
              <p className="text-[11px] font-bold text-slate-500">Sessions Attended</p>
              <p className="font-mono text-lg font-extrabold text-[#0F294A] tabular-nums">
                {studentAttendance.presentOrLate} / {studentAttendance.total}
              </p>
            </div>
          </div>

          {onScanQrToken && (
            <form
              onSubmit={handleStudentQrScan}
              className="mt-5 rounded-2xl border border-blue-200 bg-[#EFF6FF]/60 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F294A]">
                  <QrCode className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                  <span>Anti-Proxy Live QR Code Check-In</span>
                </div>
                <span className="text-[11px] font-bold text-[#1D4ED8]">
                  Expires every 15–60s
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                {!session.rollNumber && (
                  <input
                    type="text"
                    required
                    value={studentRollInput}
                    onChange={(e) => setStudentRollInput(e.target.value.toUpperCase())}
                    placeholder="Roll Number (e.g. BSCS-F26-001)"
                    className="sm:w-52 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-bold text-[#0F172A]"
                  />
                )}
                <input
                  type="text"
                  required
                  value={studentQrToken}
                  onChange={(e) => setStudentQrToken(e.target.value.toUpperCase())}
                  placeholder="Enter / Scan Live Classroom QR Token (e.g. CG-CS101-A1B2C3)"
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-bold text-[#0F172A]"
                />
                <button
                  type="submit"
                  disabled={qrScanBusy || !studentQrToken.trim()}
                  className="min-h-[40px] rounded-xl bg-[#0F294A] px-4 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {qrScanBusy ? 'Verifying...' : 'Verify Attendance'}
                </button>
              </div>
              {qrScanFeedback && (
                <div
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                    qrScanFeedback.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {qrScanFeedback.type === 'ok' ? (
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  )}
                  <span>{qrScanFeedback.text}</span>
                </div>
              )}
            </form>
          )}
        </section>

        <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F1F5F9] font-extrabold text-[#0F294A]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Lecture Slot</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {studentAttendance.items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500 font-medium">
                    No attendance sessions marked for your class yet.
                  </td>
                </tr>
              ) : (
                studentAttendance.items.map((item, idx) => (
                  <tr key={`${item.date}-${idx}`} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono font-bold text-[#0F294A] tabular-nums">
                      {item.date}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-800">
                      {item.subjectCode} · {item.subjectName}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">{item.slotLabel}</td>
                    <td className="px-4 py-3 text-right font-extrabold">
                      <span
                        className={
                          item.status === 'Present'
                            ? 'text-emerald-700'
                            : item.status === 'Late'
                            ? 'text-[#D97706]'
                            : 'text-rose-700'
                        }
                      >
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              <span>Faculty &amp; Registrar Attendance Register</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-[#0F294A]">
              Mark Class Attendance
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleMarkAll('Present')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Mark All Present
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !activeSubject}
              className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save Attendance Register'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-bold text-[#0F294A] mb-1">Course / Section</label>
            <select
              value={activeSubject?.id || ''}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F172A]"
            >
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name} (Sem {s.semester} Sec {s.section || 'A'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0F294A] mb-1">Lecture Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0F294A] mb-1">Lecture Slot</label>
            <select
              value={selectedSlotIdx}
              onChange={(e) => setSelectedSlotIdx(Number(e.target.value))}
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold tabular-nums"
            >
              {effectiveSlots.map((sl) => (
                <option key={sl.index} value={sl.index}>
                  {sl.shift} · {sl.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {banner && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{banner}</span>
          </div>
        )}
      </section>

      {onCreateQrSession && activeSubject && (
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-sm">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2.5 max-w-xl">
              <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>Anti-Proxy Dynamic QR Attendance</span>
              </div>
              <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                Live Rotating Classroom QR Code ({activeSubject.code})
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Generate a short-lived classroom QR code. Whenever a new token rotates, previous QR codes immediately expire to block screenshot sharing and proxy check-ins.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#0F294A]">
                  <span>Rotate every:</span>
                  <select
                    value={qrRotationSeconds}
                    onChange={(e) => setQrRotationSeconds(Number(e.target.value))}
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold tabular-nums"
                  >
                    <option value={15}>15 sec</option>
                    <option value={25}>25 sec</option>
                    <option value={45}>45 sec</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => void handleGenerateQr()}
                  disabled={qrBusy}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${qrBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {syncedQrSession ? 'Rotate New QR' : 'Generate Live QR'}
                </button>

                <button
                  type="button"
                  onClick={() => setQrAutoRotate((v) => !v)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-extrabold cursor-pointer ${
                    qrAutoRotate
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-slate-300 bg-white text-[#0F294A] hover:bg-slate-50'
                  }`}
                >
                  {qrAutoRotate ? 'Auto-Rotate Active' : 'Start Auto-Rotate'}
                </button>
              </div>

              {qrError && (
                <p className="text-xs font-bold text-rose-700">{qrError}</p>
              )}
            </div>

            {syncedQrSession && (
              <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 shrink-0">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR code for ${syncedQrSession.subjectCode}`}
                    className="h-32 w-32 rounded-xl border border-slate-200 bg-white p-1.5"
                  />
                ) : (
                  <div className="flex h-32 w-32 items-center justify-center rounded-xl border border-slate-200 bg-white text-xs text-slate-400">
                    Rendering...
                  </div>
                )}
                <div className="space-y-1.5 text-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Live Token
                  </p>
                  <div className="flex items-center gap-2">
                    <p className="font-mono text-sm font-extrabold text-[#0F294A] select-all">
                      {normalizeQrToken(syncedQrSession.token)}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const tok = normalizeQrToken(syncedQrSession.token);
                        void navigator.clipboard?.writeText(tok).catch(() => {});
                        setQrCopied(true);
                        window.setTimeout(() => setQrCopied(false), 1800);
                      }}
                      className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-[#0F294A] hover:bg-slate-100 cursor-pointer"
                    >
                      {qrCopied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p
                    className={`font-mono text-xs font-extrabold tabular-nums ${
                      qrRemainingSeconds > 0
                        ? 'text-emerald-700'
                        : qrGraceRemainingSeconds > 0
                        ? 'text-amber-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {qrRemainingSeconds > 0
                      ? `Expires in ${qrRemainingSeconds}s`
                      : qrGraceRemainingSeconds > 0
                      ? `Grace window: ${qrGraceRemainingSeconds}s left`
                      : 'Expired — Rotate QR'}
                  </p>
                  <p className="text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                    {syncedQrSession.verifiedStudentIds.length} student(s) verified
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F294A]">
            <Users className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <span>Section Student Roster ({rosterStudents.length})</span>
          </div>
        </div>
        <div className="divide-y divide-slate-200">
          {rosterStudents.map((stu) => {
            const st = statusMap[stu.studentId] || 'Present';
            return (
              <div
                key={stu.studentId}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-[#F8FAFC]"
              >
                <div>
                  <p className="text-xs font-extrabold text-[#0F294A]">{stu.studentName}</p>
                  <p className="font-mono text-[11px] text-slate-500">{stu.rollNumber}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['Present', 'Absent', 'Late'] as AttendanceStatus[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        setStatusMap((prev) => ({ ...prev, [stu.studentId]: opt }))
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                        st === opt
                          ? opt === 'Present'
                            ? 'bg-emerald-700 text-white'
                            : opt === 'Late'
                            ? 'bg-[#D97706] text-white'
                            : 'bg-rose-600 text-white'
                          : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
