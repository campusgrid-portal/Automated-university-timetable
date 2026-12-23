import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  SAMPLE_UNIVERSITY_DATASET_JSON,
  combineParsedDatasetBundles,
  normalizeDatasetInput,
  type DatasetEntityCategory,
} from '../utils/datasetImporter';

interface ImportCountsSummary {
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

interface UniversityDataImportModalProps {
  isOpen: boolean;
  isSuperAdmin: boolean;
  onClose: () => void;
  onImportDataset: (
    rawInput: unknown,
    options: {
      category: DatasetEntityCategory;
      mode: 'replace' | 'merge';
      autoGenerateTimetable: boolean;
      autoRunMerit: boolean;
    }
  ) => Promise<{ ok: boolean; counts?: ImportCountsSummary; error?: string }>;
  onClearWorkspace: () => Promise<{ ok: boolean; error?: string }>;
  onOpenSelectiveClearModal?: () => void;
}

const SAMPLE_SUBJECTS_CSV = [
  'code,name,department,semester,section,shift,enrolledStudents,lecturesPerWeek,isLab,teacherNameOrCode',
  'CS-101,Programming Fundamentals,CS,1,A,Morning,45,3,false,Dr. Ayesha Khan',
  'CS-101L,Programming Fundamentals Lab,CS,1,A,Morning,45,2,true,Engr. Bilal Tariq',
  'SE-201,Software Engineering,SE,3,A,Morning,40,3,false,Prof. Nadia Zafar',
].join('\n');

const CATEGORY_OPTIONS: Array<{ value: DatasetEntityCategory; label: string }> = [
  { value: 'auto', label: 'Auto-Detect (JSON Bundle or CSV)' },
  { value: 'departments', label: 'CSV: Departments' },
  { value: 'classes', label: 'CSV: Classes & Sections' },
  { value: 'teachers', label: 'CSV: Teachers / Faculty' },
  { value: 'rooms', label: 'CSV: Rooms & Labs' },
  { value: 'subjects', label: 'CSV: Subjects / Courses' },
  { value: 'admissions', label: 'CSV: Admission Applications' },
  { value: 'students', label: 'CSV: Students & Fee Status' },
  { value: 'exams', label: 'CSV: Exam Notifications' },
  { value: 'notices', label: 'CSV: Notice Board Items' },
];

export const UniversityDataImportModal: React.FC<UniversityDataImportModalProps> = ({
  isOpen,
  isSuperAdmin,
  onClose,
  onImportDataset,
  onClearWorkspace,
  onOpenSelectiveClearModal,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [category, setCategory] = useState<DatasetEntityCategory>('auto');
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [autoGenerateTimetable, setAutoGenerateTimetable] = useState(true);
  const [autoRunMerit, setAutoRunMerit] = useState(true);
  const [autoSaveOnSelect, setAutoSaveOnSelect] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const preview = useMemo(() => {
    if (!rawText.trim()) return { bundle: null, detectedSummary: null, error: null };
    try {
      const { bundle, detectedSummary } = normalizeDatasetInput(
        rawText,
        category,
        fileName || undefined
      );
      return { bundle, detectedSummary, error: null };
    } catch (err) {
      return {
        bundle: null,
        detectedSummary: null,
        error: err instanceof Error ? err.message : 'Unable to parse dataset.',
      };
    }
  }, [rawText, category, fileName]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalParsedRecords = preview.bundle
    ? preview.bundle.departments.length +
      preview.bundle.classes.length +
      preview.bundle.sections.length +
      preview.bundle.teachers.length +
      preview.bundle.rooms.length +
      preview.bundle.subjects.length +
      preview.bundle.admissions.length +
      preview.bundle.students.length +
      preview.bundle.examNotifications.length +
      preview.bundle.notices.length
    : 0;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (!files.length) return;
    setFileName(files.length === 1 ? files[0].name : `${files.length} files selected`);
    setFeedback(null);

    try {
      const texts = await Promise.all(files.map((f) => f.text()));
      if (files.length === 1) {
        const content = texts[0] || '';
        setRawText(content);
        if (autoSaveOnSelect && content.trim()) {
          const { bundle } = normalizeDatasetInput(content, category, files[0].name);
          const count =
            bundle.departments.length +
            bundle.classes.length +
            bundle.sections.length +
            bundle.teachers.length +
            bundle.rooms.length +
            bundle.subjects.length +
            bundle.admissions.length +
            bundle.students.length +
            bundle.examNotifications.length +
            bundle.notices.length;
          if (count === 0) {
            setFeedback({ type: 'err', text: 'No valid records found in the selected file.' });
            return;
          }
          setIsImporting(true);
          const res = await onImportDataset(bundle, {
            category: 'auto',
            mode,
            autoGenerateTimetable,
            autoRunMerit,
          });
          setIsImporting(false);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error || 'Import failed.' });
            return;
          }
          const c = res.counts;
          setFeedback({
            type: 'ok',
            text: c
              ? `Auto-saved ${files[0].name}: ${c.departments} dept(s), ${c.teachers} teacher(s), ${c.rooms} room(s), ${c.subjects} subject(s), ${c.students} student(s), ${c.admissions} admission(s), ${c.scheduledSessions} timetable slot(s).`
              : `Auto-saved ${files[0].name}.`,
          });
        }
      } else {
        const bundles = files.map((file, idx) =>
          normalizeDatasetInput(texts[idx] || '', category, file.name).bundle
        );
        const combined = combineParsedDatasetBundles(bundles);
        setRawText(JSON.stringify(combined, null, 2));
        setCategory('auto');
        if (autoSaveOnSelect) {
          setIsImporting(true);
          const res = await onImportDataset(combined, {
            category: 'auto',
            mode,
            autoGenerateTimetable,
            autoRunMerit,
          });
          setIsImporting(false);
          if (!res.ok) {
            setFeedback({ type: 'err', text: res.error || 'Import failed.' });
            return;
          }
          const c = res.counts;
          setFeedback({
            type: 'ok',
            text: c
              ? `Auto-saved ${files.length} files: ${c.departments} dept(s), ${c.teachers} teacher(s), ${c.rooms} room(s), ${c.subjects} subject(s), ${c.students} student(s), ${c.admissions} admission(s), ${c.scheduledSessions} timetable slot(s).`
              : `Auto-saved ${files.length} files.`,
          });
        }
      }
    } catch (err) {
      setIsImporting(false);
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to read or parse selected file(s).',
      });
    }
  };

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSubmitImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim() || !preview.bundle) {
      setFeedback({
        type: 'err',
        text: preview.error || 'Upload or paste valid JSON or CSV university data first.',
      });
      return;
    }

    setIsImporting(true);
    setFeedback(null);
    const res = await onImportDataset(preview.bundle, {
      category: 'auto',
      mode,
      autoGenerateTimetable,
      autoRunMerit,
    });
    setIsImporting(false);

    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Import failed.' });
      return;
    }

    const c = res.counts;
    setFeedback({
      type: 'ok',
      text: c
        ? `Dataset imported cleanly: ${c.departments} dept(s), ${c.teachers} teacher(s), ${c.rooms} room(s), ${c.subjects} subject(s), ${c.students} student(s), ${c.scheduledSessions} conflict-free timetable slot(s).`
        : 'Dataset imported and timetable generated.',
    });
  };

  const handleConfirmClearWorkspace = async () => {
    setIsClearing(true);
    setFeedback(null);
    const res = await onClearWorkspace();
    setIsClearing(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Could not clear previous data.' });
      return;
    }
    setRawText('');
    setFileName(null);
    setFeedback({
      type: 'ok',
      text: 'All previous data deleted automatically (a safety snapshot was saved in Backup & Recovery). Now choose your CSV/JSON file and it will save automatically.',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Import University Data"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-2xl shadow-slate-900/25 my-auto max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#1D4ED8]">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Official Testing Dataset Loader (JSON / CSV)</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-extrabold text-[#0F294A]">
              Import / Upload University Data
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Load instructor-provided JSON bundles or CSV sheets (Departments, Classes, Teachers, Rooms, Subjects, Admissions, Students, Exams, Notices) with zero-clash auto-scheduling.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmitImport} className="mt-4 space-y-4">
          {/* File Drop + Template Actions */}
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.csv,.txt"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {isImporting ? 'Saving File...' : 'Choose JSON / CSV File(s)'}
                </button>
                {fileName && (
                  <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8]">
                    Loaded: {fileName}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setRawText(JSON.stringify(SAMPLE_UNIVERSITY_DATASET_JSON, null, 2));
                    setCategory('auto');
                    setFileName('sample-university-dataset.json');
                    setFeedback(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Load Sample JSON
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      JSON.stringify(SAMPLE_UNIVERSITY_DATASET_JSON, null, 2),
                      'campusgrid-sample-dataset.json',
                      'application/json;charset=utf-8;'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
                >
                  <FileJson className="h-3 w-3 text-[#1D4ED8]" aria-hidden="true" />
                  JSON Template
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      SAMPLE_SUBJECTS_CSV,
                      'campusgrid-subjects-template.csv',
                      'text/csv;charset=utf-8;'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  CSV Template
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="dataset-raw-input"
                className="block text-[11px] font-extrabold text-[#0F294A] mb-1"
              >
                Or Paste JSON / CSV Content Directly
              </label>
              <textarea
                id="dataset-raw-input"
                rows={7}
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  setFeedback(null);
                }}
                placeholder={'Paste full university JSON bundle or CSV table rows here...'}
                className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-[11px] text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            {/* Live Parsed Preview */}
            {preview.error && rawText.trim() && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-bold text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{preview.error}</span>
              </div>
            )}

            {preview.bundle && totalParsedRecords > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
                <p className="text-[11px] font-extrabold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Detected {totalParsedRecords} Record(s) Ready to Import
                </p>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-bold text-[#0F294A]">
                  {preview.bundle.departments.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Departments: {preview.bundle.departments.length}
                    </span>
                  )}
                  {preview.bundle.classes.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Classes: {preview.bundle.classes.length}
                    </span>
                  )}
                  {preview.bundle.teachers.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Teachers: {preview.bundle.teachers.length}
                    </span>
                  )}
                  {preview.bundle.rooms.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Rooms: {preview.bundle.rooms.length}
                    </span>
                  )}
                  {preview.bundle.subjects.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Subjects: {preview.bundle.subjects.length}
                    </span>
                  )}
                  {preview.bundle.admissions.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Admissions: {preview.bundle.admissions.length}
                    </span>
                  )}
                  {preview.bundle.students.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Students: {preview.bundle.students.length}
                    </span>
                  )}
                  {preview.bundle.examNotifications.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Exams: {preview.bundle.examNotifications.length}
                    </span>
                  )}
                  {preview.bundle.notices.length > 0 && (
                    <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5">
                      Notices: {preview.bundle.notices.length}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Import Options */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-[#0F294A] mb-1">
                Dataset Format / CSV Type
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DatasetEntityCategory)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F172A]"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F294A] mb-1">
                Import Mode
              </label>
              <div className="grid grid-cols-2 rounded-xl border border-slate-300 bg-[#F1F5F9] p-1">
                <button
                  type="button"
                  onClick={() => setMode('replace')}
                  className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                    mode === 'replace'
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-600 hover:text-[#0F294A]'
                  }`}
                >
                  Replace All Data
                </button>
                <button
                  type="button"
                  onClick={() => setMode('merge')}
                  className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                    mode === 'merge'
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-600 hover:text-[#0F294A]'
                  }`}
                >
                  Merge / Append
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-xs font-bold text-[#0F294A]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSaveOnSelect}
                onChange={(e) => setAutoSaveOnSelect(e.target.checked)}
                className="h-4 w-4 accent-emerald-700"
              />
              <span>Auto-save immediately when CSV/JSON file is selected</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoGenerateTimetable}
                onChange={(e) => setAutoGenerateTimetable(e.target.checked)}
                className="h-4 w-4 accent-[#0F294A]"
              />
              <span>Auto-generate conflict-free timetable on import</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRunMerit}
                onChange={(e) => setAutoRunMerit(e.target.checked)}
                className="h-4 w-4 accent-[#0F294A]"
              />
              <span>Auto-run Merit Selection on imported admissions</span>
            </label>
          </div>

          {feedback && (
            <div
              role={feedback.type === 'err' ? 'alert' : 'status'}
              className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            {/* Single Clear / Delete Data Action (opens checkbox modal) */}
            {isSuperAdmin ? (
              <button
                type="button"
                disabled={isClearing}
                onClick={() => {
                  if (onOpenSelectiveClearModal) {
                    onClose();
                    onOpenSelectiveClearModal();
                  } else {
                    void handleConfirmClearWorkspace();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-extrabold text-rose-800 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {isClearing ? 'Clearing...' : 'Clear / Delete Data'}
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={isImporting || !preview.bundle || totalParsedRecords === 0}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 rotate-180" aria-hidden="true" />
                {isImporting ? 'Importing & Scheduling...' : 'Import & Auto-Schedule'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
