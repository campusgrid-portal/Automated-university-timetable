import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  FileText,
  GraduationCap,
  Lock,
  Printer,
  X,
} from 'lucide-react';
import { getEffectiveTimeSlots, type ActiveTab, type AppState, type StudentPortalData } from '../types/timetable';

interface StudentPortalDashboardProps {
  state: AppState;
  portalData: StudentPortalData | null;
  isLoading: boolean;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const StudentPortalDashboard: React.FC<StudentPortalDashboardProps> = ({
  state,
  portalData,
  isLoading,
  onNavigateTab,
}) => {
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);
  const slotMap = useMemo(() => new Map(effectiveSlots.map((s) => [s.index, s])), [effectiveSlots]);
  const teacherMap = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);
  const subjectMap = useMemo(() => new Map(state.subjects.map((s) => [s.id, s])), [state.subjects]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r])), [state.rooms]);
  const [showRollSlipModal, setShowRollSlipModal] = useState(false);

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
  } = portalData;
  const isPaid = student.feeStatus === 'Paid' && !examAccessBlocked;
  const totalAttendanceSessions = attendanceSummary.reduce((sum, item) => sum + item.totalClasses, 0);
  const attendedSessions = attendanceSummary.reduce(
    (sum, item) => sum + item.presentCount + item.lateCount,
    0
  );
  const overallAttendancePct =
    totalAttendanceSessions > 0 ? Math.round((attendedSessions / totalAttendanceSessions) * 100) : 100;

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
              {academicClass?.name || `Semester ${student.semester}`} · Section {section?.name || student.section} · {student.shift} Shift · {state.academicTerm || 'Fall 2026'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('timetable')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              Full Class Timetable
            </button>
            {isPaid && rollNumberSlip && (
              <button
                type="button"
                onClick={() => setShowRollSlipModal(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                <FileText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                View Roll Number Slip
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
      </section>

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
          <div className="border-b border-[#1E3F72] bg-[#0F294A] px-5 py-3.5 flex items-center justify-between">
            <h3 className="font-display text-sm font-extrabold text-white">
              Exam Notifications &amp; Date Sheet
            </h3>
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

          {!isPaid ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600 border border-rose-200">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <h4 className="font-display text-base font-extrabold text-[#0F294A]">
                Exam Notifications Restricted (Fee Unpaid)
              </h4>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-600">
                University policy restricts Exam Date Sheets, hall allocations, and Roll Number Slips exclusively to students whose Fee Status is <strong>Paid</strong>.
              </p>
            </div>
          ) : examNotifications.length === 0 ? (
            <div className="p-8 text-center text-xs font-medium text-slate-500">
              Your fee is Paid. No upcoming exams are posted for your semester yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {examNotifications.map((ex) => (
                <div key={ex.id} className="p-4 flex flex-wrap items-center justify-between gap-2 hover:bg-[#F8FAFC]">
                  <div>
                    <p className="text-xs font-extrabold text-[#0F294A]">
                      {ex.subjectCode} — {ex.subjectName}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {ex.title} ({ex.examType}) · {ex.roomOrHall}
                    </p>
                  </div>
                  <div className="text-right font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                    <p>{ex.examDate}</p>
                    <p className="text-[11px] text-slate-600">{ex.examTime}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Subjects & Faculty + Upcoming Timetable Preview + Notices */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-6 rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-3 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
              Assigned Subjects &amp; Teachers ({subjects.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-200">
            {subjects.map((sub) => {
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
            })}
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
              Weekly Lectures ({timetable.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('notices')}
              className="text-xs font-bold text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Notices ({notices.length})
            </button>
          </div>
          <div className="divide-y divide-slate-200 max-h-72 overflow-y-auto">
            {timetable.slice(0, 8).map((entry) => {
              const sub = subjectMap.get(entry.subjectId);
              const rm = roomMap.get(entry.roomId);
              const sl = slotMap.get(entry.slotIndex);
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
                  <span className="font-mono text-[11px] font-bold text-slate-700">
                    {rm?.code || entry.roomId}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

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
                {rollNumberSlip.exams.map((ex) => (
                  <tr key={ex.id}>
                    <td className="px-3 py-2 font-mono font-bold text-[#0F294A]">{ex.subjectCode}</td>
                    <td className="px-3 py-2 font-semibold">{ex.subjectName}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {ex.examDate} · {ex.examTime}
                    </td>
                    <td className="px-3 py-2 font-bold text-[#1D4ED8]">{ex.roomOrHall}</td>
                  </tr>
                ))}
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
    </div>
  );
};
