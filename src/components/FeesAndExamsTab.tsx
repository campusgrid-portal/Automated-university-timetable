import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AppState,
  ClassMediaDocument,
  CourseRegistrationTag,
  ExamNotification,
  ExamSeatingEntry,
  FeeStatus,
  MobilePushAlert,
  ShiftType,
  StudentAccount,
} from '../types/timetable';
import { getSafeExportPrefix } from '../utils/branding';
import { compressImageFileToDataUrl, readFileAsDataUrl } from '../utils/clientDocumentParser';
import { downloadExamDatesheetAsPdf } from '../utils/timetableExportMedia';

interface FeesAndExamsTabProps {
  state: AppState;
  examNotifications: ExamNotification[];
  allowedDepartmentIds?: string[];
  isSuperAdmin?: boolean;
  onUpdateStudentFeeStatus: (
    studentId: string,
    feeStatus: FeeStatus
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendUnpaidFeeAlerts: () => Promise<{ ok: boolean; sentCount?: number; error?: string }>;
  onCreateExamNotification: (input: {
    title: string;
    examType: 'Midterm' | 'Final' | 'Practical';
    departmentId: string;
    semester: number;
    section?: string;
    subjectCode: string;
    subjectName: string;
    examDate: string;
    examTime: string;
    roomOrHall: string;
    instructions?: string;
  }) => Promise<{
    ok: boolean;
    notifiedPaidCount?: number;
    skippedUnpaidCount?: number;
    mobileAlert?: MobilePushAlert;
    error?: string;
  }>;
  onDeleteExamNotification: (examId: string) => Promise<{ ok: boolean; error?: string }>;
  onCreateStudent?: (payload: {
    rollNumber: string;
    name: string;
    email?: string;
    departmentId: string;
    semester: number;
    section?: string;
    shift?: ShiftType;
    feeStatus: FeeStatus;
    feeAmount?: number;
    password?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onAutoGenerateExamDatesheet?: (payload: {
    examType: 'Midterm' | 'Final' | 'Practical';
    startDate: string;
    departmentId?: string;
    replaceExisting?: boolean;
  }) => Promise<{
    ok: boolean;
    exams?: ExamNotification[];
    seatingPlan?: ExamSeatingEntry[];
    notifiedPaidCount?: number;
    skippedUnpaidCount?: number;
    error?: string;
  }>;
  onUpdateStudentAcademicTag?: (payload: {
    studentId: string;
    academicTag: CourseRegistrationTag;
    retakeSubjectIds?: string[];
  }) => Promise<{ ok: boolean; error?: string }>;
  onUploadExamMedia?: (payload: {
    title: string;
    departmentId: string;
    classId?: string;
    semester: number;
    section: string;
    shift: ShiftType | 'All';
    examType?: 'Midterm' | 'Final' | 'Practical';
    fileType: 'image' | 'pdf';
    mimeType: string;
    dataUrl: string;
    fileSizeBytes: number;
    notes?: string;
  }) => Promise<{ ok: boolean; mobileAlert?: MobilePushAlert; notifiedCount?: number; error?: string }>;
  onDeleteExamMedia?: (mediaId: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenBulkContinuingStudents?: () => void;
  onOpenPromoteStudents?: () => void;
}

export const FeesAndExamsTab: React.FC<FeesAndExamsTabProps> = ({
  state,
  examNotifications,
  allowedDepartmentIds,
  isSuperAdmin = false,
  onUpdateStudentFeeStatus,
  onSendUnpaidFeeAlerts,
  onOpenPromoteStudents,
  onCreateExamNotification,
  onDeleteExamNotification,
  onCreateStudent,
  onAutoGenerateExamDatesheet,
  onUpdateStudentAcademicTag,
  onUploadExamMedia,
  onDeleteExamMedia,
  onOpenBulkContinuingStudents,
}) => {
  const { departments } = state;
  const students = state.students ?? [];
  const seatingPlan = state.examSeatingPlan ?? [];
  const examMedia = state.examMedia ?? [];
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const scopedDeptSet = useMemo(() => {
    if (isSuperAdmin || !allowedDepartmentIds || allowedDepartmentIds.includes('*')) return null;
    return new Set(allowedDepartmentIds);
  }, [isSuperAdmin, allowedDepartmentIds]);

  const [feeFilter, setFeeFilter] = useState<'all' | 'Paid' | 'Unpaid'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [sendingAlerts, setSendingAlerts] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [whatsappBannerText, setWhatsappBannerText] = useState<string | null>(null);

  // Exam notification modal state
  const [showExamModal, setShowExamModal] = useState(false);
  const [exTitle, setExTitle] = useState('Midterm Examination Date Sheet');
  const [exType, setExType] = useState<'Midterm' | 'Final' | 'Practical'>('Midterm');
  const [exDept, setExDept] = useState(
    departments.find((d) => !scopedDeptSet || scopedDeptSet.has(d.id))?.id || departments[0]?.id || 'dept-cs'
  );
  const [exSemester, setExSemester] = useState(1);
  const [exSection, setExSection] = useState('All');
  const [exSubCode, setExSubCode] = useState('CS-101');
  const [exSubName, setExSubName] = useState('Programming Fundamentals');
  const [exDate, setExDate] = useState(() => new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
  const [exTime, setExTime] = useState('09:00 - 11:00');
  const [exHall, setExHall] = useState('Main Exam Hall A');
  const [exInstructions, setExInstructions] = useState('Bring official Student ID & Roll Number Slip.');
  const [savingExam, setSavingExam] = useState(false);

  // Exam Date Sheet Image/PDF Upload Modal state
  const [showExamMediaModal, setShowExamMediaModal] = useState(false);
  const [emTitle, setEmTitle] = useState('');
  const [emDept, setEmDept] = useState(
    departments.find((d) => !scopedDeptSet || scopedDeptSet.has(d.id))?.id || departments[0]?.id || ''
  );
  const [emSemester, setEmSemester] = useState(1);
  const [emSection, setEmSection] = useState('A');
  const [emShift, setEmShift] = useState<ShiftType | 'All'>('All');
  const [emType, setEmType] = useState<'Midterm' | 'Final' | 'Practical'>('Final');
  const [emNotes, setEmNotes] = useState('');
  const [emFileMeta, setEmFileMeta] = useState<{
    fileType: 'image' | 'pdf';
    mimeType: string;
    dataUrl: string;
    fileSizeBytes: number;
    fileName: string;
  } | null>(null);
  const [emSaving, setEmSaving] = useState(false);
  const [emError, setEmError] = useState<string | null>(null);
  const [previewExamMediaDoc, setPreviewExamMediaDoc] = useState<ClassMediaDocument | null>(null);

  // Manual student enrollment modal state
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [stRoll, setStRoll] = useState('');
  const [stName, setStName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [stDept, setStDept] = useState(
    departments.find((d) => !scopedDeptSet || scopedDeptSet.has(d.id))?.id || departments[0]?.id || ''
  );
  const [stSemester, setStSemester] = useState(1);
  const [stSection, setStSection] = useState('A');
  const [stShift, setStShift] = useState<ShiftType>('Morning');
  const [stFeeStatus, setStFeeStatus] = useState<FeeStatus>('Unpaid');
  const [stFeeAmount, setStFeeAmount] = useState(78500);
  const [stPassword, setStPassword] = useState('Student@123');
  const [savingStudent, setSavingStudent] = useState(false);

  // Auto Datesheet & Seating Generator state
  const [dsType, setDsType] = useState<'Midterm' | 'Final' | 'Practical'>('Final');
  const [dsStartDate, setDsStartDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [dsDept, setDsDept] = useState<string>('all');
  const [generatingDs, setGeneratingDs] = useState(false);

  // Admin-only Regular / Repeater / Improver tagging modal
  const [tagModalStudent, setTagModalStudent] = useState<StudentAccount | null>(null);
  const [tagValue, setTagValue] = useState<CourseRegistrationTag>('Regular');
  const [retakeIds, setRetakeIds] = useState<string[]>([]);
  const [savingTag, setSavingTag] = useState(false);

  const scopedStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (scopedDeptSet && !scopedDeptSet.has(s.departmentId)) return false;
      if (feeFilter !== 'all' && s.feeStatus !== feeFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.challanNumber.toLowerCase().includes(q)
      );
    });
  }, [students, scopedDeptSet, feeFilter, searchQuery]);

  const feeSummary = useMemo(() => {
    const base = scopedDeptSet ? students.filter((s) => scopedDeptSet.has(s.departmentId)) : students;
    const paid = base.filter((s) => s.feeStatus === 'Paid');
    const unpaid = base.filter((s) => s.feeStatus === 'Unpaid');
    return {
      total: base.length,
      paidCount: paid.length,
      unpaidCount: unpaid.length,
      collectedAmount: paid.reduce((sum, s) => sum + (s.feeAmount || 0), 0),
      pendingAmount: unpaid.reduce((sum, s) => sum + (s.feeAmount || 0), 0),
    };
  }, [students, scopedDeptSet]);

  const handleToggleFee = async (studentId: string, current: FeeStatus) => {
    const next: FeeStatus = current === 'Paid' ? 'Unpaid' : 'Paid';
    setUpdatingId(studentId);
    const res = await onUpdateStudentFeeStatus(studentId, next);
    setUpdatingId(null);
    if (!res.ok) {
      setStatusBanner(res.error || 'Could not update fee status.');
      return;
    }
    setStatusBanner(
      `Fee status updated to ${next}. Exam Notifications & Roll Number Slip access updated automatically.`
    );
  };

  const handleSendAlerts = async () => {
    setSendingAlerts(true);
    const res = await onSendUnpaidFeeAlerts();
    setSendingAlerts(false);
    if (!res.ok) {
      setStatusBanner(res.error || 'Could not dispatch unpaid fee alerts.');
      return;
    }
    setStatusBanner(`Automatic Fee Alert notices dispatched to ${res.sentCount ?? 0} Unpaid student(s).`);
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingExam(true);
    const res = await onCreateExamNotification({
      title: exTitle,
      examType: exType,
      departmentId: exDept,
      semester: exSemester,
      section: exSection,
      subjectCode: exSubCode,
      subjectName: exSubName,
      examDate: exDate,
      examTime: exTime,
      roomOrHall: exHall,
      instructions: exInstructions,
    });
    setSavingExam(false);
    if (!res.ok) {
      setStatusBanner(res.error || 'Could not publish exam notification.');
      return;
    }
    setShowExamModal(false);
    setWhatsappBannerText(res.mobileAlert?.whatsappText || null);
    setStatusBanner(
      `Exam Notification published (${exSubCode}, Sec ${exSection}): Sent to ${res.notifiedPaidCount ?? 0} Paid student(s); ${res.skippedUnpaidCount ?? 0} Unpaid student(s) excluded.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & KPIs */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
              <span>Fee Clearance Gate &amp; Paid-Only Exam Dispatch</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
              Fee Management &amp; Exam Notifications
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Strict clearance policy: automated Fee Alerts target Unpaid students, while Exam Date Sheets &amp; Roll Number Slips unlock strictly for Paid students.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSendAlerts}
              disabled={sendingAlerts || feeSummary.unpaidCount === 0}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Bell className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              {sendingAlerts
                ? 'Sending...'
                : `Fee Alerts (${feeSummary.unpaidCount})`}
            </button>

            {onOpenBulkContinuingStudents && (
              <button
                type="button"
                onClick={onOpenBulkContinuingStudents}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-300 bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer whitespace-nowrap"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                Bulk Existing Students
              </button>
            )}

            {onCreateStudent && (
              <button
                type="button"
                onClick={() => {
                  if (!stDept && departments[0]?.id) setStDept(departments[0].id);
                  setShowStudentModal(true);
                }}
                disabled={departments.length === 0}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                Add Student
              </button>
            )}

            {onUploadExamMedia && (
              <button
                type="button"
                onClick={() => {
                  const defaultDept =
                    departments.find((d) => !scopedDeptSet || scopedDeptSet.has(d.id))?.id ||
                    departments[0]?.id ||
                    '';
                  setEmDept(defaultDept);
                  setEmTitle(`${deptMap.get(defaultDept)?.code || 'Class'} Sem ${emSemester} Sec ${emSection} ${emType} Date Sheet`);
                  setEmFileMeta(null);
                  setEmError(null);
                  setShowExamMediaModal(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Upload Date Sheet (Image/PDF)
              </button>
            )}

            {onOpenPromoteStudents && (
              <button
                type="button"
                onClick={onOpenPromoteStudents}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer whitespace-nowrap"
              >
                <GraduationCap className="h-4 w-4" aria-hidden="true" />
                Promote Students
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowExamModal(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Publish Exam
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-slate-200 pt-4 text-xs">
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="font-semibold text-slate-500">Fee Cleared (Paid)</p>
            <p className="mt-1 font-display text-xl font-extrabold text-emerald-700 tabular-nums">
              {feeSummary.paidCount} / {feeSummary.total}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="font-semibold text-slate-500">Fee Pending (Unpaid)</p>
            <p className="mt-1 font-display text-xl font-extrabold text-rose-700 tabular-nums">
              {feeSummary.unpaidCount}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="font-semibold text-slate-500">Collected Amount</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#0F294A] tabular-nums">
              PKR {feeSummary.collectedAmount.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="font-semibold text-slate-500">Receivable Balance</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#D97706] tabular-nums">
              PKR {feeSummary.pendingAmount.toLocaleString()}
            </p>
          </div>
        </div>
      </section>

      {statusBanner && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-3 text-xs font-bold text-[#0F294A]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
            <span>{statusBanner}</span>
          </div>
          <div className="flex items-center gap-2">
            {whatsappBannerText && (
              <a
                href={`https://wa.me/?text=${encodeURIComponent(whatsappBannerText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-800"
              >
                Share on WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setStatusBanner(null);
                setWhatsappBannerText(null);
              }}
              className="rounded-lg p-1 text-[#1D4ED8] hover:bg-blue-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Auto Clash-Free Exam Datesheet & Paid-Only Room Seating Generator */}
      {onAutoGenerateExamDatesheet && (
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F294A] text-amber-300">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                  Auto Clash-Free Exam Datesheet &amp; Seating Plan Generator
                </h3>
                <p className="text-[11px] text-slate-500">
                  Schedules zero-overlap Midterm/Final dates and assigns room seat numbers strictly for Paid students.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Datesheet exam type"
                value={dsType}
                onChange={(e) => setDsType(e.target.value as 'Midterm' | 'Final' | 'Practical')}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-[#F8FAFC] px-2.5 text-xs font-bold text-[#0F294A]"
              >
                <option value="Midterm">Midterm</option>
                <option value="Final">Final Exam</option>
                <option value="Practical">Practical</option>
              </select>
              <input
                type="date"
                aria-label="Datesheet start date"
                value={dsStartDate}
                onChange={(e) => setDsStartDate(e.target.value)}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-[#F8FAFC] px-2.5 text-xs font-bold text-[#0F294A] tabular-nums"
              />
              <select
                aria-label="Datesheet department scope"
                value={dsDept}
                onChange={(e) => setDsDept(e.target.value)}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-[#F8FAFC] px-2.5 text-xs font-bold text-[#0F294A]"
              >
                <option value="all">All Departments</option>
                {departments
                  .filter((d) => !scopedDeptSet || scopedDeptSet.has(d.id))
                  .map((d) => (
                    <option key={d.id} value={d.id}>{d.code} · {d.name}</option>
                  ))}
              </select>
              <button
                type="button"
                disabled={generatingDs}
                onClick={async () => {
                  setGeneratingDs(true);
                  const res = await onAutoGenerateExamDatesheet({
                    examType: dsType,
                    startDate: dsStartDate,
                    departmentId: dsDept === 'all' ? undefined : dsDept,
                    replaceExisting: true,
                  });
                  setGeneratingDs(false);
                  if (!res.ok) {
                    setStatusBanner(res.error || 'Could not generate exam datesheet.');
                    return;
                  }
                  setStatusBanner(
                    `Generated ${res.exams?.length ?? 0} clash-free ${dsType} papers & ${res.seatingPlan?.length ?? 0} Paid-student seats (${res.skippedUnpaidCount ?? 0} Unpaid excluded).`
                  );
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 text-xs font-extrabold text-white hover:bg-[#0F294A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {generatingDs ? 'Generating...' : 'Generate Datesheet & Seating'}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-12">
        {/* Student Fee Ledger */}
        <section className="2xl:col-span-7 rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
          <div className="border-b border-slate-200 bg-[#F8FAFC] p-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
              Student Tuition Ledger ({scopedStudents.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Roll # or Name..."
                  className="min-h-[34px] w-36 sm:w-44 rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-xs font-medium text-[#0F172A]"
                />
              </div>
              <select
                value={feeFilter}
                onChange={(e) => setFeeFilter(e.target.value as 'all' | 'Paid' | 'Unpaid')}
                className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F294A]"
              >
                <option value="all">All Fees</option>
                <option value="Paid">Paid Only</option>
                <option value="Unpaid">Unpaid Only</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F1F5F9] font-extrabold text-[#0F294A]">
                  <th className="px-3 py-2.5">Student</th>
                  <th className="px-3 py-2.5">Challan #</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">Status · Exam Access</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {scopedStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs font-medium text-slate-500">
                      No students found matching the selected filters. Add or import students to manage fee clearances.
                    </td>
                  </tr>
                ) : (
                  scopedStudents.map((stu) => {
                    const isPaid = stu.feeStatus === 'Paid';
                    return (
                      <tr key={stu.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-2.5 min-w-[170px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-extrabold text-[#0F294A]">{stu.name}</p>
                            {stu.status === 'Graduated' && (
                              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                                Graduated / Alumni
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-slate-500">
                            {stu.rollNumber} · {deptMap.get(stu.departmentId)?.code || stu.departmentId} · Sem {stu.semester} {stu.section}
                          </p>
                          <p className="mt-0.5 text-[10px] font-bold text-[#1D4ED8]">
                            HEC Tag: {stu.academicTag || 'Regular'}
                            {stu.retakeSubjectIds && stu.retakeSubjectIds.length > 0
                              ? ` · ${stu.retakeSubjectIds.length} Extra/Repeat Subject(s)`
                              : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          {stu.challanNumber}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-[#0F294A] tabular-nums whitespace-nowrap">
                          PKR {(stu.feeAmount || 0).toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-extrabold ${
                              isPaid ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {stu.feeStatus}
                          </span>
                          <span className="text-slate-400"> · </span>
                          <span className="text-[11px] text-slate-600">
                            {isPaid ? 'Exam Unlocked' : 'Exam Blocked'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {onUpdateStudentAcademicTag && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTagModalStudent(stu);
                                  setTagValue(stu.academicTag || 'Regular');
                                  setRetakeIds([...(stu.retakeSubjectIds ?? [])]);
                                }}
                                className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-extrabold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                              >
                                Tag / Repeater
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={updatingId === stu.id}
                              onClick={() => handleToggleFee(stu.id, stu.feeStatus)}
                              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                                isPaid
                                  ? 'border border-slate-300 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700'
                                  : 'bg-emerald-700 text-white hover:bg-emerald-800'
                              }`}
                            >
                              {updatingId === stu.id
                                ? 'Saving...'
                                : isPaid
                                ? 'Mark Unpaid'
                                : 'Mark Paid'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Published Exam Notifications (Paid-Only Visibility) */}
        <section className="lg:col-span-5 rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
          <div className="border-b border-[#1E3F72] bg-[#0F294A] px-5 py-3.5 flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-white">
              Published Exam Date Sheet ({examNotifications.length})
            </h3>
            <div className="flex items-center gap-2">
              {examNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadExamDatesheetAsPdf({
                      state,
                      exams: examNotifications,
                      title: 'Official University Exam Date Sheet',
                      filename: `${getSafeExportPrefix(state)}_Exam_Datesheet.pdf`,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25 cursor-pointer"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  PDF
                </button>
              )}
              <span className="text-[11px] font-semibold text-amber-200">
                Paid Students Only
              </span>
            </div>
          </div>

          <div className="divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
            {examNotifications.length === 0 ? (
              <div className="p-8 text-center text-xs font-medium text-slate-500">
                No exam notifications published yet.
              </div>
            ) : (
              examNotifications.map((ex) => {
                const cohort = students.filter(
                  (s) =>
                    s.departmentId === ex.departmentId &&
                    s.semester === ex.semester &&
                    (!ex.section || ex.section === 'All' || (s.section || 'A') === ex.section)
                );
                const paidCnt = cohort.filter((s) => s.feeStatus === 'Paid').length;
                const unpaidCnt = cohort.length - paidCnt;
                return (
                  <div key={ex.id} className="p-4 space-y-1.5 hover:bg-[#F8FAFC]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-[#0F294A]">
                          {ex.subjectCode} — {ex.subjectName}
                        </p>
                        <p className="text-[11px] font-semibold text-[#1D4ED8]">
                          {ex.examType} · {deptMap.get(ex.departmentId)?.code} · Sem {ex.semester}
                          {ex.section && ex.section !== 'All' ? ` · Sec ${ex.section}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteExamNotification(ex.id)}
                        className="rounded-lg p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        aria-label={`Delete exam ${ex.subjectCode}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="font-mono text-[11px] text-slate-700 tabular-nums">
                      {ex.examDate} · {ex.examTime} · {ex.roomOrHall}
                    </p>
                    <p className="text-[11px] font-bold text-slate-600">
                      Visible to <span className="text-emerald-700">{paidCnt} Paid</span> · Blocked for{' '}
                      <span className="text-rose-700">{unpaidCnt} Unpaid</span>
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Uploaded Class-Scoped Exam Date Sheet Media (Image / PDF — Paid Students Only) */}
      {(examMedia.length > 0 || onUploadExamMedia) && (
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-md shadow-slate-900/5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                Class-Specific Exam Date Sheet Media ({examMedia.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Uploaded exam date sheet images &amp; PDFs are visible strictly to Paid students of that exact class &amp; section.
              </p>
            </div>
          </div>
          {examMedia.length === 0 ? (
            <p className="text-xs text-slate-500">
              No exam date sheet files uploaded yet. Click &quot;Upload Date Sheet (Image/PDF)&quot; above to attach an official date sheet for any class/section.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {examMedia.map((doc) => {
                const cohort = students.filter(
                  (s) =>
                    s.departmentId === doc.departmentId &&
                    s.semester === doc.semester &&
                    (doc.section === 'All' || (s.section || 'A') === doc.section)
                );
                const paidCnt = cohort.filter((s) => s.feeStatus === 'Paid').length;
                const unpaidCnt = cohort.length - paidCnt;
                return (
                  <article
                    key={doc.id}
                    className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold text-[#0F294A]">{doc.title}</p>
                          <p className="text-[11px] font-semibold text-[#1D4ED8]">
                            {doc.examType || 'Exam'} · {deptMap.get(doc.departmentId)?.code || doc.departmentId} · Sem {doc.semester} · Sec {doc.section}
                          </p>
                        </div>
                        <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#0F294A]">
                          {doc.fileType}
                        </span>
                      </div>
                      {doc.fileType === 'image' ? (
                        <button
                          type="button"
                          onClick={() => setPreviewExamMediaDoc(doc)}
                          className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white cursor-pointer"
                        >
                          <img src={doc.dataUrl} alt={doc.title} className="h-28 w-full object-cover" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                          <FileText className="h-5 w-5 text-rose-600 shrink-0" aria-hidden="true" />
                          <span className="font-semibold text-slate-700">
                            PDF Date Sheet ({Math.max(1, Math.round(doc.fileSizeBytes / 1024))} KB)
                          </span>
                        </div>
                      )}
                      <p className="text-[11px] font-bold text-slate-600">
                        Unlocked for <span className="text-emerald-700">{paidCnt} Paid</span> · Blocked for{' '}
                        <span className="text-rose-700">{unpaidCnt} Unpaid</span>
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                      <div className="flex items-center gap-1.5">
                        {doc.fileType === 'image' && (
                          <button
                            type="button"
                            onClick={() => setPreviewExamMediaDoc(doc)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F294A] cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            View
                          </button>
                        )}
                        <a
                          href={doc.dataUrl}
                          download={`${doc.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${doc.fileType === 'pdf' ? 'pdf' : 'png'}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0F294A] px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          <Download className="h-3 w-3" />
                          Save
                        </a>
                      </div>
                      {onDeleteExamMedia && (
                        <button
                          type="button"
                          onClick={() => void onDeleteExamMedia(doc.id)}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label={`Delete ${doc.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Paid-Only Roll-Number-Wise Exam Room Seating Plan */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
              Roll-Number-Wise Exam Room Seating Plan ({seatingPlan.length} Verified Seats)
            </h3>
            <p className="text-[11px] text-slate-500">
              Only Paid students receive seat assignments; {feeSummary.unpaidCount} Unpaid student(s) blocked until fee clearance.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F1F5F9] font-extrabold text-[#0F294A]">
                <th className="px-4 py-2.5">Roll No</th>
                <th className="px-4 py-2.5">Student</th>
                <th className="px-4 py-2.5">Paper</th>
                <th className="px-4 py-2.5">Date · Time</th>
                <th className="px-4 py-2.5">Hall / Room</th>
                <th className="px-4 py-2.5 text-right">Seat #</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {seatingPlan.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500 font-medium">
                    Click &quot;Generate Datesheet &amp; Seating&quot; above to build Roll-Number-wise hall allocations for Paid students.
                  </td>
                </tr>
              ) : (
                seatingPlan
                  .filter((s) => !scopedDeptSet || scopedDeptSet.has(s.departmentId))
                  .slice(0, 60)
                  .map((seat) => (
                    <tr key={seat.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2 font-mono font-extrabold text-[#1D4ED8]">{seat.rollNumber}</td>
                      <td className="px-4 py-2 font-bold text-[#0F294A]">{seat.studentName}</td>
                      <td className="px-4 py-2 font-semibold">{seat.subjectCode} · {seat.subjectName}</td>
                      <td className="px-4 py-2 font-mono text-slate-600 tabular-nums">{seat.examDate} · {seat.examTime}</td>
                      <td className="px-4 py-2 font-bold text-[#0F294A]">{seat.roomCode}</td>
                      <td className="px-4 py-2 text-right font-mono font-extrabold text-emerald-700">#{seat.seatNumber}</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create Exam Notification Modal */}
      {showExamModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                Publish Paid-Only Exam Notification
              </h3>
              <button
                type="button"
                onClick={() => setShowExamModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706] mt-0.5" aria-hidden="true" />
              <span>
                Only students with <strong>Fee Status = Paid</strong> will receive this notification and view it in their Exam Date Sheet &amp; Roll Number Slip.
              </span>
            </div>

            <form onSubmit={handleCreateExam} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Exam Title *</label>
                  <input
                    type="text"
                    required
                    value={exTitle}
                    onChange={(e) => setExTitle(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Exam Type *</label>
                  <select
                    value={exType}
                    onChange={(e) => setExType(e.target.value as 'Midterm' | 'Final' | 'Practical')}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold"
                  >
                    <option value="Midterm">Midterm</option>
                    <option value="Final">Final</option>
                    <option value="Practical">Practical</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Department *</label>
                  <select
                    value={exDept}
                    onChange={(e) => setExDept(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold"
                  >
                    {departments
                      .filter((d) => !scopedDeptSet || scopedDeptSet.has(d.id))
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Semester *</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    required
                    value={exSemester}
                    onChange={(e) => setExSemester(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Target Section</label>
                  <select
                    value={exSection}
                    onChange={(e) => setExSection(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold"
                  >
                    <option value="All">All Sections</option>
                    {['A', 'B', 'C', 'D', 'E'].map((s) => (
                      <option key={s} value={s}>
                        Section {s} Only
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Subject Code *</label>
                  <input
                    type="text"
                    required
                    value={exSubCode}
                    onChange={(e) => setExSubCode(e.target.value.toUpperCase())}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Subject Name *</label>
                  <input
                    type="text"
                    required
                    value={exSubName}
                    onChange={(e) => setExSubName(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Exam Date *</label>
                  <input
                    type="date"
                    required
                    value={exDate}
                    onChange={(e) => setExDate(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Time Window *</label>
                  <input
                    type="text"
                    required
                    value={exTime}
                    onChange={(e) => setExTime(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">Exam Hall / Room *</label>
                <input
                  type="text"
                  required
                  value={exHall}
                  onChange={(e) => setExHall(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">Instructions</label>
                <input
                  type="text"
                  value={exInstructions}
                  onChange={(e) => setExInstructions(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-medium"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowExamModal(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingExam}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingExam ? 'Publishing...' : 'Publish & Notify Paid Students'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showStudentModal && onCreateStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                Enroll Student &amp; Assign Class/Section
              </h3>
              <button
                type="button"
                onClick={() => setShowStudentModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingStudent(true);
                const res = await onCreateStudent({
                  rollNumber: stRoll,
                  name: stName,
                  email: stEmail || undefined,
                  departmentId: stDept || departments[0]?.id || '',
                  semester: stSemester,
                  section: stSection,
                  shift: stShift,
                  feeStatus: stFeeStatus,
                  feeAmount: stFeeAmount,
                  password: stPassword || undefined,
                });
                setSavingStudent(false);
                if (!res.ok) {
                  setStatusBanner(res.error || 'Could not enroll student.');
                  return;
                }
                setShowStudentModal(false);
                setStRoll('');
                setStName('');
                setStEmail('');
                setStatusBanner(`Enrolled ${stName} (${stRoll.toUpperCase()}) with Fee Status = ${stFeeStatus}.`);
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Roll Number *</label>
                  <input
                    type="text"
                    required
                    value={stRoll}
                    onChange={(e) => setStRoll(e.target.value.toUpperCase())}
                    placeholder="e.g. BSCS-F26-011"
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Student Full Name *</label>
                  <input
                    type="text"
                    required
                    value={stName}
                    onChange={(e) => setStName(e.target.value)}
                    placeholder="e.g. Hamza Tariq"
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Department *</label>
                  <select
                    value={stDept}
                    onChange={(e) => setStDept(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold"
                  >
                    {departments
                      .filter((d) => !scopedDeptSet || scopedDeptSet.has(d.id))
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Email (Optional)</label>
                  <input
                    type="email"
                    value={stEmail}
                    onChange={(e) => setStEmail(e.target.value)}
                    placeholder="student@campusgrid.edu"
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Semester *</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    required
                    value={stSemester}
                    onChange={(e) => setStSemester(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Section *</label>
                  <input
                    type="text"
                    required
                    value={stSection}
                    onChange={(e) => setStSection(e.target.value.toUpperCase())}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Shift</label>
                  <select
                    value={stShift}
                    onChange={(e) => setStShift(e.target.value as ShiftType)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold"
                  >
                    <option value="Morning">Morning</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Fee Status *</label>
                  <select
                    value={stFeeStatus}
                    onChange={(e) => setStFeeStatus(e.target.value as FeeStatus)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold"
                  >
                    <option value="Paid">Paid (Exam Slip Unlocked)</option>
                    <option value="Unpaid">Unpaid (Fee Alert Active)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Fee Amount (PKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={stFeeAmount}
                    onChange={(e) => setStFeeAmount(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Portal Password</label>
                  <input
                    type="text"
                    value={stPassword}
                    onChange={(e) => setStPassword(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-mono font-bold"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStudentModal(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingStudent ? 'Saving...' : 'Enroll Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-Only Student Academic Tag (Regular / Repeater / Improver) & Retake Subjects Modal */}
      {tagModalStudent && onUpdateStudentAcademicTag && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Admin HEC Registration Tag &amp; Repeat Subjects
                </h3>
                <p className="text-xs text-slate-500">
                  {tagModalStudent.name} ({tagModalStudent.rollNumber}) · Students cannot change credit hours or tags.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTagModalStudent(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingTag(true);
                const res = await onUpdateStudentAcademicTag({
                  studentId: tagModalStudent.id,
                  academicTag: tagValue,
                  retakeSubjectIds: tagValue === 'Regular' ? [] : retakeIds,
                });
                setSavingTag(false);
                if (!res.ok) {
                  setStatusBanner(res.error || 'Could not update student HEC tag.');
                  return;
                }
                setStatusBanner(
                  `Updated ${tagModalStudent.rollNumber} to ${tagValue}${
                    tagValue !== 'Regular' ? ` (${retakeIds.length} repeat/improve subject(s))` : ''
                  }.`
                );
                setTagModalStudent(null);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  HEC Student Standing
                </label>
                <select
                  value={tagValue}
                  onChange={(e) => setTagValue(e.target.value as CourseRegistrationTag)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-[#0F294A]"
                >
                  <option value="Regular">Regular (Standard HEC Semester Load)</option>
                  <option value="Repeater">Repeater (Assign Failed/Repeat Subjects)</option>
                  <option value="Improver">Improver (Assign Grade-Improvement Subjects)</option>
                </select>
              </div>

              {tagValue !== 'Regular' && (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-[#0F294A]">
                    Extra / Repeat Department Subjects
                  </label>
                  <div className="max-h-52 overflow-y-auto space-y-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
                    {state.subjects
                      .filter((s) => s.departmentId === tagModalStudent.departmentId)
                      .map((sub) => {
                        const checked = retakeIds.includes(sub.id);
                        return (
                          <label
                            key={sub.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs cursor-pointer"
                          >
                            <span className="flex items-center gap-2 font-bold text-[#0F294A]">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setRetakeIds((prev) => Array.from(new Set([...prev, sub.id])));
                                  } else {
                                    setRetakeIds((prev) => prev.filter((id) => id !== sub.id));
                                  }
                                }}
                                className="h-4 w-4 accent-[#0F294A]"
                              />
                              {sub.code} — {sub.name}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-[#1D4ED8]">
                              Sem {sub.semester} · {sub.hecCreditFormat || `${sub.lecturesPerWeek}+0`}
                            </span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTagModalStudent(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTag}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  {savingTag ? 'Saving...' : 'Save HEC Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Class Exam Date Sheet Image / PDF Modal (Paid-Only Gate) */}
      {showExamMediaModal && onUploadExamMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Upload Exam Date Sheet (Image / PDF)
                </h3>
                <p className="text-xs text-slate-600">
                  Only <strong>Paid</strong> students of the tagged Department, Semester, and Section receive this file &amp; alert.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExamMediaModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!emFileMeta) {
                  setEmError('Please select a PNG, JPG, or PDF date sheet file.');
                  return;
                }
                setEmSaving(true);
                setEmError(null);
                const res = await onUploadExamMedia({
                  title: emTitle.trim() || `${deptMap.get(emDept)?.code || 'Class'} Sem ${emSemester} Sec ${emSection} ${emType} Date Sheet`,
                  departmentId: emDept,
                  semester: emSemester,
                  section: emSection,
                  shift: emShift,
                  examType: emType,
                  fileType: emFileMeta.fileType,
                  mimeType: emFileMeta.mimeType,
                  dataUrl: emFileMeta.dataUrl,
                  fileSizeBytes: emFileMeta.fileSizeBytes,
                  notes: emNotes.trim() || undefined,
                });
                setEmSaving(false);
                if (!res.ok) {
                  setEmError(res.error || 'Could not upload exam date sheet.');
                  return;
                }
                setShowExamMediaModal(false);
                setWhatsappBannerText(res.mobileAlert?.whatsappText || null);
                setStatusBanner(
                  `Uploaded ${emType} Date Sheet for ${deptMap.get(emDept)?.code || emDept} Sem ${emSemester} Sec ${emSection}. Notified ${res.notifiedCount ?? 0} Paid student(s); Unpaid students remain blocked.`
                );
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Date Sheet Title *</label>
                <input
                  type="text"
                  required
                  value={emTitle}
                  onChange={(e) => setEmTitle(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0F294A] mb-1">Department</label>
                  <select
                    value={emDept}
                    onChange={(e) => setEmDept(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 font-bold"
                  >
                    {departments
                      .filter((d) => !scopedDeptSet || scopedDeptSet.has(d.id))
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code} · {d.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#0F294A] mb-1">Exam Type</label>
                  <select
                    value={emType}
                    onChange={(e) => setEmType(e.target.value as 'Midterm' | 'Final' | 'Practical')}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 font-bold"
                  >
                    <option value="Midterm">Midterm</option>
                    <option value="Final">Final</option>
                    <option value="Practical">Practical</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#0F294A] mb-1">Semester</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={emSemester}
                    onChange={(e) => setEmSemester(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#0F294A] mb-1">Section</label>
                  <select
                    value={emSection}
                    onChange={(e) => setEmSection(e.target.value)}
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
                    value={emShift}
                    onChange={(e) => setEmShift(e.target.value as ShiftType | 'All')}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 font-bold"
                  >
                    <option value="All">All Shifts</option>
                    <option value="Morning">Morning</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Date Sheet File (PNG / JPG / PDF) *</label>
                <input
                  type="file"
                  accept="image/*,application/pdf,.pdf,.png,.jpg,.jpeg"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setEmError(null);
                    try {
                      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
                        const dataUrl = await readFileAsDataUrl(file, 3 * 1024 * 1024);
                        setEmFileMeta({
                          fileType: 'pdf',
                          mimeType: 'application/pdf',
                          dataUrl,
                          fileSizeBytes: file.size,
                          fileName: file.name,
                        });
                      } else {
                        const compressed = await compressImageFileToDataUrl(file, 1400, 0.82);
                        setEmFileMeta({
                          fileType: 'image',
                          mimeType: compressed.mimeType,
                          dataUrl: compressed.dataUrl,
                          fileSizeBytes: compressed.fileSizeBytes,
                          fileName: file.name,
                        });
                      }
                    } catch (err) {
                      setEmError(err instanceof Error ? err.message : 'Could not read selected file.');
                    }
                  }}
                  className="w-full rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-3 text-xs"
                />
                {emFileMeta && (
                  <p className="mt-1 text-[11px] font-bold text-emerald-700">
                    Ready: {emFileMeta.fileName} ({Math.max(1, Math.round(emFileMeta.fileSizeBytes / 1024))} KB)
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Instructions / Remarks (Optional)</label>
                <input
                  type="text"
                  value={emNotes}
                  onChange={(e) => setEmNotes(e.target.value)}
                  placeholder="e.g. Reporting time 08:30 AM with verified fee slip"
                  className="w-full min-h-[36px] rounded-xl border border-slate-300 px-3"
                />
              </div>

              {emError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-bold text-rose-700">
                  {emError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowExamMediaModal(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={emSaving || !emFileMeta}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  {emSaving ? 'Publishing...' : 'Publish Paid-Only Date Sheet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewExamMediaDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold text-[#0F294A]">
                {previewExamMediaDoc.title}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewExamMediaDoc(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewExamMediaDoc.dataUrl}
              alt={previewExamMediaDoc.title}
              className="w-full rounded-xl border border-slate-200 object-contain max-h-[75vh]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
