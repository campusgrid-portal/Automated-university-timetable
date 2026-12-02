import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  ExternalLink,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  Search,
  Share2,
  Shield,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { AppState, AuthSession } from '../types/timetable';
import {
  bootstrapSuperAdminApi,
  fetchSuperAdminStatusApi,
  loginAdminCredentials,
  loginStudentApi,
} from '../utils/api';
import { getBrandTheme, getHeaderGradientStyle } from '../utils/branding';
import { MOBILE_ADMIN_RESTRICTION_MESSAGE, useIsMobileExperience } from '../utils/device';
import { UniversityBrandMark } from './UniversityBrandMark';

interface RoleAccessScreenProps {
  state: AppState;
  onAuthenticated: (session: AuthSession) => void;
  onOpenTeacherForm?: () => void;
  onOpenAdmissionForm?: () => void;
  onBackToHome?: () => void;
  highlightedPortal?: 'student' | 'teacher' | 'admin' | null;
}

function formatShiftLabel(shift: string): string {
  if (shift === 'Both') return 'Morning & Evening';
  return `${shift} Shift`;
}

export const RoleAccessScreen: React.FC<RoleAccessScreenProps> = ({
  state,
  onAuthenticated,
  onOpenTeacherForm,
  onOpenAdmissionForm,
  onBackToHome,
  highlightedPortal,
}) => {
  const { departments, teachers } = state;
  const isMobile = useIsMobileExperience();

  // Admin Portal Mode: Department Admin vs Super Admin
  const [adminMode, setAdminMode] = useState<'department' | 'super'>('department');
  const [deptLoginByEmail, setDeptLoginByEmail] = useState(false);
  const [adminDeptId, setAdminDeptId] = useState<string>(departments[0]?.id || 'dept-it');
  const [deptAdminEmail, setDeptAdminEmail] = useState('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [showDemoPasswords, setShowDemoPasswords] = useState<boolean>(false);

  // Super Admin state (pre-seeded in localStorage on first load)
  const [superConfigured, setSuperConfigured] = useState<boolean>(true);
  const [superFullName, setSuperFullName] = useState('University Registrar');
  const [superEmail, setSuperEmail] = useState('superadmin@campusgrid.edu');
  const [superPassword, setSuperPassword] = useState('');

  // Teacher Login state
  const [teacherSearch, setTeacherSearch] = useState<string>('');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(teachers[0]?.id || '');
  const [copiedTeacherForm, setCopiedTeacherForm] = useState(false);

  const quickPaidStudent = useMemo(
    () => (state.students ?? []).find((s) => s.feeStatus === 'Paid'),
    [state.students]
  );
  const quickUnpaidStudent = useMemo(
    () => (state.students ?? []).find((s) => s.feeStatus === 'Unpaid'),
    [state.students]
  );

  // Student Login state
  const [studentIdentifier, setStudentIdentifier] = useState<string>(
    () => quickPaidStudent?.rollNumber || (state.students ?? [])[0]?.rollNumber || ''
  );
  const [studentPassword, setStudentPassword] = useState<string>('');
  const [showStudentPw, setShowStudentPw] = useState<boolean>(false);
  const [studentError, setStudentError] = useState<string | null>(null);
  const [isStudentLoggingIn, setIsStudentLoggingIn] = useState<boolean>(false);

  useEffect(() => {
    if (isMobile) return;
    fetchSuperAdminStatusApi()
      .then((res) => {
        setSuperConfigured(Boolean(res.configured));
      })
      .catch(() => {
        setSuperConfigured(true);
      });
  }, [isMobile]);

  const teacherFormUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?teacher-form=all` : '?teacher-form=all';
  const savedGoogleFormUrl =
    typeof window !== 'undefined' ? localStorage.getItem('campusgrid_google_form_url_all') || '' : '';

  const brand = useMemo(() => getBrandTheme(state), [state]);

  const handleCopyOrShareTeacherForm = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${brand.name} — Teacher Registration Form`,
          text: 'Submit your faculty profile & teaching shift:',
          url: teacherFormUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(teacherFormUrl);
      setCopiedTeacherForm(true);
      window.setTimeout(() => setCopiedTeacherForm(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const deptMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d])),
    [departments]
  );

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.employeeCode.toLowerCase().includes(q) ||
        (t.qualification?.toLowerCase().includes(q) ?? false) ||
        t.shift.toLowerCase().includes(q) ||
        (deptMap.get(t.departmentId)?.name.toLowerCase().includes(q) ?? false)
    );
  }, [teachers, teacherSearch, deptMap]);

  const activeTeacherId = useMemo(() => {
    if (filteredTeachers.some((t) => t.id === selectedTeacherId)) return selectedTeacherId;
    return filteredTeachers[0]?.id || teachers[0]?.id || '';
  }, [filteredTeachers, selectedTeacherId, teachers]);

  const activeTeacher = useMemo(
    () => teachers.find((t) => t.id === activeTeacherId),
    [teachers, activeTeacherId]
  );

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setIsLoggingIn(true);
    try {
      if (adminMode === 'super') {
        const cleanedEmail = superEmail.trim();
        const res =
          superConfigured === false
            ? await bootstrapSuperAdminApi({
                fullName: superFullName.trim(),
                email: cleanedEmail,
                password: superPassword,
              })
            : await loginAdminCredentials({
                email: cleanedEmail,
                password: superPassword,
              });

        onAuthenticated({
          role: 'admin',
          rbacRole: res.rbacRole,
          adminUserId: res.adminUserId,
          fullName: res.fullName,
          userEmail: res.userEmail,
          token: res.token,
          departmentId: res.departmentId,
          departmentName: res.departmentName,
          allowedDepartmentIds: res.allowedDepartmentIds,
          permissions: res.permissions,
          isRegistrar: res.isRegistrar,
          authProvider: 'department',
        });
      } else {
        const res = await loginAdminCredentials(
          deptLoginByEmail
            ? { email: deptAdminEmail.trim(), password }
            : { departmentId: adminDeptId, password }
        );
        onAuthenticated({
          role: 'admin',
          rbacRole: res.rbacRole,
          adminUserId: res.adminUserId,
          fullName: res.fullName,
          userEmail: res.userEmail,
          token: res.token,
          departmentId: res.departmentId,
          departmentName: res.departmentName,
          allowedDepartmentIds: res.allowedDepartmentIds,
          permissions: res.permissions,
          isRegistrar: res.isRegistrar,
          authProvider: 'department',
        });
      }
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleTeacherEnter = (e: React.FormEvent) => {
    e.preventDefault();
    const teacher = teachers.find((t) => t.id === activeTeacherId);
    if (!teacher) return;
    const dept = deptMap.get(teacher.departmentId);
    onAuthenticated({
      role: 'teacher',
      rbacRole: 'TEACHER',
      teacherId: teacher.id,
      teacherName: teacher.name,
      departmentId: teacher.departmentId,
      departmentName: dept?.name,
    });
  };

  const handleStudentLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStudentError(null);
    setIsStudentLoggingIn(true);
    try {
      const res = await loginStudentApi({
        identifier: studentIdentifier.trim(),
        password: studentPassword,
      });
      onAuthenticated({
        role: 'student',
        rbacRole: 'STUDENT',
        token: res.token,
        studentId: res.student.id,
        rollNumber: res.student.rollNumber,
        studentName: res.student.name,
        departmentId: res.student.departmentId,
        departmentName: res.departmentName,
        classId: res.student.classId,
        sectionId: res.student.sectionId,
        semester: res.student.semester,
        section: res.student.section,
        shift: res.student.shift,
        userEmail: res.student.email,
      });
    } catch (err) {
      setStudentError(err instanceof Error ? err.message : 'Student login failed.');
    } finally {
      setIsStudentLoggingIn(false);
    }
  };

  const handleStudentEnter = () => {
    onAuthenticated({ role: 'student', rbacRole: 'STUDENT' });
  };

  return (
    <div className="min-h-[100dvh] oceanic-page-bg text-[#0F172A] flex flex-col">
      {/* Prestigious University Chancellor Navy Header */}
      <header
        style={{
          ...getHeaderGradientStyle(brand.primaryColor),
          borderTopColor: brand.accentColor,
        }}
        className="border-t-[4px] border-b border-white/15 pb-14 pt-5 shadow-lg shadow-slate-900/15"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <UniversityBrandMark state={state} size="md" />
              <div>
                <span className="font-display text-xl font-extrabold tracking-tight text-white">
                  {brand.name}
                </span>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">
                  {brand.tagline}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onBackToHome && (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-white/10 border border-white/20 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-white/20 whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Front Page
                </button>
              )}
              {onOpenAdmissionForm && (
                <button
                  type="button"
                  onClick={onOpenAdmissionForm}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700 whitespace-nowrap cursor-pointer"
                >
                  <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Online Admission Form</span>
                </button>
              )}
              {onOpenTeacherForm && (
                <>
                  <button
                    type="button"
                    onClick={onOpenTeacherForm}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#D97706] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#B45309] whitespace-nowrap cursor-pointer"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Teacher Registration Form</span>
                    <span className="sm:hidden">Teacher Form</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyOrShareTeacherForm}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-white/15 border border-white/25 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-white/25 whitespace-nowrap cursor-pointer"
                    title="Copy or Share Teacher Form Link"
                  >
                    {copiedTeacherForm ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Share Form</span>
                      </>
                    )}
                  </button>
                </>
              )}
              {savedGoogleFormUrl && (
                <a
                  href={savedGoogleFormUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#4338CA] px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#312E81] whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Google Form</span>
                </a>
              )}
            </div>
          </div>

          <div className="mt-6 max-w-3xl">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {state.universityName || 'CampusGrid University'} · {state.academicTerm || 'Fall 2026'}
            </h1>
            <p className="mt-1.5 text-sm font-medium text-slate-200">
              Enterprise clash-free scheduling across Morning (09:00 AM – 12:00 PM) &amp; Evening (01:00 PM – 04:00 PM) shifts, Practical Labs, {departments.length} Departments, and {state.semestersCount} Semesters.
            </p>
          </div>
        </div>
      </header>

      {/* 3 Elevated University Portal Cards */}
      <main className="mx-auto -mt-8 w-full max-w-6xl flex-1 px-4 pb-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* 1. Student Portal Card */}
          <section
            className={`flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-md shadow-slate-900/5 transition-all ${
              highlightedPortal === 'student'
                ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/20'
                : 'border-[#CBD5E1]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0F294A] text-white shadow-xs">
                  <GraduationCap className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="rounded-md bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8]">
                  Student Sign-In
                </span>
              </div>
              <h2 className="mt-4 font-display text-lg font-extrabold text-[#0F294A]">
                Student Portal
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Sign in with your Roll Number or Email to view your class schedule, attendance, fee status, Paid-only exam slip, and teacher feedback.
              </p>

              <form id="student-login-form" onSubmit={handleStudentLoginSubmit} className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="portal-student-id"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    Roll Number or Email
                  </label>
                  <input
                    id="portal-student-id"
                    type="text"
                    required
                    value={studentIdentifier}
                    onChange={(e) => {
                      setStudentIdentifier(e.target.value);
                      setStudentError(null);
                    }}
                    placeholder="e.g. BSCS-F26-001"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="portal-student-pw"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    Student Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="portal-student-pw"
                      type={showStudentPw ? 'text' : 'password'}
                      required
                      value={studentPassword}
                      onChange={(e) => {
                        setStudentPassword(e.target.value);
                        setStudentError(null);
                      }}
                      placeholder="Demo: Student@123"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-10 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowStudentPw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#0F294A] cursor-pointer"
                      aria-label={showStudentPw ? 'Hide student password' : 'Show student password'}
                    >
                      {showStudentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {(quickPaidStudent || quickUnpaidStudent) && (
                  <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-2.5 text-[11px] space-y-1.5">
                    <p className="font-bold text-[#0F294A]">
                      Quick Account Fill (Default Pw: <span className="font-mono">Student@123</span>):
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {quickPaidStudent && (
                        <button
                          type="button"
                          onClick={() => {
                            setStudentIdentifier(quickPaidStudent.rollNumber);
                            setStudentPassword('Student@123');
                            setStudentError(null);
                          }}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-left font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer truncate"
                        >
                          {quickPaidStudent.rollNumber} · Paid
                        </button>
                      )}
                      {quickUnpaidStudent && (
                        <button
                          type="button"
                          onClick={() => {
                            setStudentIdentifier(quickUnpaidStudent.rollNumber);
                            setStudentPassword('Student@123');
                            setStudentError(null);
                          }}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-left font-bold text-amber-800 hover:bg-amber-100 cursor-pointer truncate"
                        >
                          {quickUnpaidStudent.rollNumber} · Unpaid
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {studentError && (
                  <p role="alert" className="text-xs font-bold text-rose-600">
                    {studentError}
                  </p>
                )}
              </form>
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="submit"
                form="student-login-form"
                disabled={isStudentLoggingIn}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
              >
                {isStudentLoggingIn ? 'Signing In...' : 'Sign In to Student Portal'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleStudentEnter}
                  className="text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Browse Public Timetable (Guest)
                </button>
                {onOpenAdmissionForm && (
                  <button
                    type="button"
                    onClick={onOpenAdmissionForm}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Apply for Admission →
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 2. Teacher Portal Card */}
          <section
            className={`flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-md shadow-slate-900/5 transition-all ${
              highlightedPortal === 'teacher'
                ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/20'
                : 'border-[#CBD5E1]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1D4ED8] text-white shadow-xs">
                  <User className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="rounded-md bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                  {teachers.length} Faculty
                </span>
              </div>
              <h2 className="mt-4 font-display text-lg font-extrabold text-[#0F294A]">
                Faculty &amp; Teacher Portal
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Look up your personal teaching timetable, assigned lecture halls, and practical lab hours.
              </p>

              <form id="teacher-access-form" onSubmit={handleTeacherEnter} className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="portal-teacher-search"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    Search Name, ID, Qualification, or Shift
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="portal-teacher-search"
                      type="text"
                      value={teacherSearch}
                      onChange={(e) => setTeacherSearch(e.target.value)}
                      placeholder="e.g. Tariq, PhD, Morning, Evening"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="portal-teacher-select"
                    className="block text-xs font-bold text-[#0F294A] mb-1"
                  >
                    Faculty Member ({filteredTeachers.length})
                  </label>
                  <select
                    id="portal-teacher-select"
                    value={activeTeacherId}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  >
                    {filteredTeachers.map((t) => {
                      const dept = deptMap.get(t.departmentId);
                      return (
                        <option key={t.id} value={t.id}>
                          {t.name} ({dept?.code} · {formatShiftLabel(t.shift)})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {activeTeacher && (
                  <p className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-slate-700">
                    <strong className="text-[#1D4ED8]">{activeTeacher.qualification || 'Faculty'}</strong> ·{' '}
                    {formatShiftLabel(activeTeacher.shift)} · ID{' '}
                    <span className="font-mono font-bold text-[#0F294A]">{activeTeacher.employeeCode}</span>
                  </p>
                )}
              </form>
            </div>

            <button
              type="submit"
              form="teacher-access-form"
              disabled={!activeTeacherId}
              className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
            >
              View My Timetable
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </section>

          {/* 3. Hierarchical Admin Portal Card (Full Access on Website; Non-Intrusive Overview on Mobile App) */}
          {isMobile ? (
            <section
              className={`flex flex-col justify-between rounded-2xl border bg-slate-50/90 p-5 shadow-xs transition-all ${
                highlightedPortal === 'admin'
                  ? 'border-[#D97706] ring-2 ring-[#D97706]/20'
                  : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F294A] text-amber-300">
                      <Laptop className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="font-display text-base font-extrabold text-[#0F294A]">
                        Admin Portal
                      </h2>
                      <p className="text-[11px] font-semibold text-slate-500">
                        Managed on Desktop Website
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-[#B45309] whitespace-nowrap">
                    Website Only
                  </span>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600">
                  {MOBILE_ADMIN_RESTRICTION_MESSAGE}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#0F294A] tabular-nums">
                  <span>{departments.length} Departments</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>{state.classes?.length ?? 0} Classes</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>{teachers.length} Faculty</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-emerald-700">{state.verification.teacherClashes} Clashes</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleStudentEnter}
                className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#0F294A] hover:bg-slate-100 cursor-pointer"
              >
                Browse Timetables in Student View
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </section>
          ) : (
            <section
              className={`flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-md shadow-slate-900/5 transition-all ${
                highlightedPortal === 'admin'
                  ? 'border-[#D97706] ring-2 ring-[#D97706]/25'
                  : 'border-[#CBD5E1]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-xs ${
                      adminMode === 'super' ? 'bg-[#0F294A]' : 'bg-[#B45309]'
                    }`}
                  >
                    {adminMode === 'super' ? (
                      <ShieldCheck className="h-5 w-5 text-amber-300" aria-hidden="true" />
                    ) : (
                      <Shield className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDemoPasswords((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#1D4ED8] hover:text-[#0F294A] hover:underline cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    {showDemoPasswords
                      ? 'Hide Credentials'
                      : adminMode === 'super'
                      ? 'Super Admin Credentials'
                      : 'Dept Credentials'}
                  </button>
                </div>

                {/* Role Switcher: Department Admin vs Super Admin */}
                <div className="mt-4 grid grid-cols-2 rounded-xl border border-slate-200 bg-[#F1F5F9] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAdminMode('department');
                      setAdminError(null);
                    }}
                    className={`rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                      adminMode === 'department'
                        ? 'bg-[#0F294A] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#0F294A]'
                    }`}
                  >
                    Department Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminMode('super');
                      setAdminError(null);
                    }}
                    className={`rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                      adminMode === 'super'
                        ? 'bg-[#0F294A] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#0F294A]'
                    }`}
                  >
                    Super Admin
                  </button>
                </div>

                {adminMode === 'department' ? (
                  <>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                        Department Admin
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setDeptLoginByEmail((v) => !v);
                          setAdminError(null);
                        }}
                        className="text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        {deptLoginByEmail ? 'Use Dept Selector' : 'Use Admin Email'}
                      </button>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Isolated department-level access for managing teachers, subjects, schedules, and substitutes.
                    </p>

                    {showDemoPasswords && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-slate-800 space-y-1 font-mono">
                        <p className="font-sans font-bold text-[#0F294A] mb-1">
                          Default Dept Credentials:
                        </p>
                        {departments.map((d) => (
                          <p key={d.id}>
                            {d.code}: <strong>{d.code.toLowerCase()}.admin@campusgrid.edu</strong> /{' '}
                            <strong>Admin@123</strong>
                          </p>
                        ))}
                      </div>
                    )}

                    <form id="admin-login-form" onSubmit={handleAdminSubmit} className="mt-4 space-y-3">
                      {!deptLoginByEmail ? (
                        <div>
                          <label
                            htmlFor="portal-admin-dept"
                            className="block text-xs font-bold text-[#0F294A] mb-1"
                          >
                            Department Unit
                          </label>
                          <select
                            id="portal-admin-dept"
                            value={adminDeptId}
                            onChange={(e) => {
                              setAdminDeptId(e.target.value);
                              setAdminError(null);
                            }}
                            className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                          >
                            {departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} Admin ({d.code})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div>
                          <label
                            htmlFor="portal-dept-email"
                            className="block text-xs font-bold text-[#0F294A] mb-1"
                          >
                            Administrator Email
                          </label>
                          <div className="relative">
                            <Mail
                              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                              aria-hidden="true"
                            />
                            <input
                              id="portal-dept-email"
                              type="email"
                              required
                              value={deptAdminEmail}
                              onChange={(e) => {
                                setDeptAdminEmail(e.target.value);
                                setAdminError(null);
                              }}
                              placeholder="it.admin@campusgrid.edu"
                              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="portal-admin-password"
                          className="block text-xs font-bold text-[#0F294A] mb-1"
                        >
                          Coordinator Password
                        </label>
                        <div className="relative">
                          <Lock
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                          />
                          <input
                            id="portal-admin-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              setAdminError(null);
                            }}
                            placeholder="Enter administrator password"
                            className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-10 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#0F294A] cursor-pointer"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      {adminError && (
                        <p role="alert" className="text-xs font-bold text-rose-600">
                          {adminError}
                        </p>
                      )}
                    </form>
                  </>
                ) : (
                  <>
                    <h2 className="mt-3 font-display text-lg font-extrabold text-[#0F294A]">
                      {superConfigured === false
                        ? 'Initialize Central Super Admin'
                        : 'Super Admin Portal'}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {superConfigured === false
                        ? 'One-time setup: claim the central University Super Admin account to manage all departments, admins, settings, and audit logs.'
                        : 'University-wide command center for all departments, administrator accounts, settings, and security audit logs.'}
                    </p>

                    {showDemoPasswords && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-slate-800 space-y-1 font-mono">
                        <p className="font-sans font-bold text-[#0F294A] mb-1">
                          Default Super Admin Credential:
                        </p>
                        <p>
                          Email: <strong>superadmin@campusgrid.edu</strong>
                        </p>
                        <p>
                          Password: <strong>Admin@123</strong>
                        </p>
                      </div>
                    )}

                    <form id="admin-login-form" onSubmit={handleAdminSubmit} className="mt-4 space-y-3">
                      {superConfigured === false && (
                        <div>
                          <label className="block text-xs font-bold text-[#0F294A] mb-1">
                            Full Name
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            value={superFullName}
                            onChange={(e) => setSuperFullName(e.target.value)}
                            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                          />
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="portal-super-email"
                          className="block text-xs font-bold text-[#0F294A] mb-1"
                        >
                          Super Admin Email
                        </label>
                        <div className="relative">
                          <Mail
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                          />
                          <input
                            id="portal-super-email"
                            type="email"
                            required
                            value={superEmail}
                            onChange={(e) => {
                              setSuperEmail(e.target.value);
                              setAdminError(null);
                            }}
                            placeholder="superadmin@campusgrid.edu"
                            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="portal-super-password"
                          className="block text-xs font-bold text-[#0F294A] mb-1"
                        >
                          {superConfigured === false ? 'Create Master Password (min 6 chars)' : 'Super Admin Password'}
                        </label>
                        <div className="relative">
                          <Lock
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                          />
                          <input
                            id="portal-super-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={superConfigured === false ? 6 : 1}
                            value={superPassword}
                            onChange={(e) => {
                              setSuperPassword(e.target.value);
                              setAdminError(null);
                            }}
                            placeholder={
                              superConfigured === false
                                ? 'Minimum 6 characters'
                                : 'Enter Super Admin password'
                            }
                            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-10 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#0F294A] cursor-pointer"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      {adminError && (
                        <p role="alert" className="text-xs font-bold text-rose-600">
                          {adminError}
                        </p>
                      )}
                    </form>
                  </>
                )}
              </div>

              <div className="mt-6 space-y-2.5">
                <button
                  type="submit"
                  form="admin-login-form"
                  disabled={isLoggingIn}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  {isLoggingIn
                    ? 'Authenticating...'
                    : adminMode === 'super'
                    ? superConfigured === false
                      ? 'Initialize & Enter Super Admin'
                      : 'Sign In as Super Admin'
                    : 'Sign In as Department Admin'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <p className="text-[11px] leading-snug text-slate-500">
                  All timetables, departments, and administrator accounts are stored locally in your browser. Use Super Admin Backup JSON to export or transfer schedules between devices.
                </p>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
};
