import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpCircle, CheckCircle2, GraduationCap, X } from 'lucide-react';
import type { AppState } from '../types/timetable';

export interface PromoteStudentsScope {
  mode: 'all' | 'cohort';
  departmentId?: string;
  semester?: number;
  section?: string;
  autoAssignAndSchedule?: boolean;
}

interface PromoteStudentsModalProps {
  isOpen: boolean;
  state: AppState;
  allowedDepartmentIds?: string[];
  onClose: () => void;
  onPromoteStudents: (scope: PromoteStudentsScope) => Promise<{
    ok: boolean;
    promotedCount?: number;
    graduatedCount?: number;
    notifiedCount?: number;
    scheduledCount?: number;
    error?: string;
  }>;
}

export const PromoteStudentsModal: React.FC<PromoteStudentsModalProps> = ({
  isOpen,
  state,
  allowedDepartmentIds,
  onClose,
  onPromoteStudents,
}) => {
  const departments = useMemo(() => {
    if (!allowedDepartmentIds || allowedDepartmentIds.includes('*')) return state.departments;
    const set = new Set(allowedDepartmentIds);
    return state.departments.filter((d) => set.has(d.id));
  }, [state.departments, allowedDepartmentIds]);

  const [mode, setMode] = useState<'all' | 'cohort'>('all');
  const [departmentId, setDepartmentId] = useState<string>(departments[0]?.id || 'all');
  const [semester, setSemester] = useState<number>(1);
  const [section, setSection] = useState<string>('All');
  const [autoAssignAndSchedule, setAutoAssignAndSchedule] = useState<boolean>(true);
  const [isPromoting, setIsPromoting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeStudents = useMemo(
    () =>
      (state.students || []).filter((s) => {
        if (s.status === 'Graduated') return false;
        if (allowedDepartmentIds && !allowedDepartmentIds.includes('*')) {
          if (!allowedDepartmentIds.includes(s.departmentId)) return false;
        }
        return true;
      }),
    [state.students, allowedDepartmentIds]
  );

  const availableSections = useMemo(() => {
    const set = new Set<string>();
    for (const s of activeStudents) {
      if (departmentId !== 'all' && s.departmentId !== departmentId) continue;
      if (s.semester !== semester) continue;
      set.add((s.section || 'A').toUpperCase());
    }
    return Array.from(set).sort();
  }, [activeStudents, departmentId, semester]);

  const targetedStudents = useMemo(() => {
    if (mode === 'all') return activeStudents;
    return activeStudents.filter((s) => {
      if (departmentId !== 'all' && s.departmentId !== departmentId) return false;
      if (s.semester !== semester) return false;
      if (section !== 'All' && (s.section || 'A').toUpperCase() !== section.toUpperCase()) return false;
      return true;
    });
  }, [activeStudents, mode, departmentId, semester, section]);

  const willGraduateCount = targetedStudents.filter((s) => s.semester >= 8).length;
  const willPromoteCount = targetedStudents.length - willGraduateCount;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFeedback(null);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleClose = () => {
    setFeedback(null);
    onClose();
  };

  const handlePromote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetedStudents.length === 0 || isPromoting) return;
    setIsPromoting(true);
    setFeedback(null);
    const res = await onPromoteStudents({
      mode,
      departmentId: mode === 'cohort' && departmentId !== 'all' ? departmentId : undefined,
      semester: mode === 'cohort' ? semester : undefined,
      section: mode === 'cohort' && section !== 'All' ? section : undefined,
      autoAssignAndSchedule,
    });
    setIsPromoting(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Unable to promote students.' });
      return;
    }
    const parts: string[] = [];
    parts.push(`${res.promotedCount ?? 0} promoted (fee status reset to Unpaid)`);
    if ((res.graduatedCount ?? 0) > 0) {
      parts.push(`${res.graduatedCount} marked Graduated / Alumni`);
    }
    parts.push(`${res.notifiedCount ?? 0} notification(s) sent`);
    if (autoAssignAndSchedule && typeof res.scheduledCount === 'number') {
      parts.push(`${res.scheduledCount} clash-free timetable slot(s) generated`);
    }
    setFeedback({ type: 'ok', text: `Success: ${parts.join(' · ')}.` });
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Promote Students to Next Semester"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-2xl shadow-slate-900/25 my-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#1D4ED8]">
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
              <span>Semester Progression &amp; Notification Sync</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-extrabold text-[#0F294A]">
              Promote Students to Next Semester
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Moves Sem 1–7 students up one semester, marks Sem 8 students as Graduated / Alumni (never deleted), resets fee status to Unpaid, and notifies everyone automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close promote modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handlePromote} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 rounded-xl border border-slate-300 bg-[#F1F5F9] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('all');
                setFeedback(null);
              }}
              className={`rounded-lg py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                mode === 'all'
                  ? 'bg-[#0F294A] text-white'
                  : 'text-slate-600 hover:text-[#0F294A]'
              }`}
            >
              All Active Students ({activeStudents.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('cohort');
                setFeedback(null);
              }}
              className={`rounded-lg py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                mode === 'cohort'
                  ? 'bg-[#0F294A] text-white'
                  : 'text-slate-600 hover:text-[#0F294A]'
              }`}
            >
              By Class / Section
            </button>
          </div>

          {mode === 'cohort' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5">
              <div>
                <label className="block text-[11px] font-bold text-[#0F294A] mb-1">
                  Department
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => {
                    setDepartmentId(e.target.value);
                    setSection('All');
                  }}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                >
                  <option value="all">All Allowed Depts</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} · {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#0F294A] mb-1">
                  Current Semester
                </label>
                <select
                  value={semester}
                  onChange={(e) => {
                    setSemester(Number(e.target.value));
                    setSection('All');
                  }}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem} {sem === 8 ? '(→ Graduated)' : `(→ Sem ${sem + 1})`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#0F294A] mb-1">
                  Section
                </label>
                <select
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A]"
                >
                  <option value="All">All Sections</option>
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>
                      Section {sec}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs space-y-1.5 text-[#0F294A]">
            <p className="font-extrabold">Promotion Preview</p>
            <div className="flex flex-wrap gap-2 font-bold">
              <span className="rounded-lg bg-white border border-blue-200 px-2.5 py-1 text-[#1D4ED8]">
                {willPromoteCount} student(s) → Next Semester (Fee reset to Unpaid)
              </span>
              <span className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1 text-emerald-800">
                {willGraduateCount} Sem-8 student(s) → Graduated / Alumni
              </span>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-xs font-bold text-[#0F294A] cursor-pointer">
            <input
              type="checkbox"
              checked={autoAssignAndSchedule}
              onChange={(e) => setAutoAssignAndSchedule(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#0F294A] cursor-pointer"
            />
            <span>
              Auto-assign new semester subjects &amp; regenerate clash-free timetable using saved teacher subject preferences
            </span>
          </label>

          {feedback && (
            <div
              role={feedback.type === 'err' ? 'alert' : 'status'}
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={targetedStudents.length === 0 || isPromoting}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
            >
              <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
              {isPromoting
                ? 'Promoting & Notifying...'
                : `Promote Students (${targetedStudents.length})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
