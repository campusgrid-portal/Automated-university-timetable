import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileCheck2,
  FileText,
  Globe,
  Link2,
  Plus,
  Printer,
  Search,
  Send,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AdmissionApplication,
  AppState,
  MobilePushAlert,
  SemesterPackageSummary,
  ShiftType,
  StudentAccount,
} from '../types/timetable';

interface AdmissionFormProps {
  state: AppState;
  onSubmitApplication: (payload: {
    fullName: string;
    email: string;
    phone: string;
    cnicOrId: string;
    departmentId: string;
    preferredShift: ShiftType;
    marksObtained: number;
    totalMarks: number;
    documentsSubmitted: { transcript: boolean; idCard: boolean; photo: boolean };
  }) => Promise<{ ok: boolean; application?: AdmissionApplication; error?: string }>;
  onClose?: () => void;
}

export const AdmissionApplicationForm: React.FC<AdmissionFormProps> = ({
  state,
  onSubmitApplication,
  onClose,
}) => {
  const { departments } = state;
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [cnicOrId, setCnicOrId] = useState('');
  const [departmentId, setDepartmentId] = useState(departments[0]?.id || 'dept-cs');
  const [preferredShift, setPreferredShift] = useState<ShiftType>('Morning');
  const [marksObtained, setMarksObtained] = useState(910);
  const [totalMarks, setTotalMarks] = useState(1100);
  const [docTranscript, setDocTranscript] = useState(true);
  const [docIdCard, setDocIdCard] = useState(true);
  const [docPhoto, setDocPhoto] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdApp, setCreatedApp] = useState<AdmissionApplication | null>(null);

  const computedPct = useMemo(() => {
    const t = Math.max(1, Number(totalMarks) || 1100);
    const m = Math.max(0, Math.min(t, Number(marksObtained) || 0));
    return Math.round((m / t) * 10000) / 100;
  }, [marksObtained, totalMarks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await onSubmitApplication({
      fullName,
      email,
      phone,
      cnicOrId,
      departmentId,
      preferredShift,
      marksObtained: Number(marksObtained) || 0,
      totalMarks: Number(totalMarks) || 1100,
      documentsSubmitted: {
        transcript: docTranscript,
        idCard: docIdCard,
        photo: docPhoto,
      },
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not submit admission application.');
      return;
    }
    if (res.application) {
      setCreatedApp(res.application);
    }
  };

  if (createdApp) {
    const deptName = departments.find((d) => d.id === createdApp.departmentId)?.name || createdApp.departmentId;
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-display text-base font-extrabold text-[#0F294A]">
                Admission Application Received ({createdApp.applicationCode})
              </h3>
              <p className="mt-1 text-xs text-slate-700">
                {createdApp.fullName} · {deptName} ({createdApp.preferredShift} Shift) · Aggregate{' '}
                <strong className="tabular-nums">{createdApp.percentage}%</strong>. Documents are queued for automated merit verification and seat allocation.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setCreatedApp(null);
              setFullName('');
              setEmail('');
              setPhone('');
              setCnicOrId('');
            }}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            Submit Another Application
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
            >
              Done
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-bold text-[#0F294A] mb-1">
            Applicant Full Name *
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Hamza Tariq"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#0F294A] mb-1">
            Email Address *
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="applicant@example.com"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#0F294A] mb-1">Phone Number</label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0300-1234567"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#0F294A] mb-1">CNIC / National ID</label>
          <input
            type="text"
            value={cnicOrId}
            onChange={(e) => setCnicOrId(e.target.value)}
            placeholder="35202-1234567-1"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-bold text-[#0F294A] mb-1">
            Target Department *
          </label>
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-[#0F294A] mb-1">
            Preferred Shift *
          </label>
          <select
            value={preferredShift}
            onChange={(e) => setPreferredShift(e.target.value as ShiftType)}
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          >
            <option value="Morning">Morning Shift</option>
            <option value="Evening">Evening Shift</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-bold text-[#0F294A] mb-1">Marks Obtained *</label>
          <input
            type="number"
            min={0}
            max={totalMarks}
            required
            value={marksObtained}
            onChange={(e) => setMarksObtained(Number(e.target.value))}
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-[#0F172A] tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#0F294A] mb-1">Total Marks *</label>
          <input
            type="number"
            min={100}
            max={2000}
            required
            value={totalMarks}
            onChange={(e) => setTotalMarks(Number(e.target.value))}
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-[#0F172A] tabular-nums"
          />
        </div>
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 flex flex-col justify-center">
          <span className="text-[11px] font-bold text-slate-500">Merit Aggregate</span>
          <span className="font-mono text-base font-extrabold text-[#1D4ED8] tabular-nums">
            {computedPct}%
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2">
        <p className="text-xs font-extrabold text-[#0F294A]">
          Required Eligibility Documents Checklist
        </p>
        <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={docTranscript}
              onChange={(e) => setDocTranscript(e.target.checked)}
              className="h-4 w-4 rounded accent-[#0F294A]"
            />
            Academic Transcript / Marksheet
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={docIdCard}
              onChange={(e) => setDocIdCard(e.target.checked)}
              className="h-4 w-4 rounded accent-[#0F294A]"
            />
            CNIC / B-Form Copy
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={docPhoto}
              onChange={(e) => setDocPhoto(e.target.checked)}
              className="h-4 w-4 rounded accent-[#0F294A]"
            />
            Passport Photograph
          </label>
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2.5 pt-1">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0F294A] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          {submitting ? 'Submitting...' : 'Submit Admission Application'}
        </button>
      </div>
    </form>
  );
};

interface AdmissionsPortalTabProps {
  state: AppState;
  allowedDepartmentIds?: string[];
  isSuperAdmin?: boolean;
  onSubmitApplication: AdmissionFormProps['onSubmitApplication'];
  onRunMeritSelection: (options?: {
    minRequiredPercentage?: number;
    defaultFeeAmount?: number;
  }) => Promise<{
    ok: boolean;
    summary?: {
      processedCount: number;
      selectedCount: number;
      waitlistedCount: number;
      rejectedCount: number;
    };
    createdStudents?: StudentAccount[];
    error?: string;
  }>;
  onToggleAdmissionsPortal?: (payload: {
    admissionsOpen?: boolean;
    admissionPortalUrl?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onImportAdmissionsUrl?: (payload: {
    url?: string;
    rawPayload?: string;
    defaultDepartmentId?: string;
  }) => Promise<{ ok: boolean; importedCount?: number; error?: string }>;
  onMarkAdmissionPaidOnboard?: (applicationId: string) => Promise<{
    ok: boolean;
    student?: StudentAccount;
    semesterPackage?: SemesterPackageSummary;
    mobileAlert?: MobilePushAlert;
    error?: string;
  }>;
}

export const AdmissionsPortalTab: React.FC<AdmissionsPortalTabProps> = ({
  state,
  allowedDepartmentIds,
  isSuperAdmin = false,
  onSubmitApplication,
  onRunMeritSelection,
  onToggleAdmissionsPortal,
  onImportAdmissionsUrl,
  onMarkAdmissionPaidOnboard,
}) => {
  const { departments } = state;
  const classes = state.classes ?? [];
  const sections = state.sections ?? [];
  const admissions = state.admissions ?? [];

  const [showApplyModal, setShowApplyModal] = useState(false);
  const [showPortalImportModal, setShowPortalImportModal] = useState(false);
  const [portalUrlInput, setPortalUrlInput] = useState(state.admissionPortalUrl || '');
  const [portalRawPayload, setPortalRawPayload] = useState('');
  const [portalDefaultDept, setPortalDefaultDept] = useState(departments[0]?.id || 'dept-cs');
  const [togglingPortal, setTogglingPortal] = useState(false);
  const [importingPortal, setImportingPortal] = useState(false);
  const [portalImportError, setPortalImportError] = useState<string | null>(null);

  const [onboardingId, setOnboardingId] = useState<string | null>(null);
  const [voucherApp, setVoucherApp] = useState<AdmissionApplication | null>(null);
  const [onboardReceipt, setOnboardReceipt] = useState<{
    student: StudentAccount;
    semesterPackage?: SemesterPackageSummary;
    mobileAlert?: MobilePushAlert;
  } | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);

  const [minCutoff, setMinCutoff] = useState<number>(60);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [runningMerit, setRunningMerit] = useState(false);
  const [meritBanner, setMeritBanner] = useState<string | null>(null);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const scopedDeptSet = useMemo(() => {
    if (isSuperAdmin || !allowedDepartmentIds || allowedDepartmentIds.includes('*')) return null;
    return new Set(allowedDepartmentIds);
  }, [isSuperAdmin, allowedDepartmentIds]);

  const seatOverview = useMemo(() => {
    return departments
      .filter((d) => !scopedDeptSet || scopedDeptSet.has(d.id))
      .map((dept) => {
        const sem1Classes = classes.filter((c) => c.departmentId === dept.id && c.semester === 1);
        const deptClassIds = new Set(
          (sem1Classes.length > 0 ? sem1Classes : classes.filter((c) => c.departmentId === dept.id)).map(
            (c) => c.id
          )
        );
        const deptSecs = sections.filter((s) => deptClassIds.has(s.classId));
        const capacity = deptSecs.reduce((acc, s) => acc + Math.max(50, s.maxCapacity || 50), 0);
        const enrolled = deptSecs.reduce((acc, s) => acc + (s.enrolledStudents || 0), 0);
        const openSeats = Math.max(0, capacity - enrolled);
        return { dept, sectionCount: deptSecs.length, capacity, enrolled, openSeats };
      });
  }, [departments, classes, sections, scopedDeptSet]);

  const visibleAdmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return admissions.filter((app) => {
      if (scopedDeptSet && !scopedDeptSet.has(app.departmentId)) return false;
      if (deptFilter !== 'all' && app.departmentId !== deptFilter) return false;
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (!q) return true;
      return (
        app.fullName.toLowerCase().includes(q) ||
        app.applicationCode.toLowerCase().includes(q) ||
        app.email.toLowerCase().includes(q) ||
        (app.assignedRollNumber?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [admissions, scopedDeptSet, deptFilter, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const base = scopedDeptSet
      ? admissions.filter((a) => scopedDeptSet.has(a.departmentId))
      : admissions;
    return {
      total: base.length,
      pending: base.filter((a) => a.status === 'Pending').length,
      selected: base.filter((a) => a.status === 'Selected').length,
      waitlisted: base.filter((a) => a.status === 'Waitlisted').length,
      rejected: base.filter((a) => a.status === 'Rejected').length,
    };
  }, [admissions, scopedDeptSet]);

  const handleRunMerit = async () => {
    setRunningMerit(true);
    setMeritBanner(null);
    const res = await onRunMeritSelection({ minRequiredPercentage: minCutoff });
    setRunningMerit(false);
    if (!res.ok) {
      setMeritBanner(res.error || 'Merit selection run failed.');
      return;
    }
    if (res.summary) {
      setMeritBanner(
        `Automated Merit Verification Complete: ${res.summary.selectedCount} Selected with Fee Vouchers · ${res.summary.waitlistedCount} Waitlisted · ${res.summary.rejectedCount} Rejected.`
      );
    }
  };

  const admissionsOpen = state.admissionsOpen !== false;

  const handleToggleOpen = async () => {
    if (!onToggleAdmissionsPortal) return;
    setTogglingPortal(true);
    const res = await onToggleAdmissionsPortal({
      admissionsOpen: !admissionsOpen,
      admissionPortalUrl: portalUrlInput,
    });
    setTogglingPortal(false);
    if (!res.ok) {
      setMeritBanner(res.error || 'Could not toggle admission portal status.');
      return;
    }
    setMeritBanner(
      !admissionsOpen
        ? 'University Admissions are now OPEN and synced across Web & Mobile portals.'
        : 'University Admissions are now CLOSED.'
    );
  };

  const handleSavePortalUrl = async () => {
    if (!onToggleAdmissionsPortal) return;
    setTogglingPortal(true);
    const res = await onToggleAdmissionsPortal({ admissionPortalUrl: portalUrlInput });
    setTogglingPortal(false);
    if (!res.ok) {
      setMeritBanner(res.error || 'Could not save admission portal URL.');
      return;
    }
    setMeritBanner('Admission Portal / Merit List URL saved.');
  };

  const handleImportFromPortal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportAdmissionsUrl) return;
    setPortalImportError(null);
    setImportingPortal(true);
    const res = await onImportAdmissionsUrl({
      url: portalUrlInput.trim() || undefined,
      rawPayload: portalRawPayload.trim() || undefined,
      defaultDepartmentId: portalDefaultDept,
    });
    setImportingPortal(false);
    if (!res.ok) {
      setPortalImportError(res.error || 'Import failed.');
      return;
    }
    setShowPortalImportModal(false);
    setPortalRawPayload('');
    setMeritBanner(`Imported ${res.importedCount ?? 0} applicant(s) from Admission Portal / Merit List.`);
  };

  const handleMarkPaidAndOnboard = async (appId: string) => {
    if (!onMarkAdmissionPaidOnboard) return;
    setOnboardingId(appId);
    const res = await onMarkAdmissionPaidOnboard(appId);
    setOnboardingId(null);
    if (!res.ok) {
      setMeritBanner(res.error || 'Could not confirm payment and onboard student.');
      return;
    }
    if (res.student) {
      setOnboardReceipt({
        student: res.student,
        semesterPackage: res.semesterPackage,
        mobileAlert: res.mobileAlert,
      });
      setMeritBanner(
        `Fee Paid Verified & Onboarded: ${res.student.name} -> Roll No ${res.student.rollNumber} (Sec ${res.student.section}). Semester Package & Mobile Alert dispatched.`
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
              <Award className="h-4 w-4" aria-hidden="true" />
              <span>Automated Document Verification &amp; Merit Seat Allocation</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
              Admission &amp; Merit Selection Portal
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Ranks applicants by merit percentage, verifies transcripts/IDs, fills available department section seats, and generates student accounts &amp; fee challans automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5">
              <span className="text-[11px] font-bold text-slate-600">Min Cutoff %</span>
              <input
                type="number"
                min={35}
                max={95}
                value={minCutoff}
                onChange={(e) => setMinCutoff(Number(e.target.value))}
                className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-extrabold text-[#0F294A] tabular-nums"
              />
            </div>

            <button
              type="button"
              onClick={handleRunMerit}
              disabled={runningMerit || stats.pending === 0}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              {runningMerit
                ? 'Verifying & Allocating...'
                : `Verify & Select by Merit (${stats.pending} Pending)`}
            </button>

            <button
              type="button"
              onClick={() => setShowApplyModal(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              New Applicant
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5 border-t border-slate-200 pt-4 text-xs">
          <div className="rounded-xl bg-[#F8FAFC] p-3">
            <p className="font-semibold text-slate-500">Applications</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#0F294A] tabular-nums">
              {stats.total}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3">
            <p className="font-semibold text-slate-500">Pending Review</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#D97706] tabular-nums">
              {stats.pending}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3">
            <p className="font-semibold text-slate-500">Selected &amp; Enrolled</p>
            <p className="mt-1 font-display text-xl font-extrabold text-emerald-700 tabular-nums">
              {stats.selected}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3">
            <p className="font-semibold text-slate-500">Waitlisted</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#1D4ED8] tabular-nums">
              {stats.waitlisted}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3">
            <p className="font-semibold text-slate-500">Rejected</p>
            <p className="mt-1 font-display text-xl font-extrabold text-rose-700 tabular-nums">
              {stats.rejected}
            </p>
          </div>
        </div>
      </section>

      {meritBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-xs font-bold text-emerald-950"
        >
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{meritBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setMeritBanner(null)}
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Admissions Open/Closed Switch & Official Admission Portal URL Linker */}
      {(onToggleAdmissionsPortal || onImportAdmissionsUrl) && (
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F294A] text-white">
                <Globe className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                  Admissions Window &amp; Merit Portal Link
                </h3>
                <p className="text-[11px] text-slate-500">
                  Max section size: <strong>{state.maxSectionCapacity ?? 50} students/section</strong> (Paid admissions auto-split Section B/C when full).
                </p>
              </div>
            </div>

            {onToggleAdmissionsPortal && (
              <button
                type="button"
                disabled={togglingPortal}
                onClick={handleToggleOpen}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-extrabold cursor-pointer whitespace-nowrap ${
                  admissionsOpen
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${admissionsOpen ? 'bg-white' : 'bg-rose-600'}`} />
                {admissionsOpen ? 'Admissions Open (Active)' : 'Admissions Closed'}
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="url"
                value={portalUrlInput}
                onChange={(e) => setPortalUrlInput(e.target.value)}
                placeholder="Paste Admission Portal / External Merit List URL (JSON or CSV)..."
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-[#F8FAFC] pl-8 pr-3 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>
            {onToggleAdmissionsPortal && (
              <button
                type="button"
                disabled={togglingPortal}
                onClick={handleSavePortalUrl}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-extrabold text-[#0F294A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Save Link
              </button>
            )}
            {onImportAdmissionsUrl && (
              <button
                type="button"
                onClick={() => {
                  setPortalImportError(null);
                  setShowPortalImportModal(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 text-xs font-extrabold text-white hover:bg-[#0F294A] cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Fetch / Import Merit List
              </button>
            )}
          </div>
        </section>
      )}

      {/* Department Seat Capacity Strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {seatOverview.map((row) => (
          <div
            key={row.dept.id}
            className="rounded-2xl border border-[#CBD5E1] bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-[#0F294A]">{row.dept.name}</p>
              <span className="font-mono text-[11px] font-bold text-[#1D4ED8]">{row.dept.code}</span>
            </div>
            <p className="mt-2 font-mono text-sm font-extrabold text-[#0F172A] tabular-nums">
              {row.enrolled} / {row.capacity} Seats Filled
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500 tabular-nums">
              {row.openSeats} available seat(s) across {row.sectionCount} section(s)
            </p>
          </div>
        ))}
      </section>

      {/* Filter Toolbar & Applications Table */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        <div className="border-b border-slate-200 bg-[#F8FAFC] p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search applicant name, code, email, or roll #..."
              className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-xs font-medium text-[#0F172A]"
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F294A]"
          >
            <option value="all">All Departments</option>
            {departments
              .filter((d) => !scopedDeptSet || scopedDeptSet.has(d.id))
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F294A]"
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Selected">Selected</option>
            <option value="Waitlisted">Waitlisted</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F1F5F9] font-extrabold text-[#0F294A]">
                <th className="px-4 py-3">Applicant</th>
                <th className="px-4 py-3">Department · Shift</th>
                <th className="px-4 py-3 text-right">Aggregate %</th>
                <th className="px-4 py-3">Documents</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Status · Voucher</th>
                <th className="px-4 py-3">Roll # / Section</th>
                <th className="px-4 py-3 text-right">Onboarding Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleAdmissions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-medium">
                    No admission applications match your filters.
                  </td>
                </tr>
              ) : (
                visibleAdmissions.map((app) => {
                  const deptCode = deptMap.get(app.departmentId)?.code || app.departmentId;
                  const docsAllPresent =
                    app.documentsSubmitted.transcript &&
                    app.documentsSubmitted.idCard &&
                    app.documentsSubmitted.photo;
                  const isPaidOnboarded = Boolean(app.onboardedAt || app.feeVoucher?.status === 'Paid');
                  return (
                    <tr key={app.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-extrabold text-[#0F294A]">{app.fullName}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {app.applicationCode} · {app.email}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {deptCode} · {app.preferredShift}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-extrabold text-[#0F294A] tabular-nums">
                        {app.percentage.toFixed(1)}%{' '}
                        <span className="font-normal text-slate-500">
                          ({app.marksObtained}/{app.totalMarks})
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-bold ${
                            docsAllPresent ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {docsAllPresent ? 'Complete (3/3)' : 'Missing Files'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-extrabold whitespace-nowrap">
                        <span
                          className={
                            app.status === 'Selected'
                              ? 'text-emerald-700'
                              : app.status === 'Waitlisted'
                              ? 'text-[#1D4ED8]'
                              : app.status === 'Rejected'
                              ? 'text-rose-700'
                              : 'text-[#D97706]'
                          }
                        >
                          {app.status}
                          {app.meritRank ? ` (#${app.meritRank})` : ''}
                        </span>
                        {app.feeVoucher && (
                          <p className="font-mono text-[10px] text-slate-500">
                            {app.feeVoucher.challanNumber} · {app.feeVoucher.status}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {app.assignedRollNumber ? (
                          <span className="font-mono font-extrabold text-[#0F294A]">
                            {app.assignedRollNumber} · Sec{' '}
                            {(app.assignedSectionId && sectionMap.get(app.assignedSectionId)?.name) || 'A'}
                          </span>
                        ) : (
                          <span>{app.rejectionReason || 'Issued upon Fee Paid'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {app.feeVoucher && (
                            <button
                              type="button"
                              onClick={() => setVoucherApp(app)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F294A] hover:border-[#1D4ED8] cursor-pointer"
                            >
                              <FileText className="h-3 w-3 text-[#1D4ED8]" aria-hidden="true" />
                              Voucher
                            </button>
                          )}
                          {onMarkAdmissionPaidOnboard &&
                            (app.status === 'Selected' || app.status === 'Waitlisted') &&
                            !isPaidOnboarded && (
                              <button
                                type="button"
                                disabled={onboardingId === app.id}
                                onClick={() => handleMarkPaidAndOnboard(app.id)}
                                className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                              >
                                {onboardingId === app.id ? 'Onboarding...' : 'Mark Paid & Onboard'}
                              </button>
                            )}
                          {isPaidOnboarded && (
                            <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                              Onboarded
                            </span>
                          )}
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

      {showApplyModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                Online Admission Application
              </h3>
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <AdmissionApplicationForm
              state={state}
              onSubmitApplication={onSubmitApplication}
              onClose={() => setShowApplyModal(false)}
            />
          </div>
        </div>
      )}

      {/* Import / Fetch Admission Portal URL Modal */}
      {showPortalImportModal && onImportAdmissionsUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                Fetch Admission Portal / Merit List
              </h3>
              <button
                type="button"
                onClick={() => setShowPortalImportModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleImportFromPortal} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  Portal Endpoint URL (JSON/CSV)
                </label>
                <input
                  type="url"
                  value={portalUrlInput}
                  onChange={(e) => setPortalUrlInput(e.target.value)}
                  placeholder="https://admissions.university.edu/merit-list.json"
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  Default Department
                </label>
                <select
                  value={portalDefaultDept}
                  onChange={(e) => setPortalDefaultDept(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  Or Paste Applicant JSON / CSV Rows Directly
                </label>
                <textarea
                  rows={5}
                  value={portalRawPayload}
                  onChange={(e) => setPortalRawPayload(e.target.value)}
                  placeholder='fullName,email,department,marksObtained,totalMarks,preferredShift&#10;Zainab Malik,zainab@edu.pk,CS,985,1100,Morning'
                  className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
                />
              </div>
              {portalImportError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {portalImportError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPortalImportModal(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={importingPortal}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  {importingPortal ? 'Importing...' : 'Import Applicants'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fee Voucher Challan Modal */}
      {voucherApp && voucherApp.feeVoucher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  {state.universityName || 'CampusGrid University'} · Admission Fee Voucher
                </p>
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Challan #{voucherApp.feeVoucher.challanNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVoucherApp(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Applicant</span>
                <span className="font-extrabold text-[#0F294A]">{voucherApp.fullName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Merit Rank / Aggregate</span>
                <span className="font-bold">#{voucherApp.meritRank || 1} ({voucherApp.percentage}%)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Department · Shift</span>
                <span className="font-bold">{deptMap.get(voucherApp.departmentId)?.name} ({voucherApp.preferredShift})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payable Tuition Fee</span>
                <span className="font-mono font-extrabold text-[#0F294A]">PKR {voucherApp.feeVoucher.amount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Due Date</span>
                <span className="font-mono font-bold">{voucherApp.feeVoucher.dueDate}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Voucher Status</span>
                <span className={`font-extrabold ${voucherApp.feeVoucher.status === 'Paid' ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {voucherApp.feeVoucher.status}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#0F294A] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print Voucher
              </button>
              {onMarkAdmissionPaidOnboard && voucherApp.feeVoucher.status !== 'Paid' && (
                <button
                  type="button"
                  onClick={() => {
                    const id = voucherApp.id;
                    setVoucherApp(null);
                    void handleMarkPaidAndOnboard(id);
                  }}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Confirm Paid &amp; Onboard
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Paid Admission Onboarding Receipt + Semester Package + Mobile / WhatsApp Alert Modal */}
      {onboardReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Student Onboarded &amp; Semester Package Allotted
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOnboardReceipt(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
              <div>
                <p className="text-slate-500">Student Name</p>
                <p className="font-extrabold text-[#0F294A]">{onboardReceipt.student.name}</p>
              </div>
              <div>
                <p className="text-slate-500">Assigned Roll No (Login)</p>
                <p className="font-mono font-extrabold text-[#1D4ED8]">{onboardReceipt.student.rollNumber}</p>
              </div>
              <div>
                <p className="text-slate-500">Auto-Allocated Section</p>
                <p className="font-bold text-[#0F294A]">
                  Sem {onboardReceipt.student.semester} · Section {onboardReceipt.student.section} ({onboardReceipt.student.shift})
                </p>
              </div>
              <div>
                <p className="text-slate-500">Default Portal Password</p>
                <p className="font-mono font-bold text-[#0F294A]">Student@123</p>
              </div>
            </div>

            {onboardReceipt.semesterPackage && (
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs space-y-1">
                <p className="font-extrabold text-[#0F294A]">
                  Allotted Semester Package ({onboardReceipt.semesterPackage.academicTerm})
                </p>
                <p className="text-slate-600">
                  Dates: <strong>{onboardReceipt.semesterPackage.startDate}</strong> to{' '}
                  <strong>{onboardReceipt.semesterPackage.endDate}</strong>
                </p>
                <p className="text-slate-600 tabular-nums">
                  {onboardReceipt.semesterPackage.subjectsCount} Syllabus Subjects ·{' '}
                  {onboardReceipt.semesterPackage.timetableSessions} Weekly Timetable Lectures ·{' '}
                  {onboardReceipt.semesterPackage.examCount} Exam Notifications Unlocked
                </p>
              </div>
            )}

            {onboardReceipt.mobileAlert && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs space-y-2">
                <p className="font-extrabold text-[#0F294A]">
                  Instant Mobile &amp; WhatsApp Onboarding Alert
                </p>
                <p className="text-slate-700 leading-relaxed">{onboardReceipt.mobileAlert.whatsappText}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(onboardReceipt.mobileAlert.whatsappText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800"
                  >
                    <Send className="h-3 w-3" aria-hidden="true" />
                    Send via WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(onboardReceipt.mobileAlert!.whatsappText);
                      setCopiedWa(true);
                      window.setTimeout(() => setCopiedWa(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-[#0F294A] cursor-pointer"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    {copiedWa ? 'Copied' : 'Copy Alert Text'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
