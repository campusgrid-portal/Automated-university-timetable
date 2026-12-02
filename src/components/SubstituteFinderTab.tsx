import React, { useMemo, useState } from 'react';
import { CalendarOff, Check, Plus, Trash2, UserCheck, X } from 'lucide-react';
import { DAYS, getEffectiveTimeSlots } from '../types/timetable';
import type {
  AppState,
  DayOfWeek,
  Teacher,
  TeacherShift,
} from '../types/timetable';

interface SubstituteFinderTabProps {
  state: AppState;
  adminDepartmentId?: string;
  allowedDepartmentIds?: string[];
  onAddTeacher: (teacher: Omit<Teacher, 'id'>) => Promise<Teacher | void> | Teacher | void;
  onMarkTeacherAbsent: (
    teacherId: string,
    date: string,
    day: DayOfWeek,
    reason: string
  ) => void;
  onRemoveAbsentRecord: (recordId: string) => void;
  onAssignSubstitute: (entryId: string, substituteTeacherId: string) => void;
}

function getLocalDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekdayFromDate(dateStr: string): DayOfWeek {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 'Monday';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const dayIdx = dt.getDay();
  if (dayIdx >= 1 && dayIdx <= 5) {
    return DAYS[dayIdx - 1];
  }
  return 'Monday';
}

function formatTeacherShiftText(shift: TeacherShift): string {
  if (shift === 'Both') return 'Morning & Evening';
  return `${shift} Shift`;
}

export const SubstituteFinderTab: React.FC<SubstituteFinderTabProps> = ({
  state,
  adminDepartmentId,
  allowedDepartmentIds,
  onAddTeacher,
  onMarkTeacherAbsent,
  onRemoveAbsentRecord,
  onAssignSubstitute,
}) => {
  const { departments, teachers, subjects, rooms, timetable, absentRecords } = state;
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);

  const scopedDeptIds = useMemo(() => {
    if (allowedDepartmentIds && allowedDepartmentIds.length > 0 && !allowedDepartmentIds.includes('*')) {
      return allowedDepartmentIds;
    }
    if (adminDepartmentId && adminDepartmentId !== 'all') {
      return [adminDepartmentId];
    }
    return null;
  }, [allowedDepartmentIds, adminDepartmentId]);

  const scopedDepartments = useMemo(
    () => (scopedDeptIds ? departments.filter((d) => scopedDeptIds.includes(d.id)) : departments),
    [departments, scopedDeptIds]
  );

  const departmentTeachers = useMemo(() => {
    if (!scopedDeptIds) return teachers;
    const teachingInScope = new Set<string>();
    for (const sub of subjects) {
      if (
        sub.teacherId &&
        (scopedDeptIds.includes(sub.departmentId) ||
          sub.assignedDepartmentIds?.some((id) => scopedDeptIds.includes(id)))
      ) {
        teachingInScope.add(sub.teacherId);
      }
    }
    for (const entry of timetable) {
      if (entry.teacherId && scopedDeptIds.includes(entry.departmentId)) {
        teachingInScope.add(entry.teacherId);
      }
    }
    return teachers.filter(
      (t) => scopedDeptIds.includes(t.departmentId) || teachingInScope.has(t.id)
    );
  }, [teachers, scopedDeptIds, subjects, timetable]);

  // Today's Absent Log controls
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateString());
  const [selectedDayForDate, setSelectedDayForDate] = useState<DayOfWeek>(() =>
    getWeekdayFromDate(getLocalDateString())
  );
  const [logTeacherId, setLogTeacherId] = useState<string>(departmentTeachers[0]?.id || '');
  const [absentReason, setAbsentReason] = useState<string>('');

  // Quick Add Teacher Modal
  const [showAddTeacher, setShowAddTeacher] = useState(false);
  const [newTCode, setNewTCode] = useState('');
  const [newTName, setNewTName] = useState('');
  const [newTEmail, setNewTEmail] = useState('');
  const [newTQualification, setNewTQualification] = useState('MS / MPhil');
  const [newTDept, setNewTDept] = useState(
    scopedDeptIds?.[0] || adminDepartmentId || departments[0]?.id || 'dept-cs'
  );
  const [newTShift, setNewTShift] = useState<TeacherShift>('Both');
  const [newTMax, setNewTMax] = useState(4);

  // Substitute Finder controls
  const [absentTeacherId, setAbsentTeacherId] = useState<string>(departmentTeachers[0]?.id || '');

  const allTimeSlots = useMemo(() => {
    const list: Array<{ key: string; day: DayOfWeek; slotIndex: number; label: string }> = [];
    for (const day of DAYS) {
      for (const slot of effectiveSlots) {
        list.push({
          key: `${day}|${slot.index}`,
          day,
          slotIndex: slot.index,
          label: `${day} · ${slot.shift} · ${slot.label}`,
        });
      }
    }
    return list;
  }, [effectiveSlots]);

  const [selectedSlotKey, setSelectedSlotKey] = useState<string>(() => {
    const firstTeacherId = teachers[0]?.id;
    const firstClass = timetable.find((e) => e.teacherId === firstTeacherId);
    return firstClass ? `${firstClass.day}|${firstClass.slotIndex}` : `${DAYS[0]}|0`;
  });

  const [assignedFeedback, setAssignedFeedback] = useState<string | null>(null);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const activeAbsentTeacher = useMemo(
    () =>
      departmentTeachers.find((t) => t.id === absentTeacherId) ??
      departmentTeachers[0] ??
      teachers[0],
    [departmentTeachers, teachers, absentTeacherId]
  );

  const activeLogTeacherId = useMemo(
    () =>
      departmentTeachers.some((t) => t.id === logTeacherId)
        ? logTeacherId
        : departmentTeachers[0]?.id || '',
    [departmentTeachers, logTeacherId]
  );

  const dateAbsentRecords = useMemo(
    () =>
      absentRecords.filter((r) => {
        if (r.date !== selectedDate) return false;
        if (!scopedDeptIds) return true;
        const deptId = teacherMap.get(r.teacherId)?.departmentId;
        return Boolean(deptId && scopedDeptIds.includes(deptId));
      }),
    [absentRecords, selectedDate, scopedDeptIds, teacherMap]
  );

  const absentTeacherIdsOnSelectedDate = useMemo(
    () => new Set(dateAbsentRecords.map((r) => r.teacherId)),
    [dateAbsentRecords]
  );

  const [selectedDay, selectedSlotIdxStr] = selectedSlotKey.split('|');
  const selectedSlotIdx = Number(selectedSlotIdxStr);
  const slotShift = effectiveSlots.find((s) => s.index === selectedSlotIdx)?.shift || 'Morning';

  const absentTeachersForFinderDay = useMemo(() => {
    const set = new Set<string>();
    for (const rec of dateAbsentRecords) {
      if (rec.day === selectedDay) {
        set.add(rec.teacherId);
      }
    }
    return set;
  }, [dateAbsentRecords, selectedDay]);

  const absentTeacherScheduleMap = useMemo(() => {
    const map = new Map<string, (typeof timetable)[number]>();
    if (!activeAbsentTeacher) return map;
    for (const entry of timetable) {
      if (entry.teacherId === activeAbsentTeacher.id) {
        map.set(`${entry.day}|${entry.slotIndex}`, entry);
      }
    }
    return map;
  }, [timetable, activeAbsentTeacher]);

  const affectedEntry = absentTeacherScheduleMap.get(selectedSlotKey);

  const availableTeachers = useMemo(() => {
    if (!activeAbsentTeacher) return [];

    const busyAtSlot = new Set<string>();
    const dailyCounts = new Map<string, number>();

    for (const entry of timetable) {
      if (entry.day === selectedDay) {
        dailyCounts.set(entry.teacherId, (dailyCounts.get(entry.teacherId) || 0) + 1);
        if (entry.slotIndex === selectedSlotIdx) {
          busyAtSlot.add(entry.teacherId);
        }
      }
    }

    return teachers
      .filter((t) => t.id !== activeAbsentTeacher.id && !busyAtSlot.has(t.id))
      .map((t) => {
        const dayLoad = dailyCounts.get(t.id) || 0;
        const weeklyLoad = timetable.filter((e) => e.teacherId === t.id).length;
        const weeklyCap = t.maxLecturesPerWeek ?? (t.shift === 'Both' ? 16 : 12);
        const isMarkedAbsent = absentTeachersForFinderDay.has(t.id);
        const isUnavailableSetting =
          (t.unavailableDays?.includes(selectedDay as DayOfWeek) ?? false) ||
          (t.unavailableSlots?.includes(selectedSlotIdx) ?? false);
        const matchesShift = t.shift === 'Both' || t.shift === slotShift;
        const sameDept = t.departmentId === activeAbsentTeacher.departmentId;
        const underDailyCap =
          dayLoad < t.maxLecturesPerDay &&
          weeklyLoad < weeklyCap &&
          !isMarkedAbsent &&
          !isUnavailableSetting;
        return {
          teacher: t,
          dayLoad,
          weeklyLoad,
          weeklyCap,
          isMarkedAbsent,
          isUnavailableSetting,
          matchesShift,
          sameDept,
          underDailyCap,
        };
      })
      .sort((a, b) => {
        const aIdeal = a.underDailyCap && a.matchesShift;
        const bIdeal = b.underDailyCap && b.matchesShift;
        if (aIdeal !== bIdeal) return aIdeal ? -1 : 1;
        if (a.sameDept !== b.sameDept) return a.sameDept ? -1 : 1;
        if (a.underDailyCap !== b.underDailyCap) return a.underDailyCap ? -1 : 1;
        if (a.isMarkedAbsent !== b.isMarkedAbsent) return a.isMarkedAbsent ? 1 : -1;
        if (a.isUnavailableSetting !== b.isUnavailableSetting) return a.isUnavailableSetting ? 1 : -1;
        if (a.dayLoad !== b.dayLoad) return a.dayLoad - b.dayLoad;
        return a.weeklyLoad - b.weeklyLoad;
      });
  }, [
    activeAbsentTeacher,
    teachers,
    timetable,
    selectedDay,
    selectedSlotIdx,
    slotShift,
    absentTeachersForFinderDay,
  ]);

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setSelectedDayForDate(getWeekdayFromDate(nextDate));
  };

  const handleMarkAbsentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLogTeacherId) return;
    onMarkTeacherAbsent(activeLogTeacherId, selectedDate, selectedDayForDate, absentReason);
    setAbsentReason('');
    setAbsentTeacherId(activeLogTeacherId);
    setAssignedFeedback(null);
    const firstClassOnDay = timetable.find(
      (entry) => entry.teacherId === activeLogTeacherId && entry.day === selectedDayForDate
    );
    if (firstClassOnDay) {
      setSelectedSlotKey(`${firstClassOnDay.day}|${firstClassOnDay.slotIndex}`);
    }
  };

  const handleOpenQuickAddTeacher = () => {
    const targetDept = scopedDeptIds?.[0] || adminDepartmentId || newTDept;
    setNewTDept(targetDept);
    const deptCode = deptMap.get(targetDept)?.code || 'FAC';
    const nextNum = String(teachers.filter((t) => t.departmentId === targetDept).length + 1).padStart(
      2,
      '0'
    );
    setNewTCode(`TCH-${deptCode}-${nextNum}`);
    setNewTName('');
    setNewTEmail('');
    setNewTQualification('MS / MPhil');
    setNewTShift('Both');
    setNewTMax(4);
    setShowAddTeacher(true);
  };

  const handleSaveQuickTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTName.trim() || !newTCode.trim()) return;
    const chosenDept =
      scopedDeptIds && !scopedDeptIds.includes(newTDept)
        ? scopedDeptIds[0]
        : newTDept;
    const created = await onAddTeacher({
      name: newTName.trim(),
      email: newTEmail.trim() || undefined,
      qualification: newTQualification.trim() || 'MS / MPhil',
      employeeCode: newTCode.trim(),
      departmentId: chosenDept,
      shift: newTShift,
      maxLecturesPerDay: Math.max(1, Math.min(8, Number(newTMax) || 3)),
    });
    if (created && typeof created === 'object' && 'id' in created) {
      setLogTeacherId(created.id);
      setAbsentTeacherId(created.id);
    }
    setShowAddTeacher(false);
  };

  const handleTeacherChange = (newTeacherId: string) => {
    setAbsentTeacherId(newTeacherId);
    setAssignedFeedback(null);
    const firstScheduled = timetable.find((e) => e.teacherId === newTeacherId);
    if (firstScheduled) {
      setSelectedSlotKey(`${firstScheduled.day}|${firstScheduled.slotIndex}`);
    }
  };

  const handleInspectAbsentRecord = (teacherId: string, day: DayOfWeek) => {
    setAbsentTeacherId(teacherId);
    setAssignedFeedback(null);
    const firstOnDay = timetable.find((e) => e.teacherId === teacherId && e.day === day);
    if (firstOnDay) {
      setSelectedSlotKey(`${firstOnDay.day}|${firstOnDay.slotIndex}`);
    } else {
      setSelectedSlotKey(`${day}|0`);
    }
  };

  const handleAssign = (subTeacherId: string, subTeacherName: string) => {
    if (!affectedEntry) return;
    onAssignSubstitute(affectedEntry.id, subTeacherId);
    setAssignedFeedback(`Assigned ${subTeacherName} as substitute for this class.`);
  };

  const absentDept = activeAbsentTeacher ? deptMap.get(activeAbsentTeacher.departmentId) : undefined;
  const affectedSubject = affectedEntry ? subjectMap.get(affectedEntry.subjectId) : undefined;
  const affectedRoom = affectedEntry ? roomMap.get(affectedEntry.roomId) : undefined;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
            Daily Absence Log &amp; Substitute Finder
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Add teachers, record who is absent today with a reason, and assign clash-free Morning &amp; Evening department substitutes.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenQuickAddTeacher}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 self-start rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add New Teacher
        </button>
      </div>

      {/* Section 1: Today's Absent Teachers Log */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#1E3F72] bg-[#0F294A] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="font-display text-base font-extrabold text-white">
              Today&apos;s Absent Teachers Log
            </h2>
            <p className="text-xs font-medium text-slate-300">
              Record absent faculty and notes for any date. Synced live across web and mobile.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              aria-label="Select attendance date"
              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/20 focus:outline-none"
            />
            <select
              value={selectedDayForDate}
              onChange={(e) => setSelectedDayForDate(e.target.value as DayOfWeek)}
              aria-label="Select timetable weekday"
              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/20 focus:outline-none"
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Form to mark a teacher absent */}
        <form
          onSubmit={handleMarkAbsentSubmit}
          className="border-b border-slate-200 bg-[#F8FAFC] p-5 sm:px-6"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
            <div className="md:col-span-5">
              <label
                htmlFor="log-absent-teacher"
                className="block text-xs font-bold text-[#0F294A] mb-1.5"
              >
                Teacher Absent Today
              </label>
              <select
                id="log-absent-teacher"
                value={activeLogTeacherId}
                onChange={(e) => setLogTeacherId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
              >
                {departmentTeachers.map((t) => {
                  const dept = deptMap.get(t.departmentId);
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name} ({dept?.code} · {formatTeacherShiftText(t.shift)})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="md:col-span-5">
              <label
                htmlFor="log-absent-reason"
                className="block text-xs font-bold text-[#0F294A] mb-1.5"
              >
                Reason / Note (Optional)
              </label>
              <input
                id="log-absent-reason"
                type="text"
                value={absentReason}
                onChange={(e) => setAbsentReason(e.target.value)}
                placeholder="e.g. Medical leave, Conference, Personal emergency"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] whitespace-nowrap cursor-pointer"
              >
                <CalendarOff className="h-4 w-4" aria-hidden="true" />
                Mark Absent
              </button>
            </div>
          </div>
        </form>

        {/* List of Teachers Marked Absent on Selected Date */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F1F5F9] text-xs font-extrabold text-[#0F294A]">
                <th className="px-6 py-3">ID</th>
                <th className="px-6 py-3">Absent Teacher</th>
                <th className="px-6 py-3">Shift</th>
                <th className="px-6 py-3">Written Reason / Note</th>
                <th className="px-6 py-3 text-right">{selectedDayForDate} Classes</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {dateAbsentRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-sm font-medium text-slate-500">
                    No teachers marked absent for {selectedDate} ({selectedDayForDate}).
                  </td>
                </tr>
              ) : (
                dateAbsentRecords.map((rec) => {
                  const teacher = teacherMap.get(rec.teacherId);
                  if (!teacher) return null;
                  const classesToday = timetable.filter(
                    (e) => e.teacherId === teacher.id && e.day === rec.day
                  ).length;

                  return (
                    <tr key={rec.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="px-6 py-3.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums whitespace-nowrap">
                        {teacher.employeeCode}
                      </td>
                      <td className="px-6 py-3.5 font-bold text-[#0F294A]">{teacher.name}</td>
                      <td className="px-6 py-3.5 text-xs font-bold text-slate-600">
                        {formatTeacherShiftText(teacher.shift)}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-slate-700">{rec.reason}</td>
                      <td className="px-6 py-3.5 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                        {classesToday}
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleInspectAbsentRecord(teacher.id, rec.day)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-bold text-[#0F294A] hover:border-[#0F294A] hover:bg-[#0F294A] hover:text-white cursor-pointer"
                        >
                          Find Sub
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveAbsentRecord(rec.id)}
                          className="ml-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label={`Remove absent record for ${teacher.name}`}
                          title="Mark as present / remove"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Substitute Finder */}
      <section className="space-y-4">
        <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-md shadow-slate-900/5 sm:p-6">
          <h2 className="font-display text-base font-extrabold text-[#0F294A] mb-4">
            Find Available Department Substitute
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="sub-absent-teacher"
                className="block text-xs font-bold text-[#0F294A] mb-1.5"
              >
                1. Select Absent Teacher
              </label>
              <select
                id="sub-absent-teacher"
                value={activeAbsentTeacher?.id || ''}
                onChange={(e) => handleTeacherChange(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
              >
                {departmentTeachers.map((t) => {
                  const dept = deptMap.get(t.departmentId);
                  const isAbsentOnDate = absentTeacherIdsOnSelectedDate.has(t.id);
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name} — {dept?.code} ({formatTeacherShiftText(t.shift)})
                      {isAbsentOnDate ? ' [Marked Absent]' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="sub-time-slot"
                className="block text-xs font-bold text-[#0F294A] mb-1.5"
              >
                2. Select Time Slot
              </label>
              <select
                id="sub-time-slot"
                value={selectedSlotKey}
                onChange={(e) => {
                  setSelectedSlotKey(e.target.value);
                  setAssignedFeedback(null);
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
              >
                {allTimeSlots.map((slot) => {
                  const scheduled = absentTeacherScheduleMap.get(slot.key);
                  const sub = scheduled ? subjectMap.get(scheduled.subjectId) : undefined;
                  return (
                    <option key={slot.key} value={slot.key}>
                      {slot.label}
                      {scheduled ? ` — Scheduled: ${sub?.code} (Sem ${scheduled.semester})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Affected Class Summary Strip */}
          <div className="mt-5 border-t border-slate-200 pt-4">
            {affectedEntry ? (
              <div className="text-sm">
                <span className="font-extrabold text-[#1D4ED8]">Class Needing Coverage:</span>{' '}
                <span className="font-bold text-[#0F294A]">
                  {affectedSubject?.code} {affectedSubject?.name}
                </span>
                <span className="text-slate-600">
                  {' '}
                  · {absentDept?.name} Semester {affectedEntry.semester} ({affectedEntry.shift}) · Room {affectedRoom?.code}
                  {affectedSubject?.isLab ? ' (Lab)' : ''}
                </span>
              </div>
            ) : (
              <p className="text-sm font-medium text-slate-600">
                {activeAbsentTeacher?.name} has no class scheduled at this time slot. Showing available{' '}
                {absentDept?.name} teachers free during this {slotShift} period.
              </p>
            )}

            {assignedFeedback && (
              <div
                role="status"
                className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800"
              >
                <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>{assignedFeedback}</span>
              </div>
            )}
          </div>
        </div>

        {/* Available Free Teachers Table */}
        <div className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3F72] bg-[#0F294A] px-6 py-4">
            <h3 className="font-display text-base font-extrabold text-white">
              Available Free University Teachers ({absentDept?.code || absentDept?.name || 'Dept'} first)
            </h3>
            <span className="text-xs font-bold text-amber-300 tabular-nums">
              {availableTeachers.filter((x) => x.underDailyCap).length} eligible under daily limit ·{' '}
              {availableTeachers.length} total free
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F1F5F9] text-xs font-extrabold text-[#0F294A]">
                  <th className="px-6 py-3">ID</th>
                  <th className="px-6 py-3">Teacher, Dept &amp; Qualification</th>
                  <th className="px-6 py-3">Shift</th>
                  <th className="px-6 py-3 text-right">{selectedDay} Load</th>
                  <th className="px-6 py-3 text-right">Weekly Load</th>
                  <th className="px-6 py-3">Eligibility</th>
                  {affectedEntry && <th className="px-6 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {availableTeachers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={affectedEntry ? 7 : 6}
                      className="px-6 py-10 text-center text-sm font-medium text-slate-500"
                    >
                      No free teachers found across any department for this slot.
                    </td>
                  </tr>
                ) : (
                  availableTeachers.map(
                    ({
                      teacher,
                      dayLoad,
                      weeklyLoad,
                      weeklyCap,
                      isMarkedAbsent,
                      isUnavailableSetting,
                      matchesShift,
                      underDailyCap,
                    }) => {
                      const tDept = deptMap.get(teacher.departmentId);
                      const isOtherDept = activeAbsentTeacher && teacher.departmentId !== activeAbsentTeacher.departmentId;
                      return (
                      <tr key={teacher.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-6 py-3.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums whitespace-nowrap">
                          {teacher.employeeCode}
                        </td>
                        <td className="px-6 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[#0F294A]">{teacher.name}</span>
                            {tDept && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                                  isOtherDept
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-blue-50 text-[#1D4ED8]'
                                }`}
                              >
                                {tDept.code}
                              </span>
                            )}
                          </div>
                          {teacher.qualification && (
                            <div className="mt-0.5 text-xs font-medium text-slate-500">
                              {teacher.qualification}
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-xs font-bold text-slate-600 whitespace-nowrap">
                          {formatTeacherShiftText(teacher.shift)}
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                          {dayLoad} / {teacher.maxLecturesPerDay}
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                          {weeklyLoad} / {weeklyCap} hrs
                        </td>
                        <td className="px-6 py-3.5 text-xs">
                          {isMarkedAbsent ? (
                            <span className="font-bold text-rose-600">Marked Absent</span>
                          ) : isUnavailableSetting ? (
                            <span className="font-bold text-rose-600">Unavailable (Day/Slot Off)</span>
                          ) : !underDailyCap ? (
                            <span className="font-bold text-amber-700">At daily/weekly limit</span>
                          ) : matchesShift ? (
                            <span className="font-bold text-emerald-700">Available ({slotShift})</span>
                          ) : (
                            <span className="font-bold text-[#1D4ED8]">Free (Other Shift)</span>
                          )}
                        </td>
                        {affectedEntry && (
                          <td className="px-6 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!underDailyCap}
                              onClick={() => handleAssign(teacher.id, teacher.name)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F294A] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0F294A] transition-colors hover:bg-[#0F294A] hover:text-white disabled:border-slate-200 disabled:bg-transparent disabled:text-slate-300 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Assign Substitute
                            </button>
                          </td>
                        )}
                      </tr>
                      );
                    }
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Quick Add Teacher Modal */}
      {showAddTeacher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                Add New Teacher
              </h2>
              <button
                type="button"
                onClick={() => setShowAddTeacher(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickTeacher} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Teacher ID
                </label>
                <input
                  type="text"
                  required
                  value={newTCode}
                  onChange={(e) => setNewTCode(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newTName}
                  onChange={(e) => setNewTName(e.target.value)}
                  placeholder="e.g. Dr. Kamran Siddiqui"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Address (Optional)
                </label>
                <input
                  type="email"
                  value={newTEmail}
                  onChange={(e) => setNewTEmail(e.target.value)}
                  placeholder="e.g. kamran.siddiqui@campusgrid.edu"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Qualification
                </label>
                <input
                  type="text"
                  required
                  value={newTQualification}
                  onChange={(e) => setNewTQualification(e.target.value)}
                  placeholder="e.g. PhD Computer Science, MS, MPhil"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Department
                  </label>
                  <select
                    value={newTDept}
                    disabled={Boolean(scopedDeptIds && scopedDeptIds.length === 1)}
                    onChange={(e) => {
                      const nextDept = e.target.value;
                      setNewTDept(nextDept);
                      const deptCode = deptMap.get(nextDept)?.code || 'FAC';
                      const nextNum = String(
                        teachers.filter((t) => t.departmentId === nextDept).length + 1
                      ).padStart(2, '0');
                      setNewTCode(`TCH-${deptCode}-${nextNum}`);
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] disabled:bg-slate-100 disabled:opacity-70 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  >
                    {scopedDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Teaching Shift
                  </label>
                  <select
                    value={newTShift}
                    onChange={(e) => {
                      const s = e.target.value as TeacherShift;
                      setNewTShift(s);
                      setNewTMax(s === 'Both' ? 4 : 3);
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  >
                    <option value="Morning">Morning Shift</option>
                    <option value="Evening">Evening Shift</option>
                    <option value="Both">Morning &amp; Evening</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Max Lectures / Day
                </label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  required
                  value={newTMax}
                  onChange={(e) => setNewTMax(Number(e.target.value))}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddTeacher(false)}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] cursor-pointer"
                >
                  Add Teacher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
