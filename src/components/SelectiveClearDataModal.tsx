import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react';
import type { AppState, SelectiveDeleteOptions } from '../types/timetable';

interface SelectiveClearDataModalProps {
  isOpen: boolean;
  state: AppState;
  examCount?: number;
  onClose: () => void;
  onDeleteSelected: (
    selection: SelectiveDeleteOptions
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
}

const DEFAULT_SELECTION: SelectiveDeleteOptions = {
  teachers: false, // Unchecked by default so teachers & preferences are never deleted accidentally
  students: false,
  departmentsAndSections: false,
  subjectsAndLabs: false,
  timetable: false,
  exams: false,
};

export const SelectiveClearDataModal: React.FC<SelectiveClearDataModalProps> = ({
  isOpen,
  state,
  examCount = 0,
  onClose,
  onDeleteSelected,
}) => {
  const [selection, setSelection] = useState<SelectiveDeleteOptions>({ ...DEFAULT_SELECTION });
  const [isDeleting, setIsDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const items = useMemo(
    () => [
      {
        key: 'teachers' as const,
        label: 'Teachers & Their Preferences',
        description: 'Faculty records, saved subject choices, and time preferences (unchecked by default for safety).',
        count: `${state.teachers.length} teacher(s)`,
        highlightSafety: true,
      },
      {
        key: 'students' as const,
        label: 'Students',
        description: 'Student accounts, fee ledger records, attendance, and course registrations.',
        count: `${state.students?.length ?? 0} student(s)`,
        highlightSafety: false,
      },
      {
        key: 'departmentsAndSections' as const,
        label: 'Departments & Sections',
        description: 'Departments, classes, sections, and department admin accounts.',
        count: `${state.departments.length} dept(s) · ${state.sections?.length ?? 0} section(s)`,
        highlightSafety: false,
      },
      {
        key: 'subjectsAndLabs' as const,
        label: 'Subjects & Labs',
        description: 'Course subjects and lab rooms (regular lecture halls stay intact).',
        count: `${state.subjects.length} subject(s) · ${state.rooms.filter((r) => r.type !== 'Lecture Hall').length} lab(s)`,
        highlightSafety: false,
      },
      {
        key: 'timetable' as const,
        label: 'Weekly Timetable',
        description: 'Scheduled class slots, substitute records, and uploaded timetable media.',
        count: `${state.timetable.length} slot(s)`,
        highlightSafety: false,
      },
      {
        key: 'exams' as const,
        label: 'Exam Schedule',
        description: 'Published Midterm/Final exam datesheets, seating plans, and exam PDFs/images.',
        count: `${examCount} exam(s)`,
        highlightSafety: false,
      },
    ],
    [state, examCount]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelection({ ...DEFAULT_SELECTION });
        setFeedback(null);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedCount = Object.values(selection).filter(Boolean).length;
  const allSelected = selectedCount === items.length;

  const toggleAll = () => {
    const nextVal = !allSelected;
    setSelection({
      teachers: nextVal,
      students: nextVal,
      departmentsAndSections: nextVal,
      subjectsAndLabs: nextVal,
      timetable: nextVal,
      exams: nextVal,
    });
    setFeedback(null);
  };

  const toggleOne = (key: keyof SelectiveDeleteOptions) => {
    setSelection((prev) => ({ ...prev, [key]: !prev[key] }));
    setFeedback(null);
  };

  const handleClose = () => {
    setSelection({ ...DEFAULT_SELECTION });
    setFeedback(null);
    onClose();
  };

  const handleConfirmDelete = async () => {
    if (selectedCount === 0 || isDeleting) return;
    setIsDeleting(true);
    setFeedback(null);
    const res = await onDeleteSelected(selection);
    setIsDeleting(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Could not delete selected data.' });
      return;
    }
    setSelection({ ...DEFAULT_SELECTION });
    setFeedback({
      type: 'ok',
      text:
        res.summary ||
        'Selected items deleted cleanly. All unchecked data stayed completely intact (a safety snapshot was saved in Backup & Recovery).',
    });
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Clear or Delete Data"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-2xl shadow-slate-900/25 my-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold text-rose-700">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Selective Data Management</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-extrabold text-[#0F294A]">
              Clear / Delete Data
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Check only the categories you want to delete. Unchecked items remain completely safe, and an automatic backup snapshot is saved before deleting.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close delete modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-600">
            {selectedCount} of {items.length} category(s) selected
          </span>
          <button
            type="button"
            onClick={toggleAll}
            className="rounded-lg border border-slate-300 bg-[#F8FAFC] px-3 py-1.5 text-xs font-extrabold text-[#0F294A] hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
          >
            {allSelected ? 'Deselect All' : 'Select All'}
          </button>
        </div>

        <div className="mt-3 space-y-2.5 max-h-[55vh] overflow-y-auto pr-0.5">
          {items.map((item) => {
            const checked = selection[item.key];
            return (
              <label
                key={item.key}
                className={`flex items-start gap-3 rounded-xl border p-3.5 transition-colors cursor-pointer ${
                  checked
                    ? 'border-rose-300 bg-rose-50/70'
                    : item.highlightSafety
                    ? 'border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleOne(item.key)}
                  className="mt-0.5 h-4 w-4 accent-rose-600 cursor-pointer shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-[#0F294A]">
                      {item.label}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                      {item.count}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    {item.description}
                  </p>
                </div>
              </label>
            );
          })}
        </div>

        {feedback && (
          <div
            role={feedback.type === 'err' ? 'alert' : 'status'}
            className={`mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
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

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedCount === 0 || isDeleting}
            onClick={handleConfirmDelete}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {isDeleting
              ? 'Deleting Selected...'
              : `Delete Selected${selectedCount > 0 ? ` (${selectedCount})` : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
};
