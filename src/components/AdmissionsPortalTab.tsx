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
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  AdmissionApplication,
  AppState,
  CourseRegistrationTag,
  FeeStatus,
  MobilePushAlert,
  SemesterPackageSummary,
  ShiftType,
  StudentAccount,
} from '../types/timetable';
import {
  extractTextFromUploadedPdfOrImage,
  parseContinuingStudentsFromText,
  type StagedContinuingStudentRow,
} from '../utils/clientDocumentParser';

interface AdmissionsPortalTabProps {
  state: AppState;
  allowedDepartmentIds?: string[];
  isSuperAdmin?: boolean;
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
    meritListUrl?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onImportAdmissionsUrl?: (payload: {
    url?: string;
    urlKind?: 'portal' | 'merit_list';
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
  onBulkOnboardContinuingStudents?: (payload: {
    departmentId: string;
    semester: number;
    section: string;
    shift: ShiftType;
    defaultFeeStatus?: FeeStatus;
    defaultFeeAmount?: number;
    defaultAcademicTag?: CourseRegistrationTag;
    students: Array<{
      rollNumber: string;
      name: string;
      fatherName?: string;
      email?: string;
      section?: string;
      feeStatus?: FeeStatus;
      feeAmount?: number;
      academicTag?: CourseRegistrationTag;
    }>;
  }) => Promise<{
    ok: boolean;
    addedCount?: number;
    updatedCount?: number;
    skippedCount?: number;
    mobileAlert?: MobilePushAlert;
    error?: string;
  }>;
}

export const AdmissionsPortalTab: React.FC<AdmissionsPortalTabProps> = ({
  state,
  allowedDepartmentIds,
  isSuperAdmin = false,
  onRunMeritSelection,
  onToggleAdmissionsPortal,
  onImportAdmissionsUrl,
  onMarkAdmissionPaidOnboard,
  onBulkOnboardContinuingStudents,
}) => {
  const { departments } = state;
  const classes = state.classes ?? [];
  const sections = state.sections ?? [];
  const admissions = state.admissions ?? [];
  const defaultSecCap = state.maxSectionCapacity ?? state.shiftConfig?.maxSectionCapacity ?? 40;

  const [showPortalImportModal, setShowPortalImportModal] = useState(false);
  const [portalUrlInput, setPortalUrlInput] = useState(state.admissionPortalUrl || '');
  const [meritUrlInput, setMeritUrlInput] = useState(state.meritListUrl || '');
  const [importKind, setImportKind] = useState<'portal' | 'merit_list'>('merit_list');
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

  // Continuing / Existing Students Bulk Onboarding (PDF / Image OCR / CSV)
  const [showContinuingModal, setShowContinuingModal] = useState(false);
  const [contDeptId, setContDeptId] = useState(departments[0]?.id || 'dept-cs');
  const [contSemester, setContSemester] = useState<number>(3);
  const [contSection, setContSection] = useState<string>('A');
  const [contShift, setContShift] = useState<ShiftType>('Morning');
  const [contDefaultFeeStatus, setContDefaultFeeStatus] = useState<FeeStatus>('Paid');
  const [contDefaultFeeAmount, setContDefaultFeeAmount] = useState<number>(78500);
  const [contDefaultTag, setContDefaultTag] = useState<CourseRegistrationTag>('Regular');
  const [contRawText, setContRawText] = useState<string>('');
  const [contExtractStatus, setContExtractStatus] = useState<string | null>(null);
  const [contExtractError, setContExtractError] = useState<string | null>(null);
  const [contPreviewImg, setContPreviewImg] = useState<string | null>(null);
  const [contRows, setContRows] = useState<StagedContinuingStudentRow[]>([]);
  const [submittingCont, setSubmittingCont] = useState(false);
  const [contAlertResult, setContAlertResult] = useState<MobilePushAlert | null>(null);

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
        const capacity = deptSecs.reduce(
          (acc, s) => acc + Math.max(1, s.maxCapacity || defaultSecCap),
          0
        );
        const enrolled = deptSecs.reduce((acc, s) => acc + (s.enrolledStudents || 0), 0);
        const openSeats = Math.max(0, capacity - enrolled);
        return { dept, sectionCount: deptSecs.length, capacity, enrolled, openSeats };
      });
  }, [departments, classes, sections, scopedDeptSet, defaultSecCap]);

  const visibleAdmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return admissions.filter((app) => {
      if (scopedDeptSet && !scopedDeptSet.has(app.departmentId)) return false;
      if (deptFilter !== 'all' && app.departmentId !== deptFilter) return false;
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (!q) return true;
      return (
        app.fullName.toLowerCase().includes(q) ||
        (app.fatherName?.toLowerCase().includes(q) ?? false) ||
        (app.trackingId?.toLowerCase().includes(q) ?? false) ||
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
      meritListUrl: meritUrlInput,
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
    const res = await onToggleAdmissionsPortal({
      admissionPortalUrl: portalUrlInput,
      meritListUrl: meritUrlInput,
    });
    setTogglingPortal(false);
    if (!res.ok) {
      setMeritBanner(res.error || 'Could not save external portal links.');
      return;
    }
    setMeritBanner('External Admission Portal URL & Merit List URL saved.');
  };

  const handleQuickFetchUrl = async (kind: 'portal' | 'merit_list') => {
    if (!onImportAdmissionsUrl) return;
    const targetUrl = (kind === 'portal' ? portalUrlInput : meritUrlInput).trim();
    if (!targetUrl) {
      setImportKind(kind);
      setPortalImportError(null);
      setShowPortalImportModal(true);
      return;
    }
    setImportingPortal(true);
    setPortalImportError(null);
    const res = await onImportAdmissionsUrl({
      url: targetUrl,
      urlKind: kind,
      defaultDepartmentId: portalDefaultDept,
    });
    setImportingPortal(false);
    if (!res.ok) {
      setImportKind(kind);
      setPortalImportError(res.error || 'Live URL fetch failed (CORS or network). Paste or upload JSON/CSV below.');
      setShowPortalImportModal(true);
      return;
    }
    setMeritBanner(
      `Fetched ${res.importedCount ?? 0} merit record(s) from ${kind === 'portal' ? 'Admission Portal' : 'Merit List'} URL.`
    );
  };

  const handleImportFromPortal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportAdmissionsUrl) return;
    setPortalImportError(null);
    setImportingPortal(true);
    const chosenUrl = (importKind === 'portal' ? portalUrlInput : meritUrlInput).trim();
    const res = await onImportAdmissionsUrl({
      url: portalRawPayload.trim() ? undefined : chosenUrl || undefined,
      urlKind: importKind,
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
    setMeritBanner(`Imported ${res.importedCount ?? 0} merit record(s) with Tracking ID & Merit Score.`);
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

  const handleContinuingFileSelect = async (file: File) => {
    setContExtractError(null);
    setContExtractStatus(`Processing ${file.name}...`);
    setContPreviewImg(null);
    try {
      const extracted = await extractTextFromUploadedPdfOrImage(file, (status) => {
        setContExtractStatus(status);
      });
      if (extracted.previewDataUrl) {
        setContPreviewImg(extracted.previewDataUrl);
      }
      if (extracted.text) {
        setContRawText(extracted.text);
        const parsed = parseContinuingStudentsFromText(extracted.text, {
          section: contSection,
          feeStatus: contDefaultFeeStatus,
          feeAmount: contDefaultFeeAmount,
          academicTag: contDefaultTag,
        });
        setContRows(parsed);
        setContExtractStatus(
          parsed.length > 0
            ? `Extracted ${parsed.length} student record(s) from ${file.name} (${extracted.method.replace('_', ' ')}). Review or edit below.`
            : `Read ${file.name}, but no formatted rows matched automatically. Edit or paste rows below and click Parse Text.`
        );
      } else {
        setContExtractStatus(null);
        setContExtractError(
          extracted.errorNote ||
            'No text detected automatically in this scan. You can view the preview on the left and enter or paste student rows below.'
        );
      }
    } catch (err) {
      setContExtractStatus(null);
      setContExtractError(err instanceof Error ? err.message : 'Could not parse uploaded file.');
    }
  };

  const handleParseContinuingText = () => {
    setContExtractError(null);
    const parsed = parseContinuingStudentsFromText(contRawText, {
      section: contSection,
      feeStatus: contDefaultFeeStatus,
      feeAmount: contDefaultFeeAmount,
      academicTag: contDefaultTag,
    });
    if (parsed.length === 0) {
      setContExtractError('No student rows detected. Expected format: RollNo, Name, FatherName, FeeStatus or "BSCS-F24-001 Ali Raza Paid".');
      return;
    }
    setContRows(parsed);
    setContExtractStatus(`Parsed ${parsed.length} student row(s) ready for enrollment.`);
  };

  const handleAddBlankContRow = () => {
    setContRows((prev) => [
      ...prev,
      {
        tempId: `stg-man-${Date.now()}-${prev.length}`,
        rollNumber: '',
        name: '',
        fatherName: '',
        email: '',
        section: contSection,
        feeStatus: contDefaultFeeStatus,
        feeAmount: contDefaultFeeAmount,
        academicTag: contDefaultTag,
        selected: true,
      },
    ]);
  };

  const handleSubmitContinuingOnboarding = async () => {
    if (!onBulkOnboardContinuingStudents) return;
    const valid = contRows.filter((r) => r.selected && r.rollNumber.trim() && r.name.trim());
    if (valid.length === 0) {
      setContExtractError('Select at least one valid row with Roll Number and Student Name.');
      return;
    }
    setSubmittingCont(true);
    setContExtractError(null);
    const res = await onBulkOnboardContinuingStudents({
      departmentId: contDeptId,
      semester: contSemester,
      section: contSection,
      shift: contShift,
      defaultFeeStatus: contDefaultFeeStatus,
      defaultFeeAmount: contDefaultFeeAmount,
      defaultAcademicTag: contDefaultTag,
      students: valid.map((r) => ({
        rollNumber: r.rollNumber.trim().toUpperCase(),
        name: r.name.trim(),
        fatherName: r.fatherName.trim() || undefined,
        email: r.email.trim() || undefined,
        section: r.section.trim() || contSection,
        feeStatus: r.feeStatus,
        feeAmount: r.feeAmount,
        academicTag: r.academicTag,
      })),
    });
    setSubmittingCont(false);
    if (!res.ok) {
      setContExtractError(res.error || 'Could not onboard continuing students.');
      return;
    }
    setShowContinuingModal(false);
    setContRows([]);
    setContRawText('');
    setContPreviewImg(null);
    setContExtractStatus(null);
    if (res.mobileAlert) setContAlertResult(res.mobileAlert);
    const deptCode = deptMap.get(contDeptId)?.code || contDeptId;
    setMeritBanner(
      `Continuing Cohort Onboarded (${deptCode} Sem ${contSemester} Sec ${contSection}): ${res.addedCount ?? 0} added, ${res.updatedCount ?? 0} updated. Timetables & alerts synced.`
    );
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

            {onBulkOnboardContinuingStudents && (
              <button
                type="button"
                onClick={() => {
                  setContExtractError(null);
                  setContExtractStatus(null);
                  setShowContinuingModal(true);
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-xs font-extrabold text-indigo-900 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
              >
                <Users className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                Bulk Onboard Existing Students (PDF / Image)
              </button>
            )}

            <button
              type="button"
              onClick={handleRunMerit}
              disabled={runningMerit || stats.pending === 0}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              {runningMerit
                ? 'Verifying Merit...'
                : `Verify Merit & Generate Vouchers (${stats.pending} Pending)`}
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
                  External Admission Portal &amp; Merit List Fetcher
                </h3>
                <p className="text-[11px] text-slate-500">
                  Max section capacity: <strong>{defaultSecCap} students/section</strong>. Roll Numbers &amp; Sections stay locked until Admin clicks <strong>Mark Fee Paid</strong>.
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

          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="url"
                  aria-label="External Admission Portal URL"
                  value={portalUrlInput}
                  onChange={(e) => setPortalUrlInput(e.target.value)}
                  placeholder="External Admission Portal URL (https://...)"
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-[#F8FAFC] pl-8 pr-3 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              {onImportAdmissionsUrl && (
                <button
                  type="button"
                  disabled={importingPortal}
                  onClick={() => void handleQuickFetchUrl('portal')}
                  className="min-h-[38px] rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-extrabold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                >
                  Fetch Portal
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="url"
                  aria-label="External Merit List URL"
                  value={meritUrlInput}
                  onChange={(e) => setMeritUrlInput(e.target.value)}
                  placeholder="External Merit List URL (JSON / CSV feed)..."
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-[#F8FAFC] pl-8 pr-3 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              {onImportAdmissionsUrl && (
                <button
                  type="button"
                  disabled={importingPortal}
                  onClick={() => void handleQuickFetchUrl('merit_list')}
                  className="min-h-[38px] rounded-xl bg-[#1D4ED8] px-3 text-xs font-extrabold text-white hover:bg-[#0F294A] cursor-pointer whitespace-nowrap"
                >
                  Fetch Merit List
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <p className="text-[11px] text-slate-500">
              Expected fields: Name, Father Name, Department, Merit Score, and Tracking ID. If CORS blocks live fetch, use JSON/CSV upload fallback.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {onToggleAdmissionsPortal && (
                <button
                  type="button"
                  disabled={togglingPortal}
                  onClick={handleSavePortalUrl}
                  className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-extrabold text-[#0F294A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Save Links
                </button>
              )}
              {onImportAdmissionsUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setPortalImportError(null);
                    setShowPortalImportModal(true);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 text-xs font-extrabold text-[#0F294A] hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                  Paste / Upload JSON or CSV
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* WhatsApp Share Banner for Recent Continuing Cohort Onboarding */}
      {contAlertResult && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs">
          <div className="min-w-0">
            <p className="font-extrabold text-indigo-950">{contAlertResult.title}</p>
            <p className="text-indigo-800 truncate">{contAlertResult.message}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(contAlertResult.whatsappText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800"
            >
              <Send className="h-3 w-3" aria-hidden="true" />
              Share via WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setContAlertResult(null)}
              className="rounded-lg p-1 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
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
                <th className="px-4 py-3">Applicant &amp; Father Name</th>
                <th className="px-4 py-3">Tracking ID</th>
                <th className="px-4 py-3">Dept · Shift</th>
                <th className="px-4 py-3 text-right">Merit Score</th>
                <th className="px-4 py-3">Docs</th>
                <th className="px-4 py-3">Status · Voucher</th>
                <th className="px-4 py-3">Roll # / Section</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleAdmissions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-medium">
                    No merit records fetched or matching filters yet. Paste an External Merit List URL or upload JSON/CSV above.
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
                  const tracking = app.trackingId || app.applicationCode;
                  const meritScore = app.meritScore ?? app.percentage;
                  return (
                    <tr key={app.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-extrabold text-[#0F294A]">{app.fullName}</p>
                        <p className="text-[11px] text-slate-600">
                          S/D/o: <span className="font-semibold">{app.fatherName || '—'}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-[11px] font-extrabold text-[#1D4ED8]">{tracking}</p>
                        <p className="text-[10px] text-slate-500">{app.email}</p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">
                        {deptCode} · {app.preferredShift}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-extrabold text-[#0F294A] tabular-nums">
                        {meritScore.toFixed(1)}%{' '}
                        <span className="font-normal text-slate-500">
                          ({app.marksObtained}/{app.totalMarks})
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            docsAllPresent ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {docsAllPresent ? 'Verified (3/3)' : 'Missing'}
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
                          <div>
                            <p className="font-mono font-extrabold text-[#0F294A]">
                              {tracking} → {app.assignedRollNumber}
                            </p>
                            <p className="text-[10px] font-bold text-emerald-700">
                              Sec {(app.assignedSectionId && sectionMap.get(app.assignedSectionId)?.name) || 'A'} · Semester Package Allotted
                            </p>
                          </div>
                        ) : (
                          <span className="inline-block rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            {app.rejectionReason || 'Locked (Fee Unpaid)'}
                          </span>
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
                            app.status !== 'Rejected' &&
                            !isPaidOnboarded && (
                              <button
                                type="button"
                                disabled={onboardingId === app.id}
                                onClick={() => handleMarkPaidAndOnboard(app.id)}
                                className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                              >
                                {onboardingId === app.id ? 'Generating Roll #...' : 'Mark Fee Paid'}
                              </button>
                            )}
                          {isPaidOnboarded && (
                            <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                              Fee Paid · Onboarded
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

      {/* Import / Fetch Admission Portal URL Modal (with JSON/CSV File Upload CORS Fallback) */}
      {showPortalImportModal && onImportAdmissionsUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                Fetch or Upload Merit List (JSON / CSV)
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">
                    Feed Source Type
                  </label>
                  <select
                    value={importKind}
                    onChange={(e) => setImportKind(e.target.value as 'portal' | 'merit_list')}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold"
                  >
                    <option value="merit_list">External Merit List URL</option>
                    <option value="portal">External Admission Portal URL</option>
                  </select>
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
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  {importKind === 'portal' ? 'Admission Portal Endpoint URL' : 'Merit List Endpoint URL'}
                </label>
                <input
                  type="url"
                  value={importKind === 'portal' ? portalUrlInput : meritUrlInput}
                  onChange={(e) =>
                    importKind === 'portal'
                      ? setPortalUrlInput(e.target.value)
                      : setMeritUrlInput(e.target.value)
                  }
                  placeholder="https://admissions.university.edu/merit-list.json"
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  Upload .JSON or .CSV File (CORS Fallback)
                </label>
                <input
                  type="file"
                  accept=".json,.csv,text/csv,application/json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    setPortalRawPayload(text);
                    setPortalImportError(null);
                  }}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0F294A] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white hover:file:bg-[#1D4ED8] cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  Or Paste Merit JSON / CSV Directly
                </label>
                <textarea
                  rows={5}
                  value={portalRawPayload}
                  onChange={(e) => setPortalRawPayload(e.target.value)}
                  placeholder='fullName,fatherName,trackingId,department,meritScore,preferredShift,email&#10;Zainab Malik,Tariq Malik,TRK-2026-101,CS,91.5,Morning,zainab@edu.pk'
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
                  {importingPortal ? 'Importing...' : 'Import Merit Records'}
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
                  {onboardReceipt.semesterPackage.subjectsCount} HEC Subjects (
                  {onboardReceipt.semesterPackage.totalCreditHours ?? 0} Credit Hours) ·{' '}
                  {onboardReceipt.semesterPackage.timetableSessions} Weekly Timetable Lectures ·{' '}
                  {onboardReceipt.semesterPackage.examCount} Exam Notifications Unlocked
                </p>
                {onboardReceipt.semesterPackage.syllabusSummary && (
                  <p className="text-[11px] text-slate-600 pt-1">
                    <strong>Syllabus Subjects:</strong> {onboardReceipt.semesterPackage.syllabusSummary}
                  </p>
                )}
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

      {/* Continuing / Existing Students Bulk Onboarding Modal (PDF / Image OCR / CSV + Staging Editor) */}
      {showContinuingModal && onBulkOnboardContinuingStudents && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                  Existing &amp; Continuing Semesters Onboarding
                </p>
                <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Bulk Onboard Existing Students via PDF, Image (OCR), or CSV
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Upload a class roll-list PDF or photo/screenshot, review parsed records, and assign them directly to their existing semester and section so they receive timetables, exam date sheets, and push alerts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowContinuingModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Target Cohort Assignment Bar */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-bold text-[#0F294A] mb-1">Target Department</label>
                <select
                  value={contDeptId}
                  onChange={(e) => setContDeptId(e.target.value)}
                  className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-bold"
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
                <label className="block font-bold text-[#0F294A] mb-1">Semester</label>
                <select
                  value={contSemester}
                  onChange={(e) => setContSemester(Number(e.target.value))}
                  className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-bold tabular-nums"
                >
                  {Array.from({ length: state.semestersCount || 8 }, (_, idx) => idx + 1).map((s) => (
                    <option key={s} value={s}>
                      Semester {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Section</label>
                <input
                  type="text"
                  maxLength={3}
                  value={contSection}
                  onChange={(e) => setContSection(e.target.value.toUpperCase() || 'A')}
                  className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-bold uppercase"
                />
              </div>
              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Shift</label>
                <select
                  value={contShift}
                  onChange={(e) => setContShift(e.target.value as ShiftType)}
                  className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-bold"
                >
                  <option value="Morning">Morning</option>
                  <option value="Evening">Evening</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-[#0F294A] mb-1">Default Fee</label>
                <select
                  value={contDefaultFeeStatus}
                  onChange={(e) => setContDefaultFeeStatus(e.target.value as FeeStatus)}
                  className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-bold"
                >
                  <option value="Paid">Paid (Exams Unlocked)</option>
                  <option value="Unpaid">Unpaid (Restricted)</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block font-bold text-[#0F294A] mb-1">Default HEC Academic Tag</label>
                <select
                  value={contDefaultTag}
                  onChange={(e) => setContDefaultTag(e.target.value as CourseRegistrationTag)}
                  className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-bold"
                >
                  <option value="Regular">Regular</option>
                  <option value="Repeater">Repeater</option>
                  <option value="Improver">Improver</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block font-bold text-[#0F294A] mb-1">Semester Fee (PKR)</label>
                <input
                  type="number"
                  min={0}
                  value={contDefaultFeeAmount}
                  onChange={(e) => setContDefaultFeeAmount(Number(e.target.value) || 0)}
                  className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono font-bold tabular-nums"
                />
              </div>
            </div>

            {/* File Upload + Paste Zone */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 p-4 space-y-2.5 text-xs">
                <p className="font-extrabold text-[#0F294A]">
                  1. Upload Student List (PDF, PNG/JPG Image, CSV, JSON)
                </p>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.json,application/pdf,image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleContinuingFileSelect(f);
                  }}
                  className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0F294A] file:px-3 py-1.5 file:text-xs file:font-bold file:text-white hover:file:bg-[#1D4ED8] cursor-pointer"
                />
                {contExtractStatus && (
                  <p className="rounded-lg bg-white border border-indigo-200 px-3 py-2 text-[11px] font-bold text-indigo-900">
                    {contExtractStatus}
                  </p>
                )}
                {contPreviewImg && (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
                    <p className="text-[10px] font-bold text-slate-500 mb-1">Uploaded Document Preview</p>
                    <img
                      src={contPreviewImg}
                      alt="Uploaded student list preview"
                      className="max-h-44 w-full object-contain rounded"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <label className="font-extrabold text-[#0F294A]">
                    2. Extracted / Pasted Text or CSV Rows
                  </label>
                  <button
                    type="button"
                    onClick={handleParseContinuingText}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
                  >
                    Parse Text to Table
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={contRawText}
                  onChange={(e) => setContRawText(e.target.value)}
                  placeholder={'rollNumber,name,fatherName,feeStatus\nBSCS-F24-001,Ali Raza,Muhammad Tariq,Paid\nBSCS-F24-002,Sana Khan,Aslam Khan,Unpaid'}
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-mono text-[11px]"
                />
              </div>
            </div>

            {contExtractError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
                {contExtractError}
              </p>
            )}

            {/* Editable Staging Table */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-[#0F294A]">
                  3. Review &amp; Edit Staging Table ({contRows.filter((r) => r.selected).length} selected)
                </p>
                <button
                  type="button"
                  onClick={handleAddBlankContRow}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Add Row Manually
                </button>
              </div>

              <div className="max-h-60 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#F1F5F9] font-extrabold text-[#0F294A] sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2">Keep</th>
                      <th className="px-2.5 py-2">Roll Number</th>
                      <th className="px-2.5 py-2">Student Name</th>
                      <th className="px-2.5 py-2">Father Name</th>
                      <th className="px-2.5 py-2">Sec</th>
                      <th className="px-2.5 py-2">Fee</th>
                      <th className="px-2.5 py-2">Tag</th>
                      <th className="px-2.5 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {contRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-3 py-5 text-center text-slate-500">
                          Upload a PDF/Image/CSV above or click &ldquo;Add Row Manually&rdquo; to stage continuing students.
                        </td>
                      </tr>
                    ) : (
                      contRows.map((row) => (
                        <tr key={row.tempId} className="hover:bg-slate-50">
                          <td className="px-2.5 py-1.5">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={(e) =>
                                setContRows((prev) =>
                                  prev.map((x) =>
                                    x.tempId === row.tempId ? { ...x, selected: e.target.checked } : x
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.rollNumber}
                              onChange={(e) =>
                                setContRows((prev) =>
                                  prev.map((x) =>
                                    x.tempId === row.tempId ? { ...x, rollNumber: e.target.value } : x
                                  )
                                )
                              }
                              placeholder="BSCS-F24-001"
                              className="w-28 rounded border border-slate-300 px-1.5 py-1 font-mono font-bold uppercase"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) =>
                                setContRows((prev) =>
                                  prev.map((x) =>
                                    x.tempId === row.tempId ? { ...x, name: e.target.value } : x
                                  )
                                )
                              }
                              placeholder="Student Name"
                              className="w-36 rounded border border-slate-300 px-1.5 py-1 font-semibold"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.fatherName}
                              onChange={(e) =>
                                setContRows((prev) =>
                                  prev.map((x) =>
                                    x.tempId === row.tempId ? { ...x, fatherName: e.target.value } : x
                                  )
                                )
                              }
                              placeholder="Father Name"
                              className="w-32 rounded border border-slate-300 px-1.5 py-1"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              maxLength={3}
                              value={row.section}
                              onChange={(e) =>
                                setContRows((prev) =>
                                  prev.map((x) =>
                                    x.tempId === row.tempId
                                      ? { ...x, section: e.target.value.toUpperCase() }
                                      : x
                                  )
                                )
                              }
                              className="w-10 rounded border border-slate-300 px-1.5 py-1 font-bold uppercase text-center"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={row.feeStatus}
                              onChange={(e) =>
                                setContRows((prev) =>
                                  prev.map((x) =>
                                    x.tempId === row.tempId
                                      ? { ...x, feeStatus: e.target.value as FeeStatus }
                                      : x
                                  )
                                )
                              }
                              className="rounded border border-slate-300 px-1.5 py-1 font-bold"
                            >
                              <option value="Paid">Paid</option>
                              <option value="Unpaid">Unpaid</option>
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={row.academicTag}
                              onChange={(e) =>
                                setContRows((prev) =>
                                  prev.map((x) =>
                                    x.tempId === row.tempId
                                      ? { ...x, academicTag: e.target.value as CourseRegistrationTag }
                                      : x
                                  )
                                )
                              }
                              className="rounded border border-slate-300 px-1.5 py-1 font-semibold"
                            >
                              <option value="Regular">Regular</option>
                              <option value="Repeater">Repeater</option>
                              <option value="Improver">Improver</option>
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setContRows((prev) => prev.filter((x) => x.tempId !== row.tempId))
                              }
                              className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <p className="text-[11px] text-slate-500">
                Default Student Portal Password: <strong className="font-mono text-[#0F294A]">Student@123</strong>. Enrolled students receive their class timetable, alerts, and Paid-only exam date sheets.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowContinuingModal(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submittingCont || contRows.filter((r) => r.selected).length === 0}
                  onClick={handleSubmitContinuingOnboarding}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {submittingCont
                    ? 'Enrolling Cohort...'
                    : `Onboard ${contRows.filter((r) => r.selected).length} Student(s)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
