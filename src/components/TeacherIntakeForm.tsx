import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  GraduationCap,
  Send,
  Share2,
  Users,
} from 'lucide-react';
import { DAYS, getEffectiveTimeSlots, getShiftTimeWindowLabel } from '../types/timetable';
import type { AppState, DayOfWeek, Teacher, TeacherShift } from '../types/timetable';
import { getBrandTheme, getHeaderGradientStyle } from '../utils/branding';
import { submitPublicTeacherIntakeApi } from '../utils/api';
import { UniversityBrandMark } from './UniversityBrandMark';

interface TeacherIntakeFormProps {
  state: AppState;
  presetDepartmentId?: string;
  onSubmitted: (updatedState: AppState, createdTeacher: Teacher) => void;
  onExitForm: () => void;
}

const QUALIFICATION_PRESETS = [
  'PhD',
  'MPhil',
  'MS / MSc',
  'BS (Hons) / MA',
  'Post-Doc',
];

export const TeacherIntakeForm: React.FC<TeacherIntakeFormProps> = ({
  state,
  presetDepartmentId,
  onSubmitted,
  onExitForm,
}) => {
  const { departments, teachers } = state;
  const effectiveSlots = getEffectiveTimeSlots(state);

  const initialDeptId =
    departments.find((d) => d.id === presetDepartmentId)?.id ||
    departments[0]?.id ||
    'dept-cs';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [degreeLevel, setDegreeLevel] = useState('PhD');
  const [qualification, setQualification] = useState('');
  const [departmentId, setDepartmentId] = useState(initialDeptId);
  const [shift, setShift] = useState<TeacherShift>('Morning');
  const [unavailableDays, setUnavailableDays] = useState<DayOfWeek[]>([]);
  const [preferredDays, setPreferredDays] = useState<DayOfWeek[]>([]);
  const [preferredSlots, setPreferredSlots] = useState<number[]>([]);
  const [preferredSubjects, setPreferredSubjects] = useState<string[]>([]);
  const [choice1, setChoice1] = useState('');
  const [choice2, setChoice2] = useState('');
  const [choice3, setChoice3] = useState('');
  const [customSubjectInput, setCustomSubjectInput] = useState('');
  const [showAllDeptSubjects, setShowAllDeptSubjects] = useState(false);
  const [preferenceNotes, setPreferenceNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedTeacher, setSubmittedTeacher] = useState<Teacher | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const catalogSubjects = React.useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ name: string; code: string; departmentId: string }> = [];
    for (const s of state.subjects || []) {
      if (!showAllDeptSubjects && s.departmentId !== departmentId && s.parentDepartmentId !== departmentId) {
        continue;
      }
      const cleanName = s.name.trim();
      const key = cleanName.toLowerCase();
      if (!cleanName || seen.has(key)) continue;
      seen.add(key);
      list.push({ name: cleanName, code: s.code, departmentId: s.departmentId });
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [state.subjects, departmentId, showAllDeptSubjects]);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?teacher-form=${encodeURIComponent(departmentId || 'all')}`
      : '?teacher-form=all';
  const savedGoogleFormUrl = (() => {
    if (typeof window === 'undefined') return '';
    try {
      return (
        localStorage.getItem(`campusgrid_google_form_url_${departmentId}`) ||
        localStorage.getItem('campusgrid_google_form_url_all') ||
        ''
      );
    } catch {
      return '';
    }
  })();

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShareForm = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${getBrandTheme(state).name} — Teacher Registration Form`,
          text: 'Please fill out your faculty profile & teaching shift:',
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await handleCopyShareLink();
  };

  const deptMap = new Map(departments.map((d) => [d.id, d]));

  const toggleDay = (day: DayOfWeek) => {
    setUnavailableDays((prev) => {
      const next = prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day];
      if (next.includes(day)) {
        setPreferredDays((p) => p.filter((d) => d !== day));
      }
      return next;
    });
  };

  const togglePreferredDay = (day: DayOfWeek) => {
    setPreferredDays((prev) => {
      const next = prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day];
      if (next.includes(day)) {
        setUnavailableDays((u) => u.filter((d) => d !== day));
      }
      return next;
    });
  };

  const togglePreferredSlot = (slotIdx: number) => {
    setPreferredSlots((prev) =>
      prev.includes(slotIdx)
        ? prev.filter((s) => s !== slotIdx)
        : [...prev, slotIdx].sort((a, b) => a - b)
    );
  };

  const togglePreferredSubject = (subjectName: string) => {
    const clean = subjectName.trim();
    if (!clean) return;
    setPreferredSubjects((prev) =>
      prev.some((s) => s.toLowerCase() === clean.toLowerCase())
        ? prev.filter((s) => s.toLowerCase() !== clean.toLowerCase())
        : [...prev, clean]
    );
  };

  const handleAddCustomSubject = () => {
    const clean = customSubjectInput.trim();
    if (!clean) return;
    setPreferredSubjects((prev) =>
      prev.some((s) => s.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    setCustomSubjectInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedName = name.trim();
    const finalQual = qualification.trim() || degreeLevel;

    if (!trimmedName) {
      setErrorMsg('Please enter your full name.');
      return;
    }

    setIsSubmitting(true);
    try {
      const validSlots = effectiveSlots.filter(
        (slot) => shift === 'Both' || slot.shift === shift
      ).map((slot) => slot.index);
      const filteredPreferredSlots = preferredSlots.filter((idx) => validSlots.includes(idx));
      const orderedChoices = Array.from(
        new Set([choice1.trim(), choice2.trim(), choice3.trim()].filter(Boolean))
      );
      const pendingCustom = customSubjectInput.trim();
      const finalPreferredSubjects = Array.from(
        new Set([
          ...orderedChoices,
          ...preferredSubjects,
          ...(pendingCustom ? [pendingCustom] : []),
        ])
      );

      const res = await submitPublicTeacherIntakeApi({
        name: trimmedName,
        email: email.trim() || undefined,
        qualification: finalQual,
        departmentId,
        shift,
        unavailableDays,
        preferredDays,
        preferredSlots: filteredPreferredSlots,
        preferenceNotes: preferenceNotes.trim() || undefined,
        preferredSubjects: finalPreferredSubjects,
        preferredSubjectChoices: orderedChoices,
      });
      setSubmittedTeacher(res.teacher);
      onSubmitted(res.state, res.teacher);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForNext = () => {
    setName('');
    setEmail('');
    setQualification('');
    setUnavailableDays([]);
    setPreferredDays([]);
    setPreferredSlots([]);
    setPreferredSubjects([]);
    setChoice1('');
    setChoice2('');
    setChoice3('');
    setCustomSubjectInput('');
    setPreferenceNotes('');
    setSubmittedTeacher(null);
    setErrorMsg(null);
  };

  return (
    <div className="min-h-[100dvh] oceanic-page-bg text-[#0F172A] flex flex-col">
      {/* University Header */}
      <header
        style={{
          ...getHeaderGradientStyle(getBrandTheme(state).primaryColor),
          borderTopColor: getBrandTheme(state).accentColor,
        }}
        className="border-t-[4px] border-b border-white/15 py-5 shadow-md shadow-slate-900/15"
      >
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <UniversityBrandMark state={state} size="md" />
            <div>
              <span className="font-display text-lg font-extrabold tracking-tight text-white">
                {getBrandTheme(state).name}
              </span>
              <p className="text-xs font-medium text-slate-200">
                Faculty Registration Form · Auto-Syncs to Teachers Directory
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitForm}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            Open Portal
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6">
        {/* Form Title Card (Official University Google-Form style top rule) */}
        <div className="overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5">
          <div className="h-2.5 w-full bg-gradient-to-r from-[#0F294A] via-[#1D4ED8] to-[#D97706]" />
          <div className="p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="font-display text-2xl font-extrabold text-[#0F294A]">
                Teacher Onboarding &amp; Qualification Form
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-bold text-[#1D4ED8] tabular-nums">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {teachers.length} Active (100+ Capacity)
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Submit your full name, academic qualification, department, and teaching shift. Your profile is automatically added to the university Teachers Directory in real time.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-rose-600">* Required fields</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0F294A] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      Link Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy Form Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleShareForm}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#1E40AF] cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Share
                </button>
                {savedGoogleFormUrl && (
                  <a
                    href={savedGoogleFormUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-[#4338CA] transition-colors hover:bg-indigo-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Google Form
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {submittedTeacher ? (
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-white p-6 shadow-md shadow-slate-900/5 sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-xl font-extrabold text-[#0F294A]">
                  Registration Saved to CampusGrid Teachers!
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Your profile has been automatically added to the Teachers section and synced live with the Department Admin dashboard.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Assigned Faculty ID
                </p>
                <p className="mt-0.5 font-mono font-extrabold text-[#1D4ED8]">
                  {submittedTeacher.employeeCode}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Teacher Name
                </p>
                <p className="mt-0.5 font-bold text-[#0F294A]">{submittedTeacher.name}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Qualification
                </p>
                <p className="mt-0.5 font-bold text-[#0F294A]">
                  {submittedTeacher.qualification}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Department &amp; Shift
                </p>
                <p className="mt-0.5 font-bold text-[#0F294A]">
                  {deptMap.get(submittedTeacher.departmentId)?.name} · {submittedTeacher.shift}
                </p>
              </div>
              {submittedTeacher.preferredSubjects && submittedTeacher.preferredSubjects.length > 0 && (
                <div className="sm:col-span-2 border-t border-slate-200 pt-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Preferred Subjects to Teach
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-[#0F294A]">
                    {submittedTeacher.preferredSubjects.join(', ')}
                  </p>
                </div>
              )}
              {((submittedTeacher.preferredDays && submittedTeacher.preferredDays.length > 0) ||
                (submittedTeacher.preferredSlots && submittedTeacher.preferredSlots.length > 0) ||
                submittedTeacher.preferenceNotes) && (
                <div className="sm:col-span-2 border-t border-slate-200 pt-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Saved Teaching Preferences
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[#1D4ED8]">
                    {submittedTeacher.preferredDays && submittedTeacher.preferredDays.length > 0
                      ? `Days: ${submittedTeacher.preferredDays.join(', ')}`
                      : ''}
                    {submittedTeacher.preferredDays &&
                    submittedTeacher.preferredDays.length > 0 &&
                    submittedTeacher.preferredSlots &&
                    submittedTeacher.preferredSlots.length > 0
                      ? ' · '
                      : ''}
                    {submittedTeacher.preferredSlots && submittedTeacher.preferredSlots.length > 0
                      ? `Slots: ${submittedTeacher.preferredSlots
                          .map((idx) => effectiveSlots.find((s) => s.index === idx)?.label || idx)
                          .join(', ')}`
                      : ''}
                  </p>
                  {submittedTeacher.preferenceNotes && (
                    <p className="mt-1 text-xs font-medium text-slate-700">
                      Note: {submittedTeacher.preferenceNotes}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleResetForNext}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
              >
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                Submit Another Teacher
              </button>
              <button
                type="button"
                onClick={onExitForm}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-[#0F294A] transition-colors hover:bg-slate-50 cursor-pointer"
              >
                Go to Timetable Portal
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Q1: Teacher Full Name */}
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm">
              <label
                htmlFor="intake-name"
                className="block text-sm font-extrabold text-[#0F294A]"
              >
                1. Teacher Full Name <span className="text-rose-600">*</span>
              </label>
              <p className="mt-0.5 text-xs text-slate-500">
                Include title if applicable (e.g. Dr. Ayesha Khan, Prof. Bilal Ahmed)
              </p>
              <input
                id="intake-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter full name"
                className="mt-3 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
              />
              <label
                htmlFor="intake-email"
                className="mt-4 block text-xs font-extrabold text-[#0F294A]"
              >
                University / Contact Email (Optional — for schedule &amp; substitute alerts)
              </label>
              <input
                id="intake-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. ayesha.khan@campusgrid.edu"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
              />
            </div>

            {/* Q2: Qualification */}
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm">
              <label
                htmlFor="intake-qual"
                className="block text-sm font-extrabold text-[#0F294A]"
              >
                2. Highest Qualification &amp; Specialization <span className="text-rose-600">*</span>
              </label>
              <p className="mt-0.5 text-xs text-slate-500">
                Select degree level or write full qualification (e.g. PhD Computer Science, MPhil Physics)
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {QUALIFICATION_PRESETS.map((preset) => {
                  const active = degreeLevel === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setDegreeLevel(preset);
                        if (!qualification.trim() || QUALIFICATION_PRESETS.includes(qualification.trim())) {
                          setQualification(preset);
                        }
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0F294A] text-white'
                          : 'border border-slate-300 bg-slate-50 text-slate-700 hover:border-[#1D4ED8]'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              <input
                id="intake-qual"
                type="text"
                required
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                placeholder="e.g. PhD Computer Science / MS Data Science"
                className="mt-3 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
              />
            </div>

            {/* Q3 & Q4: Department (Home Department) & Teaching Shift */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm">
                <label
                  htmlFor="intake-dept"
                  className="block text-sm font-extrabold text-[#0F294A]"
                >
                  3. Department (Home Department) <span className="text-rose-600">*</span>
                </label>
                <p className="mt-0.5 text-xs text-slate-500">
                  Select your parent department first for university records.
                </p>
                <select
                  id="intake-dept"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="mt-3 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm">
                <label
                  htmlFor="intake-shift"
                  className="block text-sm font-extrabold text-[#0F294A]"
                >
                  4. Teaching Shift <span className="text-rose-600">*</span>
                </label>
                <select
                  id="intake-shift"
                  value={shift}
                  onChange={(e) => setShift(e.target.value as TeacherShift)}
                  className="mt-3 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                >
                  <option value="Morning">
                    Morning ({getShiftTimeWindowLabel('Morning', getEffectiveTimeSlots(state), state.shiftConfig)})
                  </option>
                  <option value="Evening">
                    Evening ({getShiftTimeWindowLabel('Evening', getEffectiveTimeSlots(state), state.shiftConfig)})
                  </option>
                  <option value="Both">Both Shifts (Morning &amp; Evening)</option>
                </select>
              </div>
            </div>

            {/* Q5: Subject Preferences (1st, 2nd, 3rd Choice — Reused Across Semesters) */}
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-[#0F294A]">
                    5. Which Subjects Do You Want to Teach?
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Choose your 1st, 2nd, and 3rd preferred subjects (no need to pick specific classes or sections). These stay saved permanently across future semesters.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllDeptSubjects((prev) => !prev)}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-[#0F294A] hover:border-[#1D4ED8] cursor-pointer"
                >
                  {showAllDeptSubjects ? 'Selected Dept Only' : 'Show All Departments'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  { label: '1st Choice Subject', value: choice1, setter: setChoice1 },
                  { label: '2nd Choice Subject', value: choice2, setter: setChoice2 },
                  { label: '3rd Choice Subject', value: choice3, setter: setChoice3 },
                ].map((slot, idx) => (
                  <div key={slot.label}>
                    <label
                      htmlFor={`intake-choice-${idx + 1}`}
                      className="block text-[11px] font-extrabold text-[#0F294A] mb-1"
                    >
                      {slot.label}
                    </label>
                    <select
                      id={`intake-choice-${idx + 1}`}
                      value={slot.value}
                      onChange={(e) => slot.setter(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    >
                      <option value="">-- Select Subject --</option>
                      {catalogSubjects.map((subj) => (
                        <option key={`${idx}-${subj.code}-${subj.name}`} value={subj.name}>
                          {subj.name} ({subj.code})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <p className="text-[11px] font-bold text-slate-600">
                  Optional: Add another subject name if not listed above
                </p>
                <div className="flex gap-2">
                  <input
                    id="intake-custom-subject"
                    type="text"
                    value={customSubjectInput}
                    onChange={(e) => setCustomSubjectInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomSubject();
                      }
                    }}
                    placeholder="Type subject name (e.g. Machine Learning, Calculus)..."
                    className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSubject}
                    className="rounded-xl bg-[#0F294A] px-4 py-1.5 text-xs font-extrabold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                  >
                    + Add
                  </button>
                </div>

                {preferredSubjects.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-bold text-slate-600 mr-1">Additional:</span>
                    {preferredSubjects.map((subj) => (
                      <span
                        key={subj}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#1D4ED8]"
                      >
                        {subj}
                        <button
                          type="button"
                          onClick={() => togglePreferredSubject(subj)}
                          aria-label={`Remove ${subj}`}
                          className="ml-0.5 rounded px-1 text-[#1D4ED8] hover:bg-blue-200/60 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Q6: Teacher Preferences */}
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm space-y-4">
              <div>
                <p className="text-sm font-extrabold text-[#0F294A]">
                  6. Day &amp; Time Preferences (Optional)
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Select your preferred teaching days, preferred time slots, or add custom scheduling preferences
                </p>
              </div>

              <div>
                <p className="text-xs font-bold text-slate-700 mb-2">Preferred Teaching Days</p>
                <div className="flex flex-wrap gap-2">
                  {DAYS.map((day) => {
                    const preferred = preferredDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => togglePreferredDay(day)}
                        className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                          preferred
                            ? 'bg-[#1D4ED8] text-white'
                            : 'border border-slate-300 bg-slate-50 text-slate-700 hover:border-[#1D4ED8]'
                        }`}
                      >
                        {day} {preferred ? '(Preferred)' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-bold text-slate-700 mb-2">
                  Preferred Time Slots ({shift} Shift)
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {effectiveSlots.filter((slot) => shift === 'Both' || slot.shift === shift).map(
                    (slot) => {
                      const preferred = preferredSlots.includes(slot.index);
                      return (
                        <button
                          key={slot.index}
                          type="button"
                          onClick={() => togglePreferredSlot(slot.index)}
                          className={`rounded-xl px-2.5 py-2 font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                            preferred
                              ? 'bg-[#1D4ED8] text-white'
                              : 'border border-slate-300 bg-slate-50 text-slate-700 hover:border-[#1D4ED8]'
                          }`}
                        >
                          {slot.label}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="intake-pref-notes"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Additional Scheduling Preference Notes
                </label>
                <textarea
                  id="intake-pref-notes"
                  rows={2}
                  value={preferenceNotes}
                  onChange={(e) => setPreferenceNotes(e.target.value)}
                  placeholder="e.g. Prefer consecutive lectures, early morning labs, or specific classroom floor..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                />
              </div>
            </div>

            {/* Q7: Unavailable Days */}
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm">
              <p className="text-sm font-extrabold text-[#0F294A]">
                7. Unavailable Days (Optional)
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Tap any weekday if you are unavailable for classes on that day
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {DAYS.map((day) => {
                  const blocked = unavailableDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                        blocked
                          ? 'bg-rose-600 text-white'
                          : 'border border-slate-300 bg-slate-50 text-slate-700 hover:border-[#1D4ED8]'
                      }`}
                    >
                      {day} {blocked ? '(Off)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700"
              >
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <p className="text-xs font-semibold text-slate-600">
                Instant auto-sync to CampusGrid Teachers ({teachers.length}+ capacity)
              </p>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-6 py-2.5 text-sm font-bold text-white shadow-md transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {isSubmitting ? 'Submitting...' : 'Submit Registration'}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
};
