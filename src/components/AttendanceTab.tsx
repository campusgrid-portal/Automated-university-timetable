import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, CheckCircle2, Users } from 'lucide-react';
import { getEffectiveTimeSlots } from '../types/timetable';
import type {
  AppState,
  AttendanceEntryItem,
  AttendanceStatus,
  AuthSession,
} from '../types/timetable';

interface AttendanceTabProps {
  state: AppState;
  session: AuthSession;
  onSaveAttendance?: (payload: {
    date: string;
    departmentId: string;
    classId: string;
    sectionId: string;
    semester: number;
    section: string;
    subjectId: string;
    teacherId: string;
    slotIndex: number;
    entries: AttendanceEntryItem[];
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const AttendanceTab: React.FC<AttendanceTabProps> = ({
  state,
  session,
  onSaveAttendance,
}) => {
  const { departments, teachers, subjects } = state;
  const classes = state.classes ?? [];
  const sections = state.sections ?? [];
  const students = state.students ?? [];
  const attendanceRecords = state.attendanceRecords ?? [];
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);

  const isStudent = session.role === 'student';
  const isTeacher = session.role === 'teacher';
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const slotMap = useMemo(() => new Map(effectiveSlots.map((s) => [s.index, s])), [effectiveSlots]);

  // Student personal attendance view
  const studentAttendance = useMemo(() => {
    if (!isStudent) return null;
    const roll = (session.rollNumber || '').toLowerCase();
    const stuId = session.studentId || '';
    const relevant: Array<{
      date: string;
      subjectCode: string;
      subjectName: string;
      status: AttendanceStatus;
      slotLabel: string;
    }> = [];
    for (const rec of attendanceRecords) {
      for (const entry of rec.entries) {
        if (
          (stuId && entry.studentId === stuId) ||
          (roll && entry.rollNumber.toLowerCase() === roll)
        ) {
          relevant.push({
            date: rec.date,
            subjectCode: rec.subjectCode || rec.subjectId,
            subjectName: rec.subjectName || 'Course Lecture',
            status: entry.status,
            slotLabel: slotMap.get(rec.slotIndex)?.label || `Slot ${rec.slotIndex + 1}`,
          });
        }
      }
    }
    const total = relevant.length;
    const presentOrLate = relevant.filter((r) => r.status === 'Present' || r.status === 'Late').length;
    const pct = total > 0 ? Math.round((presentOrLate / total) * 100) : 100;
    return { items: relevant, total, presentOrLate, pct };
  }, [isStudent, attendanceRecords, session.rollNumber, session.studentId, slotMap]);

  // Teacher / Admin Marking Controls
  const availableSubjects = useMemo(() => {
    if (isTeacher && session.teacherId) {
      const own = subjects.filter((s) => s.teacherId === session.teacherId);
      return own.length > 0 ? own : subjects;
    }
    if (session.role === 'admin' && session.departmentId && session.departmentId !== 'all') {
      return subjects.filter((s) => s.departmentId === session.departmentId);
    }
    return subjects;
  }, [subjects, isTeacher, session.teacherId, session.role, session.departmentId]);

  const [selectedSubjectId, setSelectedSubjectId] = useState(availableSubjects[0]?.id || '');
  const activeSubject = useMemo(
    () => availableSubjects.find((s) => s.id === selectedSubjectId) || availableSubjects[0],
    [availableSubjects, selectedSubjectId]
  );

  const matchingSection = useMemo(() => {
    if (!activeSubject) return undefined;
    return (
      sections.find((s) => s.id === activeSubject.sectionId) ||
      sections.find((s) => {
        const cls = classes.find((c) => c.id === s.classId);
        return (
          cls &&
          cls.departmentId === activeSubject.departmentId &&
          cls.semester === activeSubject.semester &&
          cls.shift === activeSubject.shift &&
          s.name === (activeSubject.section || 'A')
        );
      })
    );
  }, [activeSubject, sections, classes]);

  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(effectiveSlots[0]?.index ?? 0);

  const rosterStudents = useMemo(() => {
    if (!activeSubject) return [];
    const portalMatches = students.filter(
      (s) =>
        (matchingSection && s.sectionId === matchingSection.id) ||
        (s.departmentId === activeSubject.departmentId &&
          s.semester === activeSubject.semester &&
          s.section === (activeSubject.section || 'A'))
    );
    if (portalMatches.length > 0) {
      return portalMatches.map((s) => ({
        studentId: s.id,
        rollNumber: s.rollNumber,
        studentName: s.name,
      }));
    }
    if (matchingSection && Array.isArray(matchingSection.students) && matchingSection.students.length > 0) {
      return matchingSection.students.map((st) => ({
        studentId: st.id,
        rollNumber: st.rollNumber,
        studentName: st.name,
      }));
    }
    return [
      {
        studentId: `demo-${activeSubject.id}-1`,
        rollNumber: `${deptMap.get(activeSubject.departmentId)?.code || 'STD'}-01`,
        studentName: 'Class Representative',
      },
    ];
  }, [activeSubject, matchingSection, students, deptMap]);

  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    const existing = attendanceRecords.find(
      (r) =>
        r.date === selectedDate &&
        r.subjectId === (activeSubject?.id || '') &&
        r.slotIndex === selectedSlotIdx
    );
    const next: Record<string, AttendanceStatus> = {};
    for (const stu of rosterStudents) {
      const prevEntry = existing?.entries.find(
        (e) => e.studentId === stu.studentId || e.rollNumber === stu.rollNumber
      );
      next[stu.studentId] = prevEntry?.status || 'Present';
    }
    setStatusMap(next);
  }, [attendanceRecords, selectedDate, activeSubject?.id, selectedSlotIdx, rosterStudents]);

  const handleMarkAll = (st: AttendanceStatus) => {
    const next: Record<string, AttendanceStatus> = {};
    for (const stu of rosterStudents) {
      next[stu.studentId] = st;
    }
    setStatusMap(next);
  };

  const handleSave = async () => {
    if (!onSaveAttendance || !activeSubject) return;
    setSaving(true);
    setBanner(null);
    const entries: AttendanceEntryItem[] = rosterStudents.map((stu) => ({
      studentId: stu.studentId,
      rollNumber: stu.rollNumber,
      studentName: stu.studentName,
      status: statusMap[stu.studentId] || 'Present',
    }));
    const res = await onSaveAttendance({
      date: selectedDate,
      departmentId: activeSubject.departmentId,
      classId: activeSubject.classId || matchingSection?.classId || '',
      sectionId: activeSubject.sectionId || matchingSection?.id || '',
      semester: activeSubject.semester,
      section: activeSubject.section || 'A',
      subjectId: activeSubject.id,
      teacherId: activeSubject.teacherId || session.teacherId || teachers[0]?.id || '',
      slotIndex: selectedSlotIdx,
      entries,
    });
    setSaving(false);
    if (!res.ok) {
      setBanner(res.error || 'Could not save attendance.');
      return;
    }
    setBanner(
      `Saved attendance for ${activeSubject.code} (${entries.filter((e) => e.status === 'Present').length}/${entries.length} Present) on ${selectedDate}.`
    );
  };

  if (isStudent && studentAttendance) {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
                <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                <span>Verified Attendance Ledger</span>
              </div>
              <h2 className="mt-1 font-display text-2xl font-extrabold text-[#0F294A]">
                My Class Attendance ({studentAttendance.pct}%)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                {session.studentName || 'Student'} · {session.rollNumber || 'Roll #'} · Minimum 75% required for final exams.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-right">
              <p className="text-[11px] font-bold text-slate-500">Sessions Attended</p>
              <p className="font-mono text-lg font-extrabold text-[#0F294A] tabular-nums">
                {studentAttendance.presentOrLate} / {studentAttendance.total}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F1F5F9] font-extrabold text-[#0F294A]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Lecture Slot</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {studentAttendance.items.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500 font-medium">
                    No attendance sessions marked for your class yet.
                  </td>
                </tr>
              ) : (
                studentAttendance.items.map((item, idx) => (
                  <tr key={`${item.date}-${idx}`} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono font-bold text-[#0F294A] tabular-nums">
                      {item.date}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-800">
                      {item.subjectCode} · {item.subjectName}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">{item.slotLabel}</td>
                    <td className="px-4 py-3 text-right font-extrabold">
                      <span
                        className={
                          item.status === 'Present'
                            ? 'text-emerald-700'
                            : item.status === 'Late'
                            ? 'text-[#D97706]'
                            : 'text-rose-700'
                        }
                      >
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              <span>Faculty &amp; Registrar Attendance Register</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-[#0F294A]">
              Mark Class Attendance
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleMarkAll('Present')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Mark All Present
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !activeSubject}
              className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save Attendance Register'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-bold text-[#0F294A] mb-1">Course / Section</label>
            <select
              value={activeSubject?.id || ''}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F172A]"
            >
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name} (Sem {s.semester} Sec {s.section || 'A'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0F294A] mb-1">Lecture Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0F294A] mb-1">Lecture Slot</label>
            <select
              value={selectedSlotIdx}
              onChange={(e) => setSelectedSlotIdx(Number(e.target.value))}
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold tabular-nums"
            >
              {effectiveSlots.map((sl) => (
                <option key={sl.index} value={sl.index}>
                  {sl.shift} · {sl.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {banner && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{banner}</span>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 bg-[#F8FAFC] px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F294A]">
            <Users className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <span>Section Student Roster ({rosterStudents.length})</span>
          </div>
        </div>
        <div className="divide-y divide-slate-200">
          {rosterStudents.map((stu) => {
            const st = statusMap[stu.studentId] || 'Present';
            return (
              <div
                key={stu.studentId}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-[#F8FAFC]"
              >
                <div>
                  <p className="text-xs font-extrabold text-[#0F294A]">{stu.studentName}</p>
                  <p className="font-mono text-[11px] text-slate-500">{stu.rollNumber}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['Present', 'Absent', 'Late'] as AttendanceStatus[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        setStatusMap((prev) => ({ ...prev, [stu.studentId]: opt }))
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                        st === opt
                          ? opt === 'Present'
                            ? 'bg-emerald-700 text-white'
                            : opt === 'Late'
                            ? 'bg-[#D97706] text-white'
                            : 'bg-rose-600 text-white'
                          : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
