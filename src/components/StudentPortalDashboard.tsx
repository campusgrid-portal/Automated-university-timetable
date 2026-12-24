import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Lock,
  MapPin,
  Printer,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  getEffectiveTimeSlots,
  getShiftTimeWindowLabel,
  type ActiveTab,
  type AppState,
  type ClassMediaDocument,
  type StudentPortalData,
} from '../types/timetable';
import { getSafeExportPrefix } from '../utils/branding';
import { formatRoomBlockFloor, normalizeQrToken } from '../utils/credentials';
import { isBreakSubject } from '../utils/erpEngine';
import {
  downloadExamDatesheetAsPdf,
  downloadTimetableAsImagePng,
  downloadTimetableAsPdf,
} from '../utils/timetableExportMedia';

interface StudentPortalDashboardProps {
  state: AppState;
  portalData: StudentPortalData | null;
  isLoading: boolean;
  onNavigateTab: (tab: ActiveTab) => void;
  onScanQrToken?: (payload: {
    token: string;
    studentId?: string;
    rollNumber?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const StudentPortalDashboard: React.FC<StudentPortalDashboardProps> = ({
  state,
  portalData,
  isLoading,
  onNavigateTab,
  onScanQrToken,
}) => {
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);
  const slotMap = useMemo(() => new Map(effectiveSlots.map((s) => [s.index, s])), [effectiveSlots]);
  const teacherMap = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);
  const subjectMap = useMemo(() => new Map(state.subjects.map((s) => [s.id, s])), [state.subjects]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r])), [state.rooms]);
  const [showRollSlipModal, setShowRollSlipModal] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<ClassMediaDocument | null>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [qrTokenInput, setQrTokenInput] = useState('');
  const [qrBusy, setQrBusy] = useState(false);
  const [qrStatus, setQrStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (isLoading && !portalData) {
    return (
      <div className="rounded-2xl border border-[#CBD5E1] bg-white p-10 text-center text-sm font-semibold text-slate-600">
        Loading your Student Portal, timetable, attendance, and fee status...
      </div>
    );
  }

  if (!portalData) {
    return (
      <div className="rounded-2xl border border-[#CBD5E1] bg-white p-8 text-center text-sm font-semibold text-slate-600">
        Sign in with your Student Roll Number and password to view your class data, fee clearance, and exam slip.
      </div>
    );
  }

  const {
    student,
    department,
    academicClass,
    sectionObj: section,
    subjects,
    teachers,
    timetable,
    attendanceSummary,
    feeAlerts,
    examNotifications,
    rollNumberSlip,
    examAccessBlocked,
    notices,
    courseRegistration,
    examSeatingPlan = [],
    mobileAlerts = [],
    timetableMedia = [],
    examMedia = [],
    semesterPackage,
  } = portalData;
  const isPaid = student.feeStatus === 'Paid' && !examAccessBlocked;
  const totalAttendanceSessions = attendanceSummary.reduce((sum, item) => sum + item.totalClasses, 0);
  const attendedSessions = attendanceSummary.reduce(
    (sum, item) => sum + item.presentCount + item.lateCount,
    0
  );
  const overallAttendancePct =
    totalAttendanceSessions > 0 ? Math.round((attendedSessions / totalAttendanceSessions) * 100) : 100;

  const academicSubjects = subjects.filter((s) => !isBreakSubject(s));
  const allottedCourses = (courseRegistration?.courses ?? []).filter((c) => {
    const code = String(c.code || '').trim().toUpperCase();
    const name = String(c.name || '').trim().toUpperCase();
    return code !== 'BREAK' && !name.includes('JUMMAH BREAK');
  });
  const totalAllottedCredits =
    allottedCourses.length > 0
      ? allottedCourses.reduce((sum, c) => sum + (Number(c.creditHours) || 0), 0)
      : academicSubjects.reduce((sum, s) => sum + (s.creditHours ?? Math.max(1, s.lecturesPerWeek || 3)), 0);

  const handleQrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedToken = normalizeQrToken(qrTokenInput);
    if (!onScanQrToken || !normalizedToken) return;
    setQrBusy(true);
    setQrStatus(null);
    const res = await onScanQrToken({
      token: normalizedToken,
      studentId: student.id,
      rollNumber: student.rollNumber,
    });
    setQrBusy(false);
    if (!res.ok) {
      setQrStatus({ type: 'err', text: res.error || 'Could not verify QR token.' });
      return;
    }
    setQrTokenInput('');
    setQrStatus({ type: 'ok', text: 'Present attendance recorded via live rotating QR session.' });
  };

  const activeShiftWindow = getShiftTimeWindowLabel(
    student.shift === 'Evening' ? 'Evening' : 'Morning',
    effectiveSlots,
    state.shiftConfig
  );

  return (
    <div className="space-y-6">
      {/* Student Hero Card */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
              <span>
                {student.rollNumber} · {department?.name || student.departmentId}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
              Welcome, {student.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {academicClass?.name || `Semester ${student.semester}`} · Section {section?.name || student.section} · {student.shift} Shift ({activeShiftWindow}) · {state.academicTerm || 'Fall 2026'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('timetable')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              My Class Timetable
            </button>
            <button
              type="button"
              disabled={timetable.length === 0 || exportingPng}
              onClick={async () => {
                setExportingPng(true);
                try {
                  await downloadTimetableAsImagePng({
                    state,
                    entries: timetable,
                    title: `${department?.code || 'Class'} · Sem ${student.semester} · Section ${section?.name || student.section}`,
                    subtitle: `${academicClass?.name || `Semester ${student.semester}`} · ${student.shift} Shift · ${student.rollNumber}`,
                    filename: `${getSafeExportPrefix(state)}_${student.rollNumber}_Timetable.png`,
                  });
                } finally {
                  setExportingPng(false);
                }
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <ImageIcon className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              {exportingPng ? 'Saving PNG...' : 'PNG Timetable'}
            </button>
            <button
              type="button"
              disabled={timetable.length === 0}
              onClick={() =>
                downloadTimetableAsPdf({
                  state,
                  entries: timetable,
                  title: `${department?.code || 'Class'} · Sem ${student.semester} · Section ${section?.name || student.section}`,
                  subtitle: `${academicClass?.name || `Semester ${student.semester}`} · ${student.shift} Shift · ${student.rollNumber}`,
                  filename: `${getSafeExportPrefix(state)}_${student.rollNumber}_Timetable.pdf`,
                })
              }
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="h-4 w-4 text-rose-700" aria-hidden="true" />
              PDF Timetable
            </button>
            {isPaid && rollNumberSlip && (
              <button
                type="button"
                onClick={() => setShowRollSlipModal(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                <FileText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Roll Number Slip
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-slate-200 pt-4 text-xs">
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="font-semibold text-slate-500">Enrolled Subjects</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#0F294A] tabular-nums">
              {subjects.length}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="font-semibold text-slate-500">Weekly Sessions</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#1D4ED8] tabular-nums">
              {timetable.length}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="font-semibold text-slate-500">Attendance Rate</p>
            <p className="mt-1 font-display text-xl font-extrabold text-emerald-700 tabular-nums">
              {overallAttendancePct}%
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="font-semibold text-slate-500">Tuition Fee Status</p>
            <p
              className={`mt-1 font-display text-xl font-extrabold ${
                isPaid ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {student.feeStatus}
            </p>
          </div>
        </div>

        {semesterPackage && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-[#EFF6FF]/70 px-4 py-3 space-y-1 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#0F294A]">
                Allotted Semester Package ({semesterPackage.academicTerm}):{' '}
                <span className="font-mono text-[#1D4ED8]">
                  {semesterPackage.startDate} → {semesterPackage.endDate}
                </span>
              </div>
              <div className="font-semibold text-slate-600 tabular-nums">
                {semesterPackage.subjectsCount} Courses ({semesterPackage.totalCreditHours ?? totalAllottedCredits} CH) ·{' '}
                {semesterPackage.timetableSessions} Weekly Slots · {semesterPackage.examCount} Exams
              </div>
            </div>
            {semesterPackage.syllabusSummary && (
              <p className="text-[11px] text-slate-600">
                <strong>Syllabus Scope:</strong> {semesterPackage.syllabusSummary}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Quick QR Check-In & Live Schedule Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {onScanQrToken && (
          <section className="lg:col-span-5 rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F294A]">
                <QrCode className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <span>Anti-Proxy QR Check-In</span>
              </div>
              <span className="text-[11px] font-bold text-[#1D4ED8]">Live Classroom Token</span>
            </div>
            <form onSubmit={handleQrSubmit} className="flex gap-2">
              <input
                type="text"
                required
                value={qrTokenInput}
                onChange={(e) => setQrTokenInput(e.target.value.toUpperCase())}
                placeholder="Enter Live QR Code (CG-...)"
                className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-bold text-[#0F172A]"
              />
              <button
                type="submit"
                disabled={qrBusy || !qrTokenInput.trim()}
                className="min-h-[40px] rounded-xl bg-[#0F294A] px-3.5 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {qrBusy ? 'Checking...' : 'Check In'}
              </button>
            </form>
            {qrStatus && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                  qrStatus.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {qrStatus.type === 'ok' ? (
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Lock className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                )}
                <span>{qrStatus.text}</span>
              </div>
            )}
          </section>
        )}

        <section
          className={`${
            onScanQrToken ? 'lg:col-span-7' : 'lg:col-span-12'
          } rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm space-y-3`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F294A]">
              <Bell className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              <span>Instant Schedule &amp; Mobile Alerts ({mobileAlerts.length})</span>
            </div>
          </div>
          {mobileAlerts.length === 0 ? (
            <p className="text-xs text-slate-500">
              No urgent class cancellations, room changes, or onboarding alerts at this time.
            </p>
          ) : (
            <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
              {mobileAlerts.slice(0, 4).map((al) => (
                <div
                  key={al.id}
                  className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs"
                >
                  <p className="font-extrabold text-[#0F294A]">{al.title}</p>
                  <p className="text-slate-700">{al.message}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Automated Fee Alert OR Paid Clearance + Strict Paid-Only Exam Gate */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F294A]">
              <CreditCard className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <span>Fee Challan &amp; Alerts</span>
            </div>
            <span
              className={`text-xs font-extrabold ${
                isPaid ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {student.feeStatus}
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-1 text-xs">
            <p className="font-bold text-[#0F294A]">
              Challan #{student.challanNumber} · PKR {student.feeAmount.toLocaleString()}
            </p>
            <p className="text-slate-600">Due Date: {student.feeDueDate}</p>
          </div>

          {!isPaid ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-2">
              <div className="flex items-start gap-2 text-xs font-extrabold text-rose-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
                <span>Automated Fee Alert: Clearance Required</span>
              </div>
              <p className="text-xs leading-relaxed text-rose-800">
                Your semester tuition fee is currently <strong>Unpaid</strong>. Clear Challan #{student.challanNumber} via the Accounts Office / Admin Fee Portal to unlock your Exam Date Sheet &amp; Roll Number Slip.
              </p>
              {feeAlerts.slice(0, 2).map((alert) => (
                <p key={alert.id} className="border-t border-rose-200 pt-2 text-[11px] text-rose-700">
                  {alert.subject}: {alert.message}
                </p>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-extrabold">Fee Cleared — Full Exam Eligibility Active</p>
                <p className="mt-0.5 text-emerald-800">
                  Exam notifications, seating rooms, and your official Roll Number Slip are unlocked.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Exam Notifications & Roll Slip Panel (STRICT PAID-ONLY) */}
        <section className="lg:col-span-7 rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
          <div className="border-b border-[#1E3F72] bg-[#0F294A] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-white">
              Exam Notifications &amp; Date Sheet
            </h3>
            <div className="flex items-center gap-2">
              {isPaid && examNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadExamDatesheetAsPdf({
                      state,
                      exams: examNotifications,
                      title: `${department?.code || 'Class'} Sem ${student.semester} Sec ${section?.name || student.section} Date Sheet`,
                      filename: `${getSafeExportPrefix(state)}_${student.rollNumber}_Exam_Datesheet.pdf`,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25 cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Date Sheet PDF
                </button>
              )}
              {isPaid && rollNumberSlip && (
                <button
                  type="button"
                  onClick={() => setShowRollSlipModal(true)}
                  className="rounded-lg bg-white/15 px-3 py-1 text-[11px] font-bold text-white hover:bg-white/25 cursor-pointer whitespace-nowrap"
                >
                  Open Roll Slip
                </button>
              )}
            </div>
          </div>

          {!isPaid ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600 border border-rose-200">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <h4 className="font-display text-base font-extrabold text-[#0F294A]">
                Exam Notifications &amp; Date Sheets Restricted (Fee Unpaid)
              </h4>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-600">
                University policy restricts Exam Date Sheets, hall allocations, uploaded exam files, and Roll Number Slips exclusively to students whose Fee Status is <strong>Paid</strong>.
              </p>
            </div>
          ) : examNotifications.length === 0 && examMedia.length === 0 ? (
            <div className="p-8 text-center text-xs font-medium text-slate-500">
              Your fee is Paid. No upcoming exams are posted for your class &amp; section yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {examNotifications.map((ex) => {
                const seat = examSeatingPlan.find((sp) => sp.examId === ex.id);
                return (
                  <div key={ex.id} className="p-4 flex flex-wrap items-center justify-between gap-2 hover:bg-[#F8FAFC]">
                    <div>
                      <p className="text-xs font-extrabold text-[#0F294A]">
                        {ex.subjectCode} — {ex.subjectName}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {ex.title} ({ex.examType}) · {seat ? `Hall ${seat.roomCode} · Seat #${seat.seatNumber}` : ex.roomOrHall}
                      </p>
                    </div>
                    <div className="text-right font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                      <p>{ex.examDate}</p>
                      <p className="text-[11px] text-slate-600">{ex.examTime}</p>
                    </div>
                  </div>
                );
              })}

              {examMedia.length > 0 && (
                <div className="bg-emerald-50/40 px-4 py-3 space-y-2">
                  <p className="text-[11px] font-extrabold text-emerald-900">
                    Uploaded Class Exam Date Sheets ({examMedia.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {examMedia.map((doc) => (
                      <div
                        key={doc.id}
                        className="rounded-xl border border-emerald-200 bg-white p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-extrabold text-[#0F294A] truncate">{doc.title}</p>
                          <p className="text-[10px] font-semibold text-slate-500">
                            {doc.examType || 'Exam'} · Sec {doc.section} · {doc.fileType.toUpperCase()}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {doc.fileType === 'image' && (
                            <button
                              type="button"
                              onClick={() => setPreviewMedia(doc)}
                              className="rounded-lg border border-slate-300 px-2 py-1 text-[10px] font-bold text-[#0F294A] cursor-pointer"
                            >
                              <Eye className="h-3 w-3 inline mr-0.5" />
                              View
                            </button>
                          )}
                          <a
                            href={doc.dataUrl}
                            download={`${doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${doc.fileType === 'pdf' ? 'pdf' : 'png'}`}
                            className="rounded-lg bg-[#0F294A] px-2 py-1 text-[10px] font-bold text-white"
                          >
                            Download
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {examSeatingPlan.length > 0 && (
                <div className="bg-[#F8FAFC] px-4 py-3 space-y-1.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#0F294A]">
                    <MapPin className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                    Assigned Room Seating Plan ({examSeatingPlan.length} paper(s))
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {examSeatingPlan.map((sp) => (
                      <div
                        key={sp.id}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] flex items-center justify-between"
                      >
                        <span className="font-bold text-[#0F294A]">
                          {sp.subjectCode} ({sp.examDate})
                        </span>
                        <span className="font-mono font-extrabold text-[#1D4ED8]">
                          {sp.roomCode} · Seat #{sp.seatNumber}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Admin-Uploaded Class Timetable Documents (Strictly Scoped to Student Class/Section) */}
      {timetableMedia.length > 0 && (
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                Uploaded Class Timetable Documents ({timetableMedia.length})
              </h3>
              <p className="text-[11px] text-slate-600">
                Official timetable files uploaded specifically for {department?.code || student.departmentId} Sem {student.semester} Sec {section?.name || student.section}.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {timetableMedia.map((doc) => (
              <div
                key={doc.id}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-[#0F294A]">{doc.title}</p>
                    <p className="text-[11px] font-semibold text-[#1D4ED8]">
                      Sem {doc.semester} · Sec {doc.section} · {doc.shift || student.shift}
                    </p>
                  </div>
                  <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-extrabold uppercase">
                    {doc.fileType}
                  </span>
                </div>
                {doc.fileType === 'image' && (
                  <button
                    type="button"
                    onClick={() => setPreviewMedia(doc)}
                    className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white cursor-pointer"
                  >
                    <img src={doc.dataUrl} alt={doc.title} className="h-28 w-full object-cover" />
                  </button>
                )}
                <div className="flex items-center gap-2 pt-1">
                  {doc.fileType === 'image' && (
                    <button
                      type="button"
                      onClick={() => setPreviewMedia(doc)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F294A] cursor-pointer"
                    >
                      <Eye className="h-3 w-3 inline mr-1" />
                      Preview
                    </button>
                  )}
                  <a
                    href={doc.dataUrl}
                    download={`${doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${doc.fileType === 'pdf' ? 'pdf' : 'png'}`}
                    className="rounded-lg bg-[#0F294A] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    <Download className="h-3 w-3 inline mr-1" />
                    Download
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Subjects & Faculty + Upcoming Timetable Preview + Notices */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-6 rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-3 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
              Assigned Subjects &amp; Teachers ({academicSubjects.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-200">
            {academicSubjects.length === 0 ? (
              <div className="p-6 text-center text-xs font-medium text-slate-500">
                No subjects assigned to your class &amp; section yet.
              </div>
            ) : (
              academicSubjects.map((sub) => {
                const t = teachers.find((x) => x.id === sub.teacherId) || teacherMap.get(sub.teacherId);
                return (
                  <div key={sub.id} className="px-5 py-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-extrabold text-[#0F294A]">
                        {sub.code} — {sub.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {sub.isLab ? 'Theory + Lab' : 'Theory'} · {sub.lecturesPerWeek} hrs/wk
                      </p>
                    </div>
                    <span className="font-semibold text-[#1D4ED8]">
                      {t?.name || 'TBA'}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                Weekly Lectures ({timetable.filter((e) => !isBreakSubject(subjectMap.get(e.subjectId))).length})
              </h3>
              <p className="text-[11px] font-semibold text-slate-500">
                {student.shift} Shift · {activeShiftWindow}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('notices')}
              className="text-xs font-bold text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Notices ({notices.length})
            </button>
          </div>
          <div className="divide-y divide-slate-200 max-h-80 overflow-y-auto">
            {timetable.length === 0 ? (
              <div className="p-6 text-center text-xs font-medium text-slate-500">
                No lectures scheduled for your section yet. Check back once the timetable is published.
              </div>
            ) : (
              [...timetable]
                .sort((a, b) => {
                  const dayOrder: Record<string, number> = {
                    Monday: 0,
                    Tuesday: 1,
                    Wednesday: 2,
                    Thursday: 3,
                    Friday: 4,
                  };
                  return (dayOrder[a.day] ?? 9) - (dayOrder[b.day] ?? 9) || a.slotIndex - b.slotIndex;
                })
                .map((entry) => {
                  const sub = subjectMap.get(entry.subjectId) || state.subjects.find((s) => s.id === entry.subjectId);
                  const rm = roomMap.get(entry.roomId);
                  const sl = slotMap.get(entry.slotIndex);
                  const isBreakSlot =
                    isBreakSubject(sub) ||
                    entry.subjectId === 'sub-bsit5e-break' ||
                    (entry.day === 'Friday' && entry.slotIndex === 5 && !sub?.code);
                  if (isBreakSlot) {
                    return (
                      <div
                        key={entry.id}
                        className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs bg-amber-50/80 border-l-4 border-l-amber-500"
                      >
                        <div>
                          <p className="font-bold text-amber-900">
                            {entry.day} · {sl?.label || '12:40–01:30'} • JUMMAH BREAK
                          </p>
                          <p className="text-[11px] font-medium text-amber-700">
                            Non-academic prayer break
                          </p>
                        </div>
                        <span className="rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-900">
                          Break
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div key={entry.id} className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-[#0F294A]">
                          {entry.day} · {sl?.label || `Slot ${entry.slotIndex + 1}`}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {sub?.code} {sub?.name}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] font-bold text-slate-700 text-right">
                        {rm?.code || entry.roomId}
                        {rm ? (
                          <span className="ml-1 font-sans text-[10px] font-semibold text-slate-500">
                            • {formatRoomBlockFloor(rm)}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  );
                })
            )}
          </div>
        </section>
      </div>

      {/* Read-Only HEC Allotted Subjects & Credit Hours (Controlled Strictly by University Policy) */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-extrabold text-[#0F294A]">
              Allotted HEC Subjects &amp; Credit Hours (Read-Only)
            </h3>
            <p className="text-xs text-slate-600">
              Credit hours ({totalAllottedCredits} CH) and academic status (
              <strong>{student.academicTag || 'Regular'}</strong>) are allotted strictly per University / HEC curriculum rules.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-mono text-xs font-extrabold text-[#0F294A] tabular-nums">
              {totalAllottedCredits} Total Credit Hours
            </span>
            <span className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-extrabold text-[#1D4ED8]">
              {student.academicTag || 'Regular'}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F1F5F9] font-extrabold text-[#0F294A]">
                <th className="px-4 py-2.5">Code</th>
                <th className="px-4 py-2.5">Subject Name</th>
                <th className="px-4 py-2.5">HEC Format</th>
                <th className="px-4 py-2.5 text-right">Credit Hours</th>
                <th className="px-4 py-2.5">HEC Category / Tag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {allottedCourses.length > 0
                ? allottedCourses.map((c) => {
                    const sub = subjectMap.get(c.subjectId);
                    const labH = sub?.isLab ? sub.labHoursPerWeek ?? sub.lecturesPerWeek : 0;
                    const theoryH = Math.max(0, (sub?.lecturesPerWeek || c.creditHours) - labH);
                    const fmt = sub?.hecCreditFormat || `${theoryH}+${labH}`;
                    return (
                      <tr key={c.subjectId} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-2.5 font-mono font-extrabold text-[#1D4ED8]">{c.code}</td>
                        <td className="px-4 py-2.5 font-bold text-[#0F294A]">{c.name}</td>
                        <td className="px-4 py-2.5 font-mono font-bold text-slate-700">{fmt}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-extrabold text-[#0F294A] tabular-nums">
                          {c.creditHours} CH
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                            {c.tag}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                : academicSubjects.map((sub) => {
                    const labH = sub.isLab ? sub.labHoursPerWeek ?? sub.lecturesPerWeek : 0;
                    const theoryH = Math.max(0, sub.lecturesPerWeek - labH);
                    const ch = sub.creditHours ?? Math.max(1, sub.lecturesPerWeek || 3);
                    const fmt = sub.hecCreditFormat || `${theoryH}+${labH}`;
                    return (
                      <tr key={sub.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-2.5 font-mono font-extrabold text-[#1D4ED8]">{sub.code}</td>
                        <td className="px-4 py-2.5 font-bold text-[#0F294A]">{sub.name}</td>
                        <td className="px-4 py-2.5 font-mono font-bold text-slate-700">{fmt}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-extrabold text-[#0F294A] tabular-nums">
                          {ch} CH
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                            {student.academicTag || 'Regular'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Official Roll Number Slip Modal (Paid Students Only) */}
      {isPaid && showRollSlipModal && rollNumberSlip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  {state.universityName || 'CampusGrid University'} · Official Examination Slip
                </p>
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Roll Number Slip — {rollNumberSlip.slipNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRollSlipModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs">
              <div>
                <p className="text-slate-500">Student Name</p>
                <p className="font-extrabold text-[#0F294A]">{student.name}</p>
              </div>
              <div>
                <p className="text-slate-500">Roll Number</p>
                <p className="font-mono font-extrabold text-[#1D4ED8]">{student.rollNumber}</p>
              </div>
              <div>
                <p className="text-slate-500">Program &amp; Shift</p>
                <p className="font-bold text-[#0F294A]">
                  {academicClass?.name || `Sem ${student.semester}`} · {student.shift}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Fee Clearance</p>
                <p className="font-extrabold text-emerald-700">PAID (#{student.challanNumber})</p>
              </div>
            </div>

            <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#0F294A] text-white font-bold">
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Subject</th>
                  <th className="px-3 py-2">Date · Time</th>
                  <th className="px-3 py-2">Hall</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rollNumberSlip.exams.map((ex) => {
                  const seat = examSeatingPlan.find((sp) => sp.examId === ex.id);
                  return (
                    <tr key={ex.id}>
                      <td className="px-3 py-2 font-mono font-bold text-[#0F294A]">{ex.subjectCode}</td>
                      <td className="px-3 py-2 font-semibold">{ex.subjectName}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {ex.examDate} · {ex.examTime}
                      </td>
                      <td className="px-3 py-2 font-bold text-[#1D4ED8]">
                        {seat ? `${seat.roomCode} · Seat #${seat.seatNumber}` : ex.roomOrHall}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print Roll Slip
              </button>
            </div>
          </div>
        </div>
      )}
      {previewMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold text-[#0F294A]">
                {previewMedia.title}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewMedia(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewMedia.dataUrl}
              alt={previewMedia.title}
              className="w-full rounded-xl border border-slate-200 object-contain max-h-[75vh]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
