import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  DoorOpen,
  Download,
  FileSpreadsheet,
  GraduationCap,
  HardDrive,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  UserCog,
  Users,
  Zap,
} from 'lucide-react';
import { DAYS, DEFAULT_SHIFT_CONFIG, getEffectiveTimeSlots } from '../types/timetable';
import type {
  ActiveTab,
  AdminAccountSummary,
  AppState,
  AuditLogEntry,
  DayOfWeek,
} from '../types/timetable';
import { getSafeExportPrefix } from '../utils/branding';
import {
  combineParsedDatasetBundles,
  normalizeDatasetInput,
  type DatasetEntityCategory,
} from '../utils/datasetImporter';
import { computeIdleRoomsSnapshot, isSubjectAssignedToDepartment } from '../utils/scheduler';
import { StudentCredentialsPanel } from './StudentCredentialsPanel';

interface QuickImportCounts {
  departments: number;
  classes: number;
  sections: number;
  teachers: number;
  rooms: number;
  subjects: number;
  admissions: number;
  students: number;
  exams: number;
  notices: number;
  scheduledSessions: number;
  unscheduledCount: number;
}

interface SuperAdminDashboardProps {
  state: AppState;
  adminUsers: AdminAccountSummary[];
  auditLogs: AuditLogEntry[];
  isGenerating: boolean;
  needsRegeneration: boolean;
  onGenerateTimetable: (departmentId?: string) => void;
  onMoveEntry?: (entryId: string, day: DayOfWeek, slotIndex: number, roomId: string) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onNavigateManage: (subTab: 'classes' | 'teachers' | 'subjects' | 'rooms' | 'departments') => void;
  onOpenUniversitySettings: () => void;
  onOpenAddDepartment?: () => void;
  onOpenChangePassword?: () => void;
  onOpenImportDataset?: () => void;
  onOpenSelectiveClearModal?: () => void;
  onOpenPromoteStudents?: () => void;
  onQuickImportDataset?: (
    rawInput: unknown,
    options: {
      category: DatasetEntityCategory;
      mode: 'replace' | 'merge';
      autoGenerateTimetable: boolean;
      autoRunMerit: boolean;
    }
  ) => Promise<{ ok: boolean; counts?: QuickImportCounts; error?: string }>;
}

const DEPT_BADGE_STYLES: Record<string, string> = {
  'dept-it': 'bg-[#0F294A] text-white',
  'dept-cs': 'bg-[#1D4ED8] text-white',
  'dept-se': 'bg-[#B45309] text-white',
  'dept-ds': 'bg-slate-100 text-[#0F294A] border border-slate-300',
  'dept-bba': 'bg-emerald-700 text-white',
};

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({
  state,
  adminUsers,
  auditLogs,
  isGenerating,
  needsRegeneration,
  onGenerateTimetable,
  onMoveEntry,
  onNavigateTab,
  onNavigateManage,
  onOpenUniversitySettings,
  onOpenAddDepartment,
  onOpenChangePassword,
  onOpenImportDataset,
  onOpenSelectiveClearModal,
  onOpenPromoteStudents,
  onQuickImportDataset,
}) => {
  const { departments, teachers, subjects, rooms, timetable, verification, semestersCount } = state;
  const campuses = state.campuses ?? [];
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);
  const quickCsvInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCampusId, setSelectedCampusId] = useState<string>('all');
  const [selectedDeptId, setSelectedDeptId] = useState<string>('all');
  const [energyDay, setEnergyDay] = useState<DayOfWeek>('Monday');
  const [energySlotIndex, setEnergySlotIndex] = useState<number>(effectiveSlots[0]?.index ?? 0);
  const [isQuickImporting, setIsQuickImporting] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleQuickCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (!files.length || !onQuickImportDataset) return;

    setIsQuickImporting(true);
    setActionBanner(null);
    try {
      const parsedBundles = [];
      for (const file of files) {
        const text = await file.text();
        if (!text.trim()) continue;
        const { bundle } = normalizeDatasetInput(text, 'auto', file.name);
        parsedBundles.push(bundle);
      }
      if (parsedBundles.length === 0) {
        setActionBanner({ type: 'err', text: 'Selected CSV/JSON file(s) are empty.' });
        return;
      }
      const combined = combineParsedDatasetBundles(parsedBundles);
      const totalRows =
        combined.departments.length +
        combined.classes.length +
        combined.sections.length +
        combined.teachers.length +
        combined.rooms.length +
        combined.subjects.length +
        combined.admissions.length +
        combined.students.length +
        combined.examNotifications.length +
        combined.notices.length;

      if (totalRows === 0) {
        setActionBanner({
          type: 'err',
          text: 'No valid university records were found in the selected CSV/JSON file(s).',
        });
        return;
      }

      const res = await onQuickImportDataset(combined, {
        category: 'auto',
        mode: 'merge',
        autoGenerateTimetable: true,
        autoRunMerit: true,
      });

      if (!res.ok) {
        setActionBanner({ type: 'err', text: res.error || 'CSV import failed.' });
        return;
      }

      const c = res.counts;
      setActionBanner({
        type: 'ok',
        text: c
          ? `Saved ${files.length} file(s) automatically: ${c.departments} dept(s), ${c.teachers} teacher(s), ${c.rooms} room(s), ${c.subjects} subject(s), ${c.students} student(s), ${c.admissions} admission(s), ${c.scheduledSessions} timetable slot(s).`
          : `Saved ${files.length} file(s) automatically.`,
      });
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to read or import the selected CSV/JSON file.',
      });
    } finally {
      setIsQuickImporting(false);
    }
  };

  const visibleDepartments = useMemo(
    () =>
      selectedCampusId === 'all'
        ? departments
        : departments.filter((d) => !d.campusId || d.campusId === selectedCampusId),
    [departments, selectedCampusId]
  );

  const deptAdmins = useMemo(
    () => adminUsers.filter((u) => u.role === 'DEPARTMENT_ADMIN'),
    [adminUsers]
  );

  const selectedDept = useMemo(
    () => (selectedDeptId === 'all' ? null : departments.find((d) => d.id === selectedDeptId) || null),
    [departments, selectedDeptId]
  );

  const scopedTeachers = useMemo(
    () =>
      selectedDeptId === 'all'
        ? teachers
        : teachers.filter((t) => t.departmentId === selectedDeptId),
    [teachers, selectedDeptId]
  );

  const scopedSubjects = useMemo(
    () =>
      selectedDeptId === 'all'
        ? subjects
        : subjects.filter((s) => isSubjectAssignedToDepartment(s, selectedDeptId)),
    [subjects, selectedDeptId]
  );

  const scopedRooms = useMemo(
    () =>
      selectedDeptId === 'all'
        ? rooms
        : rooms.filter((r) => !r.departmentId || r.departmentId === selectedDeptId),
    [rooms, selectedDeptId]
  );

  const scopedEntries = useMemo(
    () =>
      selectedDeptId === 'all'
        ? timetable
        : timetable.filter((e) => e.departmentId === selectedDeptId),
    [timetable, selectedDeptId]
  );

  const scopedClasses = useMemo(
    () =>
      selectedDeptId === 'all'
        ? state.classes ?? []
        : (state.classes ?? []).filter((c) => c.departmentId === selectedDeptId),
    [state.classes, selectedDeptId]
  );

  const scopedSections = useMemo(() => {
    const classIds = new Set(scopedClasses.map((c) => c.id));
    return (state.sections ?? []).filter((sec) => classIds.has(sec.classId));
  }, [state.sections, scopedClasses]);

  const scopedAdmins = useMemo(
    () =>
      selectedDeptId === 'all'
        ? deptAdmins
        : deptAdmins.filter(
            (a) =>
              a.primaryDepartmentId === selectedDeptId ||
              a.assignedDepartmentIds.includes(selectedDeptId)
          ),
    [deptAdmins, selectedDeptId]
  );

  const scopedLogs = useMemo(() => {
    const filtered =
      selectedDeptId === 'all'
        ? auditLogs
        : auditLogs.filter((l) => l.departmentId === selectedDeptId);
    return filtered.slice(0, 8);
  }, [auditLogs, selectedDeptId]);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const labSubjectIds = useMemo(
    () => new Set(subjects.filter((s) => s.isLab).map((s) => s.id)),
    [subjects]
  );

  const totalClashes =
    verification.teacherClashes +
    (verification.studentClashes ?? 0) +
    verification.roomClashes +
    (verification.capacityMismatches ?? 0) +
    verification.freeGaps +
    verification.labMismatches +
    (verification.labEquipmentMismatches ?? 0) +
    (verification.availabilityViolations ?? 0);

  const handleExportUniversitySummary = () => {
    const csvEscape = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      'Code',
      'Department',
      'Faculty',
      'Teachers',
      'Subjects',
      'Dept Dedicated Rooms',
      'Shared Campus Rooms',
      'Weekly Sessions',
      'Morning Sessions',
      'Evening Sessions',
      'Lab Sessions',
      'Active Admins',
    ];
    const sharedRoomsCount = rooms.filter((r) => !r.departmentId && r.isOperational !== false).length;
    const rows = [header.map(csvEscape).join(',')];
    for (const d of departments) {
      const dTeachers = teachers.filter((t) => t.departmentId === d.id).length;
      const dSubjects = subjects.filter((s) => isSubjectAssignedToDepartment(s, d.id)).length;
      const dRooms = rooms.filter((r) => r.departmentId === d.id).length;
      const dEntries = timetable.filter((e) => e.departmentId === d.id);
      const dAdmins = deptAdmins.filter(
        (a) => a.isActive && (a.primaryDepartmentId === d.id || a.assignedDepartmentIds.includes(d.id))
      ).length;
      rows.push(
        [
          d.code,
          d.name,
          d.faculty,
          dTeachers,
          dSubjects,
          dRooms,
          sharedRoomsCount,
          dEntries.length,
          dEntries.filter((e) => e.shift === 'Morning').length,
          dEntries.filter((e) => e.shift === 'Evening').length,
          dEntries.filter((e) => labSubjectIds.has(e.subjectId)).length,
          dAdmins,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
    const blob = new Blob([`\uFEFF${rows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${getSafeExportPrefix(state)}_University_Report.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadJsonBackup = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      universityName: state.universityName,
      universityShortName: state.universityShortName,
      universityTagline: state.universityTagline,
      brandPrimaryColor: state.brandPrimaryColor,
      brandAccentColor: state.brandAccentColor,
      academicTerm: state.academicTerm,
      semestersCount: state.semestersCount,
      departments: state.departments,
      classes: state.classes ?? [],
      sections: state.sections ?? [],
      rooms: state.rooms,
      teachers: state.teachers,
      subjects: state.subjects,
      timetable: state.timetable,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${getSafeExportPrefix(state)}_Full_Backup.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const conflicts = verification.conflicts ?? [];

  return (
    <div className="space-y-6">
      {/* Top Central Control Bar with Dynamic Department Selector */}
      <section className="rounded-2xl border border-[#CBD5E1] border-t-4 border-t-[#0F294A] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-md bg-[#0F294A] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                Super Admin Command Center
              </span>
              {totalClashes === 0 && !needsRegeneration ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  0 Clashes Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  {needsRegeneration ? 'Regeneration Recommended' : `${totalClashes} Conflict(s)`}
                </span>
              )}
            </div>
            <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
              {selectedDept
                ? `${selectedDept.name} (${selectedDept.code}) Overview`
                : `${state.universityName || 'CampusGrid University'} · Central Dashboard`}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {selectedDept
                ? `Inspecting department metrics, faculty load, administrators, and activity for ${selectedDept.name} (${state.academicTerm || 'Fall 2026'}).`
                : `University-wide visibility across ${departments.length} departments, ${deptAdmins.filter((a) => a.isActive).length} active department administrators, and ${semestersCount} semesters.`}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end shrink-0">
            {campuses.length > 0 && (
              <div className="min-w-[175px]">
                <label
                  htmlFor="super-campus-selector"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Campus Filter
                </label>
                <select
                  id="super-campus-selector"
                  value={selectedCampusId}
                  onChange={(e) => setSelectedCampusId(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-sm font-bold text-[#0F294A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                >
                  <option value="all">All Campuses ({campuses.length})</option>
                  {campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="min-w-[205px]">
              <label
                htmlFor="super-dept-selector"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1"
              >
                Department Filter
              </label>
              <select
                id="super-dept-selector"
                value={selectedDeptId}
                onChange={(e) => setSelectedDeptId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2 text-sm font-bold text-[#0F294A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              >
                <option value="all">All Departments ({visibleDepartments.length})</option>
                {visibleDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => onGenerateTimetable(selectedDeptId === 'all' ? undefined : selectedDeptId)}
              disabled={isGenerating}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isGenerating
                ? 'Generating...'
                : selectedDept
                ? `Regenerate ${selectedDept.code}`
                : 'Generate University Schedule'}
            </button>
          </div>
        </div>

        {/* Quick Navigation Actions */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => onNavigateTab('admins')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer"
          >
            <UserCog className="h-3.5 w-3.5" aria-hidden="true" />
            Manage Department Admins ({deptAdmins.length})
          </button>
          {onOpenImportDataset && (
            <button
              type="button"
              onClick={onOpenImportDataset}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#0F294A] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import / Upload University Data (JSON/CSV)
            </button>
          )}
          {onQuickImportDataset && (
            <>
              <input
                ref={quickCsvInputRef}
                type="file"
                accept=".csv,.json,.txt"
                multiple
                onChange={handleQuickCsvUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isQuickImporting}
                onClick={() => quickCsvInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                {isQuickImporting ? 'Saving CSV...' : 'Upload CSV & Save'}
              </button>
            </>
          )}
          {onOpenPromoteStudents && (
            <button
              type="button"
              onClick={onOpenPromoteStudents}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#1D4ED8] cursor-pointer"
            >
              <GraduationCap className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Promote Students to Next Semester
            </button>
          )}
          {onOpenSelectiveClearModal && (
            <button
              type="button"
              onClick={onOpenSelectiveClearModal}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-extrabold text-rose-800 hover:bg-rose-100 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear / Delete Data
            </button>
          )}
          <button
            type="button"
            onClick={onOpenUniversitySettings}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D97706]/40 bg-amber-50/70 px-3.5 py-1.5 text-xs font-extrabold text-[#0F294A] hover:bg-amber-100/80 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
            Logo &amp; University Branding
          </button>
          <button
            type="button"
            onClick={() => onNavigateManage('classes')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            Classes &amp; Sections ({scopedClasses.length}/{scopedSections.length})
          </button>
          <button
            type="button"
            onClick={() => (onOpenAddDepartment ? onOpenAddDepartment() : onNavigateManage('departments'))}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Department
          </button>
          <button
            type="button"
            onClick={() => onNavigateManage('departments')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
          >
            <Building2 className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
            Manage Departments ({departments.length})
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('notifications')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
          >
            <Mail className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            Email Alerts
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('backup')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
          >
            <HardDrive className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
            Backup &amp; Recovery
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('audit')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
          >
            <Activity className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            Audit Logs ({auditLogs.length})
          </button>
          <button
            type="button"
            onClick={handleExportUniversitySummary}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            University Report CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadJsonBackup}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            Quick JSON Export
          </button>
          {onOpenChangePassword && (
            <button
              type="button"
              onClick={onOpenChangePassword}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
              Change Password
            </button>
          )}
        </div>

        {actionBanner && (
          <div
            role={actionBanner.type === 'err' ? 'alert' : 'status'}
            className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-bold ${
              actionBanner.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {actionBanner.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
              )}
              <span>{actionBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="text-[11px] font-extrabold underline opacity-80 hover:opacity-100 cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {departments.length === 0 && teachers.length === 0 && subjects.length === 0 && onQuickImportDataset && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
            <div>
              <p className="font-extrabold">Workspace is empty and ready for your CSV dataset.</p>
              <p className="mt-0.5 text-[11px] font-medium text-emerald-800">
                Select one or multiple CSV/JSON files (Departments, Teachers, Rooms, Subjects, Students, Admissions) to save automatically and generate a conflict-free timetable.
              </p>
            </div>
            <button
              type="button"
              disabled={isQuickImporting}
              onClick={() => quickCsvInputRef.current?.click()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-800 cursor-pointer shrink-0"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {isQuickImporting ? 'Saving...' : 'Upload CSV File Now'}
            </button>
          </div>
        )}

        {(() => {
          const scopedUnscheduled = (verification.unscheduledSubjects ?? []).filter(
            (u) => selectedDeptId === 'all' || u.departmentId === selectedDeptId
          );
          if (scopedUnscheduled.length === 0) return null;
          return (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-extrabold text-amber-900">
                    {scopedUnscheduled.length} Subject(s) Had Unscheduled Sessions
                  </p>
                  <ul className="space-y-0.5 list-disc pl-4 font-medium text-amber-900">
                    {scopedUnscheduled.map((u) => (
                      <li key={`${u.departmentId}|${u.subjectId}`}>
                        <strong>
                          {deptMap.get(u.departmentId)?.code || u.departmentId} · {u.code} {u.name}
                        </strong>{' '}
                        (Sem {u.semester} Sec {u.section} {u.shift}, {u.scheduledSessions}/{u.expectedSessions} hrs):{' '}
                        {u.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          );
        })()}
      </section>

      {/* 5 University-Wide / Scoped KPI Cards */}
      <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => onNavigateManage('departments')}
          className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F294A] text-white">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
            {selectedDept ? 1 : departments.length}
          </p>
          <p className="text-xs font-bold text-slate-600">
            {selectedDept ? 'Selected Dept' : 'Total Departments'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateManage('teachers')}
          className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1D4ED8] text-white">
            <Users className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
            {scopedTeachers.length}
          </p>
          <p className="text-xs font-bold text-slate-600">Teachers</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateManage('subjects')}
          className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0284C7] text-white">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
            {scopedSubjects.length}
          </p>
          <p className="text-xs font-bold text-slate-600">Subjects &amp; Labs</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateManage('rooms')}
          className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#B45309] text-white">
            <DoorOpen className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
            {scopedRooms.length}
          </p>
          <p className="text-xs font-bold text-slate-600">Classrooms &amp; Labs</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('timetable')}
          className="col-span-2 sm:col-span-1 rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-sm transition-all hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-[#0F294A] tabular-nums">
            {scopedEntries.length}
          </p>
          <p className="text-xs font-bold text-slate-600">Scheduled Classes/Wk</p>
        </button>
      </section>

      {/* University ERP Operations Analytics Strip */}
      {(() => {
        const admissionsList =
          selectedDeptId === 'all'
            ? state.admissions ?? []
            : (state.admissions ?? []).filter((a) => a.departmentId === selectedDeptId);
        const pendingAdm = admissionsList.filter((a) => a.status === 'Pending').length;
        const selectedAdm = admissionsList.filter((a) => a.status === 'Selected').length;
        const studentsList =
          selectedDeptId === 'all'
            ? state.students ?? []
            : (state.students ?? []).filter((s) => s.departmentId === selectedDeptId);
        const paidStudents = studentsList.filter((s) => s.feeStatus === 'Paid').length;
        const unpaidStudents = studentsList.length - paidStudents;
        const shiftCfg = state.shiftConfig ?? DEFAULT_SHIFT_CONFIG;
        const fbWin = state.feedbackWindow;
        return (
          <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => onNavigateTab('admissions')}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-xs hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Admissions &amp; Merit</p>
              <p className="mt-1 font-display text-lg font-extrabold text-[#0F294A] tabular-nums">
                {pendingAdm} Pending · {selectedAdm} Selected
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#1D4ED8]">Run automated merit allocation →</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('fees')}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-xs hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Fee Clearance &amp; Exams</p>
              <p className="mt-1 font-display text-lg font-extrabold text-[#0F294A] tabular-nums">
                {paidStudents} Paid · <span className="text-amber-700">{unpaidStudents} Unpaid</span>
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#1D4ED8]">Auto Fee Alerts &amp; Paid-only Exams →</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigateManage('classes')}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-xs hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Dynamic Shifts</p>
              <p className="mt-1 font-display text-lg font-extrabold text-[#0F294A] tabular-nums">
                {shiftCfg.lectureDurationMinutes}m Lecture Duration
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#1D4ED8] tabular-nums">
                {shiftCfg.morningStart}–{shiftCfg.morningEnd} · {shiftCfg.eveningStart}–{shiftCfg.eveningEnd}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('notices')}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 text-left shadow-xs hover:border-[#1D4ED8] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Notices &amp; Feedback</p>
              <p className="mt-1 font-display text-lg font-extrabold text-[#0F294A] tabular-nums">
                {(state.notices ?? []).length} Notices · {fbWin?.isOpen ? 'Window Open' : 'Window Closed'}
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#1D4ED8]">Notice Board &amp; Attendance ({(state.attendanceRecords ?? []).length}) →</p>
            </button>
          </section>
        );
      })()}

      {/* SaaS Subscription Status + Empty / Idle Rooms Energy Optimization */}
      {(() => {
        const activeSlot =
          effectiveSlots.find((s) => s.index === energySlotIndex) || effectiveSlots[0];
        const snapshot = computeIdleRoomsSnapshot({
          rooms: scopedRooms,
          timetable,
          day: energyDay,
          slotIndex: activeSlot?.index ?? 0,
          shift: activeSlot?.shift ?? 'Morning',
          campusId: selectedCampusId === 'all' ? undefined : selectedCampusId,
        });
        const saas = state.saasPlan || {
          planTier: 'Pro',
          status: 'Active',
          institutionCode: state.universityShortName || 'CG',
          maxCampuses: 6,
          maxDepartments: 20,
          maxStudents: 6000,
          renewalDate: '2027-06-30',
        };
        const studentCount = (state.students ?? []).length;
        return (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-4 rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    SaaS Subscription Plan
                  </span>
                  <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                    {saas.planTier} · {saas.status}
                  </span>
                </div>
                <p className="mt-2 font-display text-lg font-extrabold text-[#0F294A]">
                  {campuses.length || 1} / {saas.maxCampuses} Campuses · {departments.length} / {saas.maxDepartments} Depts
                </p>
                <p className="mt-1 text-xs text-slate-600 tabular-nums">
                  Enrolled Students: <strong>{studentCount}</strong> / {saas.maxStudents.toLocaleString()} · Max {state.maxSectionCapacity ?? 50}/section
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenUniversitySettings}
                className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 text-xs font-extrabold text-[#0F294A] hover:border-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
              >
                Configure Campuses, Capacity &amp; SaaS Plan →
              </button>
            </div>

            <div className="lg:col-span-8 rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
                    <Zap className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                      Energy Optimization · Empty &amp; Idle Rooms ({snapshot.idleRooms.length}/{snapshot.totalOperationalRooms} Free)
                    </h3>
                    <p className="text-[11px] font-medium text-slate-500">
                      Facility ops can power off AC &amp; lights in {snapshot.idleRooms.length} idle room(s) (~{snapshot.estimatedAcUnitsSaved} HVAC zones · {snapshot.energyUtilizationPercent}% room occupancy).
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label="Energy monitor day"
                    value={energyDay}
                    onChange={(e) => setEnergyDay(e.target.value as DayOfWeek)}
                    className="min-h-[34px] rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 text-xs font-bold text-[#0F294A]"
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Energy monitor slot"
                    value={activeSlot?.index ?? 0}
                    onChange={(e) => setEnergySlotIndex(Number(e.target.value))}
                    className="min-h-[34px] rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 text-xs font-bold text-[#0F294A] tabular-nums"
                  >
                    {effectiveSlots.map((sl) => (
                      <option key={sl.index} value={sl.index}>
                        {sl.shift} · {sl.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {snapshot.totalOperationalRooms === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-600">
                  No operational classrooms or labs configured yet. Add or import rooms to enable live HVAC &amp; idle-room monitoring.
                </p>
              ) : snapshot.idleRooms.length === 0 ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900">
                  All {snapshot.totalOperationalRooms} operational rooms are occupied during {energyDay} ({activeSlot?.label}).
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {snapshot.idleRooms.slice(0, 14).map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="font-mono font-extrabold text-emerald-900">{r.code}</span>
                      <span className="text-emerald-800"> · {r.building} (Cap {r.capacity}) · AC Off</span>
                    </div>
                  ))}
                  {snapshot.idleRooms.length > 14 && (
                    <span className="self-center text-[11px] font-bold text-slate-500">
                      +{snapshot.idleRooms.length - 14} more idle rooms
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {/* Department-Wise Statistics Table */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3F72] bg-[#0F294A] px-6 py-4">
          <div>
            <h3 className="font-display text-base font-extrabold text-white">
              Department-Wise Statistics &amp; Timetable Coverage
            </h3>
            <p className="text-xs font-medium text-slate-300">
              Click any department to inspect its scoped overview on this dashboard.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedDeptId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedDeptId('all')}
                className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25 cursor-pointer"
              >
                Show All Departments
              </button>
            )}
            <button
              type="button"
              onClick={() => (onOpenAddDepartment ? onOpenAddDepartment() : onNavigateManage('departments'))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97706] px-3 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#B45309] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Department
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F1F5F9] text-xs font-extrabold text-[#0F294A]">
                <th className="px-5 py-3">Department</th>
                <th className="px-5 py-3 text-right">Teachers</th>
                <th className="px-5 py-3 text-right">Subjects</th>
                <th className="px-5 py-3 text-right" title="Dedicated department rooms + unassigned shared campus rooms">
                  Rooms (Dept / Shared)
                </th>
                <th className="px-5 py-3 text-right">Sessions/Wk</th>
                <th className="px-5 py-3">Assigned Admins</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {departments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-xs font-medium text-slate-500">
                    No departments configured yet. Click &ldquo;Add Department&rdquo; or use &ldquo;Import / Upload Data&rdquo; to set up your university structure.
                  </td>
                </tr>
              ) : (() => {
                const sharedRoomsCount = rooms.filter(
                  (r) => !r.departmentId && r.isOperational !== false
                ).length;
                return departments.map((dept) => {
                  const dTeachers = teachers.filter((t) => t.departmentId === dept.id).length;
                  const dSubjects = subjects.filter((s) => isSubjectAssignedToDepartment(s, dept.id)).length;
                  const dRooms = rooms.filter((r) => r.departmentId === dept.id).length;
                  const dEntries = timetable.filter((e) => e.departmentId === dept.id);
                  const dAdmins = deptAdmins.filter(
                    (a) =>
                      a.primaryDepartmentId === dept.id || a.assignedDepartmentIds.includes(dept.id)
                  );
                  const isSelected = selectedDeptId === dept.id;
                  const badgeStyle = DEPT_BADGE_STYLES[dept.id] || 'bg-[#0F294A] text-white';

                  return (
                    <tr
                      key={dept.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-extrabold ${badgeStyle}`}
                          >
                            {dept.code}
                          </span>
                          <div>
                            <p className="font-bold text-[#0F294A]">{dept.name}</p>
                            <p className="text-[11px] font-medium text-slate-500">
                              {dept.faculty} Faculty
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                        {dTeachers}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                        {dSubjects}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-bold text-slate-700 tabular-nums whitespace-nowrap">
                        <span>{dRooms}</span>
                        {sharedRoomsCount > 0 && (
                          <span className="ml-1 text-[11px] font-semibold text-[#1D4ED8]">
                            (+{sharedRoomsCount} shared)
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                        {dEntries.length} ({dEntries.filter((e) => e.shift === 'Morning').length}M /{' '}
                        {dEntries.filter((e) => e.shift === 'Evening').length}E)
                      </td>
                    <td className="px-5 py-3.5 text-xs">
                      {dAdmins.length === 0 ? (
                        <span className="font-semibold text-amber-700">Unassigned</span>
                      ) : (
                        <div className="space-y-0.5">
                          {dAdmins.slice(0, 2).map((a) => (
                            <div key={a.id} className="flex items-center gap-1.5">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  a.isActive ? 'bg-emerald-600' : 'bg-rose-500'
                                }`}
                              />
                              <span className="font-semibold text-[#0F294A]">{a.fullName}</span>
                            </div>
                          ))}
                          {dAdmins.length > 2 && (
                            <span className="text-[11px] text-slate-500">
                              +{dAdmins.length - 2} more
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDeptId(isSelected ? 'all' : dept.id)
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#0F294A] text-white'
                            : 'border border-slate-300 bg-white text-[#0F294A] hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Inspect'}
                      </button>
                    </td>
                  </tr>
                );
                });
              })()}
            </tbody>
          </table>
        </div>
      </section>

      {/* Two-Column Bottom Section: Department Administrators & Recent Audit Activities */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Department Administrators Roster */}
        <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 bg-[#F8FAFC] px-5 py-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <h3 className="font-display text-base font-extrabold text-[#0F294A]">
                Department Administrators ({scopedAdmins.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('admins')}
              className="text-xs font-extrabold text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Manage Accounts →
            </button>
          </div>

          <div className="divide-y divide-slate-200">
            {scopedAdmins.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                No department administrators assigned to this scope yet.
              </p>
            ) : (
              scopedAdmins.slice(0, 6).map((admin) => (
                <div
                  key={admin.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#F8FAFC]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-[#0F294A]">
                        {admin.fullName}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          admin.isActive
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {admin.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-xs text-slate-500">
                      {admin.email}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-[#1D4ED8]">
                      {admin.assignedDepartmentIds
                        .map((id) => deptMap.get(id)?.code || id)
                        .join(', ')}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {Object.values(admin.permissions).filter(Boolean).length}/7 permissions
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Recent Administrative Activities */}
        <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 bg-[#F8FAFC] px-5 py-4">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              <h3 className="font-display text-base font-extrabold text-[#0F294A]">
                Recent Administrative Activity
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('audit')}
              className="text-xs font-extrabold text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Full Audit Trail →
            </button>
          </div>

          <div className="divide-y divide-slate-200">
            {scopedLogs.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                No administrative audit events recorded yet for this selection.
              </p>
            ) : (
              scopedLogs.map((log) => (
                <div key={log.id} className="px-5 py-3.5 hover:bg-[#F8FAFC]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-extrabold text-[#1D4ED8]">
                      {log.action}
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {new Date(log.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-[#0F294A]">{log.details}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    By {log.actorName} ({log.actorRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Dept Admin'})
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Conflict Diagnostics (shown only if any conflict exists) */}
      {conflicts.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-white shadow-md overflow-hidden">
          <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-6 py-4">
            <div>
              <h3 className="font-display text-base font-extrabold text-[#0F294A]">
                Schedule Conflicts Detected ({conflicts.length})
              </h3>
              <p className="text-xs text-amber-800">
                Apply a suggested alternative slot or regenerate the timetable.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onGenerateTimetable(selectedDeptId === 'all' ? undefined : selectedDeptId)}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-amber-700 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Auto-Resolve
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {conflicts.slice(0, 6).map((conf) => (
              <div key={conf.id} className="px-6 py-4 space-y-2">
                <p className="text-sm font-extrabold text-[#0F294A]">{conf.title}</p>
                <p className="text-xs text-slate-600">{conf.description}</p>
                {onMoveEntry && conf.entryId && conf.suggestions && conf.suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {conf.suggestions.map((sug) => (
                      <button
                        key={`${sug.day}-${sug.slotIndex}-${sug.roomId}`}
                        type="button"
                        onClick={() =>
                          onMoveEntry(conf.entryId!, sug.day, sug.slotIndex, sug.roomId)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1 text-xs font-bold text-[#0F294A] hover:bg-[#0F294A] hover:text-white cursor-pointer"
                      >
                        <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                        {sug.day.slice(0, 3)} {sug.slotLabel} · {sug.roomCode}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <StudentCredentialsPanel
        students={state.students || []}
        departments={departments}
        isSuperAdmin={true}
        title="Global Student Roll-Number Passwords & Reset Controls"
      />
    </div>
  );
};
