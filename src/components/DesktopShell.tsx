import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Database,
  HardDrive,
  Home,
  KeyRound,
  LayoutGrid,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  Search,
  UserCheck,
  UserCog,
  X,
} from 'lucide-react';
import type { ActiveTab, AppState, AuthSession, ShiftType } from '../types/timetable';
import { getBrandTheme } from '../utils/branding';
import { isSubjectAssignedToDepartment } from '../utils/scheduler';
import { CloudSyncLinkButton } from './CloudSyncLinkButton';
import { PWAInstallButton } from './PWAInstallButton';
import { UniversityBrandMark } from './UniversityBrandMark';

interface DesktopShellProps {
  state: AppState;
  session: AuthSession;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onSwitchRole: () => void;
  onOpenFrontPage: () => void;
  onOpenChangePassword: () => void;
  onJumpToTeacherTimetable: (teacherId: string) => void;
  onJumpToCohortTimetable: (deptId: string, semester: number, shift?: ShiftType) => void;
  onJumpToManageRooms: () => void;
  onJumpToDepartments?: () => void;
  children: React.ReactNode;
}

export const DesktopShell: React.FC<DesktopShellProps> = ({
  state,
  session,
  activeTab,
  onSelectTab,
  onSwitchRole,
  onOpenFrontPage,
  onOpenChangePassword,
  onJumpToTeacherTimetable,
  onJumpToCohortTimetable,
  onJumpToManageRooms,
  onJumpToDepartments,
  children,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState(false);

  const isSuperAdmin =
    session.role === 'admin' && (session.rbacRole === 'SUPER_ADMIN' || session.isRegistrar);
  const allowedDepts = useMemo(() => {
    if (isSuperAdmin || !session.allowedDepartmentIds?.length) {
      return session.departmentId && session.departmentId !== 'all'
        ? [session.departmentId]
        : [];
    }
    return session.allowedDepartmentIds;
  }, [isSuperAdmin, session.allowedDepartmentIds, session.departmentId]);

  const navItems = useMemo(() => {
    if (session.role === 'admin') {
      if (isSuperAdmin) {
        return [
          { id: 'dashboard' as ActiveTab, label: 'Super Dashboard', icon: LayoutGrid },
          { id: 'admissions' as ActiveTab, label: 'Admissions & Merit', icon: Award },
          { id: 'fees' as ActiveTab, label: 'Fees & Exams', icon: CreditCard },
          { id: 'attendance' as ActiveTab, label: 'Attendance', icon: ClipboardCheck },
          { id: 'notices' as ActiveTab, label: 'Notice Board', icon: Megaphone },
          { id: 'timetable' as ActiveTab, label: 'View Timetables', icon: CalendarDays },
          { id: 'manage' as ActiveTab, label: 'Classes, Sections & Data', icon: Database },
          { id: 'substitute' as ActiveTab, label: 'Substitute Finder', icon: UserCheck },
          { id: 'feedback' as ActiveTab, label: 'Student Feedback', icon: MessageSquare },
          { id: 'admins' as ActiveTab, label: 'Department Admins', icon: UserCog },
          { id: 'notifications' as ActiveTab, label: 'Email Alerts', icon: Mail },
          { id: 'backup' as ActiveTab, label: 'Backup & Recovery', icon: HardDrive },
          { id: 'audit' as ActiveTab, label: 'Audit Logs', icon: Activity },
        ];
      }

      const perms = session.permissions;
      const canManageAny =
        !perms || perms.manageTeachers || perms.manageSubjects || perms.manageRooms;
      const canManageSubs = !perms || perms.manageSubstitutes;
      const items: Array<{ id: ActiveTab; label: string; icon: typeof LayoutGrid }> = [
        { id: 'dashboard', label: 'Dept Dashboard', icon: LayoutGrid },
        { id: 'admissions', label: 'Admissions & Merit', icon: Award },
        { id: 'fees', label: 'Fees & Exams', icon: CreditCard },
        { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
        { id: 'notices', label: 'Notice Board', icon: Megaphone },
        { id: 'timetable', label: 'Dept Timetable', icon: CalendarDays },
      ];
      if (canManageAny) {
        items.push({ id: 'manage', label: 'Classes, Sections & Data', icon: Database });
      }
      if (canManageSubs) {
        items.push({ id: 'substitute', label: 'Substitute Finder', icon: UserCheck });
      }
      items.push({ id: 'notifications', label: 'Email Alerts', icon: Mail });
      items.push({ id: 'feedback', label: 'Student Feedback', icon: MessageSquare });
      return items;
    }

    if (session.role === 'student') {
      return [
        { id: 'dashboard' as ActiveTab, label: 'Student Portal', icon: LayoutGrid },
        { id: 'timetable' as ActiveTab, label: 'Class Timetable', icon: CalendarDays },
        { id: 'attendance' as ActiveTab, label: 'Attendance', icon: ClipboardCheck },
        { id: 'notices' as ActiveTab, label: 'Notice Board', icon: Megaphone },
        { id: 'feedback' as ActiveTab, label: 'Teacher Feedback', icon: MessageSquare },
      ];
    }
    return [
      { id: 'timetable' as ActiveTab, label: 'My Timetable', icon: CalendarDays },
      { id: 'attendance' as ActiveTab, label: 'Mark Attendance', icon: ClipboardCheck },
      { id: 'notices' as ActiveTab, label: 'Notice Board', icon: Megaphone },
      { id: 'feedback' as ActiveTab, label: 'My Feedback', icon: MessageSquare },
    ];
  }, [session.role, isSuperAdmin, session.permissions]);

  const activeNavLabel =
    navItems.find((item) => item.id === activeTab)?.label ||
    navItems[0]?.label ||
    'Dashboard';

  const deptMap = useMemo(
    () => new Map(state.departments.map((d) => [d.id, d])),
    [state.departments]
  );

  const currentTeacher = useMemo(
    () =>
      session.role === 'teacher' && session.teacherId
        ? state.teachers.find((t) => t.id === session.teacherId)
        : undefined,
    [session.role, session.teacherId, state.teachers]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || session.role === 'teacher') {
      return { teachers: [], subjects: [], rooms: [] };
    }

    const scopeDepts = session.role === 'admin' && !isSuperAdmin ? new Set(allowedDepts) : null;

    const teachingInScopeIds = new Set<string>();
    if (scopeDepts) {
      for (const s of state.subjects) {
        if (s.teacherId && Array.from(scopeDepts).some((dId) => isSubjectAssignedToDepartment(s, dId))) {
          teachingInScopeIds.add(s.teacherId);
        }
      }
    }

    const teachers =
      session.role === 'admin'
        ? state.teachers
            .filter((t) => {
              if (scopeDepts && !scopeDepts.has(t.departmentId) && !teachingInScopeIds.has(t.id)) {
                return false;
              }
              return (
                t.name.toLowerCase().includes(q) ||
                t.employeeCode.toLowerCase().includes(q) ||
                t.shift.toLowerCase().includes(q)
              );
            })
            .slice(0, 4)
        : [];

    const subjects = state.subjects
      .filter((s) => {
        if (
          scopeDepts &&
          !Array.from(scopeDepts).some((dId) => isSubjectAssignedToDepartment(s, dId))
        ) {
          return false;
        }
        return (
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          s.shift.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);

    const rooms =
      session.role === 'admin'
        ? state.rooms
            .filter((r) => {
              if (scopeDepts && r.departmentId && !scopeDepts.has(r.departmentId)) return false;
              return (
                r.name.toLowerCase().includes(q) ||
                r.code.toLowerCase().includes(q) ||
                r.type.toLowerCase().includes(q)
              );
            })
            .slice(0, 3)
        : [];

    return { teachers, subjects, rooms };
  }, [searchQuery, session.role, isSuperAdmin, allowedDepts, state.teachers, state.subjects, state.rooms]);

  const hasResults =
    searchResults.teachers.length > 0 ||
    searchResults.subjects.length > 0 ||
    searchResults.rooms.length > 0;

  const brand = useMemo(() => getBrandTheme(state), [state]);
  const uniLabel = brand.name;
  const termLabel = state.academicTerm || 'Fall 2026';

  const portalTitle =
    session.role === 'admin'
      ? isSuperAdmin
        ? session.fullName || 'University Super Admin'
        : session.fullName || `${session.departmentName} Admin`
      : session.role === 'teacher'
      ? session.teacherName || 'Faculty Portal'
      : session.studentName || 'Student Portal';

  const portalMeta =
    session.role === 'admin'
      ? isSuperAdmin
        ? 'Super Admin · University-Wide'
        : `Department Admin · ${allowedDepts.map((id) => deptMap.get(id)?.code || id).join(', ') || session.departmentName}`
      : session.role === 'teacher'
      ? `${session.departmentName || ''} · ${
          currentTeacher?.shift === 'Both'
            ? 'Morning & Evening'
            : `${currentTeacher?.shift ?? 'Morning'} Shift`
        }`
      : session.rollNumber
      ? `${session.rollNumber} · Sem ${session.semester ?? 1} Sec ${session.section ?? 'A'} (${session.shift ?? 'Morning'})`
      : `${state.departments.length} Departments · ${state.semestersCount} Semesters`;

  const SidebarContent = () => (
    <div
      style={{ backgroundColor: brand.primaryColor }}
      className="flex min-h-full w-full flex-col justify-between bg-[#0F294A] text-white"
    >
      <div className="space-y-4 p-3.5 sm:p-4">
        {/* Brand Block */}
        <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-3.5">
          <button
            type="button"
            onClick={() => {
              onSelectTab(session.role === 'teacher' ? 'timetable' : 'dashboard');
              setTabletDrawerOpen(false);
            }}
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <UniversityBrandMark state={state} size="md" />
            <div className="min-w-0">
              <span className="block truncate font-display text-sm font-extrabold tracking-tight text-white max-w-[155px]">
                {brand.name}
              </span>
              <span className="block truncate text-[11px] font-medium text-amber-200/90 max-w-[155px]">
                {termLabel}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTabletDrawerOpen(false)}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 lg:hidden cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Portal Identity Summary */}
        <div className="rounded-xl border border-white/20 bg-white/12 px-3.5 py-2.5">
          <p className="truncate font-display text-sm font-extrabold text-white">
            {portalTitle}
          </p>
          <p className="mt-0.5 truncate text-[11px] font-semibold text-amber-200">
            {portalMeta}
          </p>
          {session.userEmail && (
            <p className="mt-1 truncate font-mono text-[10px] text-white/80">
              {session.userEmail}
            </p>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary sidebar navigation" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <React.Fragment key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    setTabletDrawerOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full min-h-[38px] items-center gap-3 rounded-xl px-3.5 py-2 text-sm transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#0F294A] font-extrabold shadow-sm'
                      : 'font-semibold text-white/95 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#1D4ED8]' : 'text-white/85'}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
                {item.id === 'admins' && isSuperAdmin && onJumpToDepartments && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToDepartments();
                      setTabletDrawerOpen(false);
                    }}
                    className="flex w-full min-h-[38px] items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-semibold text-white/95 transition-colors hover:bg-white/15 hover:text-white whitespace-nowrap cursor-pointer"
                  >
                    <Building2 className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>Departments ({state.departments.length})</span>
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      {/* Sidebar Footer Controls */}
      <div
        style={{ backgroundColor: brand.primaryColor }}
        className="space-y-2 border-t border-white/25 bg-[#0F294A] p-3.5 sm:p-4"
      >
        <button
          type="button"
          onClick={onOpenFrontPage}
          className="flex w-full min-h-[38px] items-center gap-2.5 rounded-xl border border-white/30 bg-white/15 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-white/25 cursor-pointer"
        >
          <Home className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
          <span>Front Page</span>
        </button>

        {session.role === 'admin' && (
          <button
            type="button"
            onClick={onOpenChangePassword}
            className="flex w-full min-h-[38px] items-center gap-2.5 rounded-xl border border-white/30 bg-white/15 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-white/25 cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>Change Password</span>
          </button>
        )}

        <div className="pt-1 flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSwitchRole}
            className="flex flex-1 min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-rose-400/50 bg-rose-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-rose-700 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{session.role === 'admin' ? 'Logout' : 'Switch Role'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] oceanic-page-bg text-[#0F172A] flex">
      {/* Persistent Desktop Left Sidebar (lg and above) */}
      <aside
        style={{ backgroundColor: brand.primaryColor }}
        className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#0F294A] border-r border-[#1E3F72] shadow-lg"
      >
        <div
          style={{ backgroundColor: brand.primaryColor }}
          className="sticky top-0 h-[100dvh] w-full overflow-y-auto bg-[#0F294A]"
        >
          <SidebarContent />
        </div>
      </aside>

      {/* Tablet Slide-Over Sidebar Drawer (md only) */}
      {tabletDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0B1F3A]/55 backdrop-blur-xs"
            onClick={() => setTabletDrawerOpen(false)}
          />
          <aside
            style={{ backgroundColor: brand.primaryColor }}
            className="relative z-10 w-64 max-w-[80vw] h-full overflow-y-auto bg-[#0F294A] shadow-2xl"
          >
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Right Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        {/* Contextual Top Bar (Desktop & Mobile App) */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between gap-2.5 sm:gap-4 px-3.5 sm:px-5 lg:px-8">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setTabletDrawerOpen(true)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-[#0F294A] hover:bg-slate-50 lg:hidden cursor-pointer shrink-0"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="min-w-0">
                <p className="hidden sm:block truncate text-xs font-semibold text-slate-500">
                  {uniLabel} / <span className="text-[#1D4ED8] font-bold">{portalTitle}</span>
                </p>
                <h1 className="truncate font-display text-sm sm:text-base font-extrabold text-[#0F294A]">
                  {activeNavLabel}
                </h1>
              </div>
            </div>

            {/* Quick Global Search (Admins & Students) */}
            {session.role !== 'teacher' && (
              <div className="relative flex-1 min-w-0 max-w-xs md:max-w-sm lg:max-w-md">
                <div className="flex items-center rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2 focus-within:border-[#1D4ED8] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#1D4ED8]/15">
                  <Search className="h-4 w-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => setIsSearchFocused(true)}
                    onBlur={() => window.setTimeout(() => setIsSearchFocused(false), 180)}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      session.role === 'admin'
                        ? 'Search teachers, subjects, shifts, rooms...'
                        : 'Search subjects, course codes, or labs...'
                    }
                    aria-label="Search timetable"
                    className="ml-2.5 w-full bg-transparent text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-[#0F294A] cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {isSearchFocused && searchQuery.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-40 mt-2 rounded-xl border border-[#CBD5E1] bg-white p-2 shadow-2xl shadow-slate-900/15">
                    {!hasResults ? (
                      <p className="px-3 py-4 text-center text-xs font-medium text-slate-500">
                        No matching results found.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {searchResults.teachers.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onMouseDown={() => {
                              onJumpToTeacherTimetable(t.id);
                              setSearchQuery('');
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="min-w-0 pr-2">
                              <span className="font-bold text-[#0F294A]">{t.name}</span>
                              <span className="ml-2 text-xs text-slate-500">
                                {deptMap.get(t.departmentId)?.code} · {t.employeeCode}
                              </span>
                            </div>
                            <span className="text-xs font-bold text-[#1D4ED8] whitespace-nowrap">
                              Schedule
                            </span>
                          </button>
                        ))}

                        {searchResults.subjects.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={() => {
                              onJumpToCohortTimetable(s.departmentId, s.semester, s.shift);
                              setSearchQuery('');
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="min-w-0 pr-2">
                              <span className="font-mono text-xs font-bold text-[#1D4ED8] mr-2">
                                {s.code}
                              </span>
                              <span className="font-bold text-[#0F294A]">{s.name}</span>
                              <span className="ml-2 text-xs text-slate-500">
                                {deptMap.get(s.departmentId)?.code} · Sem {s.semester}
                              </span>
                            </div>
                            <span className="text-xs font-bold text-[#1D4ED8] whitespace-nowrap">
                              Class Grid
                            </span>
                          </button>
                        ))}

                        {searchResults.rooms.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onMouseDown={() => {
                              onJumpToManageRooms();
                              setSearchQuery('');
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="min-w-0 pr-2">
                              <span className="font-mono text-xs font-bold text-[#1D4ED8] mr-2">
                                {r.code}
                              </span>
                              <span className="font-bold text-[#0F294A]">{r.name}</span>
                            </div>
                            <span className="text-xs font-bold text-[#1D4ED8] whitespace-nowrap">
                              Rooms
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Schedule Status, Sync Link & Quick Logout */}
            <div className="flex items-center gap-2.5 shrink-0">
              {state.verification.isValid && (
                <div className="hidden xl:flex items-center gap-1.5 text-xs font-bold text-emerald-700 whitespace-nowrap">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>0 Teacher Clashes · Verified</span>
                </div>
              )}
              <CloudSyncLinkButton variant="light" />
              <button
                type="button"
                onClick={onSwitchRole}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-700 transition-colors hover:bg-rose-600 hover:text-white hover:border-rose-600 whitespace-nowrap cursor-pointer"
                title={session.role === 'admin' ? 'Logout' : 'Switch Role'}
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{session.role === 'admin' ? 'Logout' : 'Switch Role'}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <div className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-4 sm:px-5 sm:py-6 lg:px-8">
          {children}
        </div>
      </div>
    </div>
  );
};
