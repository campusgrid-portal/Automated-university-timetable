import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Database,
  Home,
  KeyRound,
  LayoutGrid,
  LogOut,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type { ActiveTab, AppState, AuthSession, ShiftType } from '../types/timetable';
import { getBrandTheme, getHeaderGradientStyle } from '../utils/branding';
import { PWAInstallButton } from './PWAInstallButton';
import { UniversityBrandMark } from './UniversityBrandMark';

interface NavbarProps {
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
}

export const Navbar: React.FC<NavbarProps> = ({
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
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const navItems = useMemo(() => {
    if (session.role === 'admin') {
      return [
        { id: 'dashboard' as ActiveTab, label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutGrid },
        { id: 'timetable' as ActiveTab, label: 'View Timetable', shortLabel: 'Timetable', icon: CalendarDays },
        { id: 'manage' as ActiveTab, label: 'Manage Data', shortLabel: 'Manage', icon: Database },
        { id: 'substitute' as ActiveTab, label: 'Substitute Finder', shortLabel: 'Substitutes', icon: UserCheck },
      ];
    }
    if (session.role === 'student') {
      return [
        { id: 'dashboard' as ActiveTab, label: 'Overview', shortLabel: 'Overview', icon: LayoutGrid },
        { id: 'timetable' as ActiveTab, label: 'Full Timetable', shortLabel: 'Timetable', icon: CalendarDays },
      ];
    }
    return [
      { id: 'timetable' as ActiveTab, label: 'My Timetable', shortLabel: 'My Schedule', icon: CalendarDays },
    ];
  }, [session.role]);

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

    const teachers =
      session.role === 'admin'
        ? state.teachers
            .filter(
              (t) =>
                t.name.toLowerCase().includes(q) ||
                t.employeeCode.toLowerCase().includes(q) ||
                t.shift.toLowerCase().includes(q)
            )
            .slice(0, 4)
        : [];

    const subjects = state.subjects
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          s.shift.toLowerCase().includes(q)
      )
      .slice(0, 5);

    const rooms =
      session.role === 'admin'
        ? state.rooms
            .filter(
              (r) =>
                r.name.toLowerCase().includes(q) ||
                r.code.toLowerCase().includes(q) ||
                r.type.toLowerCase().includes(q)
            )
            .slice(0, 3)
        : [];

    return { teachers, subjects, rooms };
  }, [searchQuery, session.role, state.teachers, state.subjects, state.rooms]);

  const hasResults =
    searchResults.teachers.length > 0 ||
    searchResults.subjects.length > 0 ||
    searchResults.rooms.length > 0;

  const brand = useMemo(() => getBrandTheme(state), [state]);
  const uniLabel = brand.name;
  const termLabel = state.academicTerm || 'Fall 2026';

  const portalSubtitle =
    session.role === 'admin'
      ? session.isRegistrar
        ? `${uniLabel} · ${termLabel} · Registrar Super-Admin (${session.userEmail || 'All Departments'})`
        : `${uniLabel} · ${termLabel} · ${session.departmentName} Admin · Live Synced`
      : session.role === 'teacher'
      ? `${uniLabel} · ${session.teacherName} (${session.departmentName}) · ${
          currentTeacher?.shift === 'Both'
            ? 'Morning & Evening Shifts'
            : `${currentTeacher?.shift ?? 'Morning'} Shift`
        }`
      : `${uniLabel} · ${termLabel} · All ${state.departments.length} Departments · ${state.semestersCount} Semesters`;

  return (
    <>
      <header className="no-print relative z-30">
        <div
          style={{
            ...getHeaderGradientStyle(brand.primaryColor),
            borderTopColor: brand.accentColor,
          }}
          className={`border-t-[3px] border-b border-white/15 pt-3 shadow-lg shadow-slate-900/15 ${
            session.role === 'teacher' ? 'pb-6' : 'pb-10 sm:pb-11'
          }`}
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            {/* Top Bar Row */}
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 sm:gap-4">
              <button
                type="button"
                onClick={() => onSelectTab(session.role === 'teacher' ? 'timetable' : 'dashboard')}
                className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
              >
                <UniversityBrandMark state={state} size="sm" />
                <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white max-w-[180px] sm:max-w-[260px] truncate">
                  {brand.name}
                </span>
              </button>

              {/* Desktop Navigation */}
              <nav className="hidden md:flex items-center gap-1.5" aria-label="Primary navigation">
                {navItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectTab(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`rounded-lg px-3.5 py-2 text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-white text-[#0F294A] font-extrabold shadow-sm'
                          : 'font-semibold text-slate-200 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenFrontPage}
                  title="View Front Landing Page"
                  className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white/10 border border-white/20 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Home className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>Front Page</span>
                </button>

                {session.role === 'admin' && (
                  <button
                    type="button"
                    onClick={onOpenChangePassword}
                    title="Change Department Admin Password"
                    aria-label="Change Department Admin Password"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white/10 border border-white/20 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span className="hidden sm:inline">Password</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onSwitchRole}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white/10 border border-white/20 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 text-slate-200" aria-hidden="true" />
                  <span className="hidden sm:inline">{session.role === 'admin' ? 'Logout' : 'Switch Role'}</span>
                  <span className="sm:hidden">{session.role === 'admin' ? 'Exit' : 'Role'}</span>
                </button>

                <PWAInstallButton />
              </div>
            </div>

            {/* Greeting / Role Identity Strip */}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-[28px]">
                  {session.role === 'admin'
                    ? session.isRegistrar
                      ? 'Chief Registrar Super-Admin Portal'
                      : `${session.departmentName} Admin Portal`
                    : session.role === 'teacher'
                    ? session.teacherName
                    : 'University Timetable Portal'}
                </h1>
                <p className="mt-0.5 text-sm font-medium text-slate-200">{portalSubtitle}</p>
              </div>

              {state.verification.isValid && (
                <div className="inline-flex items-center gap-1.5 self-start rounded-lg bg-emerald-950/60 border border-emerald-400/40 px-3.5 py-1.5 text-xs font-bold text-emerald-200 backdrop-blur-xs sm:self-auto">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>0 Teacher Clashes | Verified</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Floating Quick Search Bar (Admins & Students) */}
        {session.role !== 'teacher' && (
          <div className="mx-auto -mt-6 max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="relative">
              <div className="flex items-center rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 shadow-lg shadow-slate-900/8 focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/20">
                <Search className="h-4 w-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setIsSearchFocused(true)}
                  onBlur={() => window.setTimeout(() => setIsSearchFocused(false), 180)}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    session.role === 'admin'
                      ? 'Search teachers, subjects, shifts, or rooms...'
                      : 'Search subjects, course codes, or labs...'
                  }
                  aria-label="Search timetable"
                  className="ml-3 w-full bg-transparent text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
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
                          <div>
                            <span className="font-bold text-[#0F294A]">{t.name}</span>
                            <span className="ml-2 text-xs text-slate-500">
                              {deptMap.get(t.departmentId)?.name} · {t.shift === 'Both' ? 'Morning & Evening' : `${t.shift} Shift`} · {t.employeeCode}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-[#1D4ED8]">Teacher Schedule</span>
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
                          <div>
                            <span className="font-mono text-xs font-bold text-[#1D4ED8] mr-2">
                              {s.code}
                            </span>
                            <span className="font-bold text-[#0F294A]">{s.name}</span>
                            <span className="ml-2 text-xs text-slate-500">
                              {deptMap.get(s.departmentId)?.code} · Sem {s.semester} · {s.shift}
                              {s.isLab ? ' · Lab' : ''}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-[#1D4ED8]">Class Grid</span>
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
                          <div>
                            <span className="font-mono text-xs font-bold text-[#1D4ED8] mr-2">
                              {r.code}
                            </span>
                            <span className="font-bold text-[#0F294A]">{r.name}</span>
                            <span className="ml-2 text-xs text-slate-500">{r.type}</span>
                          </div>
                          <span className="text-xs font-bold text-[#1D4ED8]">Manage Rooms</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Mobile Fixed Bottom Navigation Bar (Android-safe solid surface & safe-area padding) */}
      {navItems.length > 1 && (
        <nav
          className="no-print fixed inset-x-0 bottom-0 z-40 flex md:hidden border-t border-[#CBD5E1] bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(15,41,74,0.08)]"
          aria-label="Mobile bottom navigation"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] transition-colors cursor-pointer ${
                  isActive ? 'text-white font-bold bg-[#0F294A]' : 'font-semibold text-slate-600'
                }`}
              >
                <Icon className={`h-5 w-5 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                <span className="whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}
    </>
  );
};
