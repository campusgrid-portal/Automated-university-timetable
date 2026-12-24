import {
  type AlternativeSlotSuggestion,
  DAYS,
  TIME_SLOTS,
  type DayOfWeek,
  type Department,
  type Room,
  type ScheduleConflict,
  type SessionType,
  type ShiftType,
  type Subject,
  type Teacher,
  type TimeSlot,
  type TimetableEntry,
  type UnscheduledSubjectWarning,
  type VerificationReport,
} from '../types/timetable.ts';

interface PlannedSession {
  subject: Subject;
  sessionType: SessionType;
}

interface CohortDayPlan {
  departmentId: string;
  classId?: string;
  sectionId?: string;
  cohortKey: string;
  semester: number;
  section: string;
  shift: ShiftType;
  day: DayOfWeek;
  sessions: PlannedSession[];
}

export function isEntryLabSession(
  entry: { sessionType?: SessionType },
  subject?: Subject
): boolean {
  if (entry.sessionType === 'Lab') return true;
  if (entry.sessionType === 'Theory') return false;
  return Boolean(subject?.isLab);
}

export function getSubjectSessionTypes(subject: Subject): SessionType[] {
  const total = Math.max(1, subject.lecturesPerWeek || 1);
  if (!subject.isLab) {
    return Array.from({ length: total }, () => 'Theory' as const);
  }
  const labCount =
    subject.labHoursPerWeek !== undefined
      ? Math.max(0, Math.min(total, Math.round(subject.labHoursPerWeek)))
      : total;
  const theoryCount = Math.max(0, total - labCount);
  return [
    ...Array.from({ length: labCount }, () => 'Lab' as const),
    ...Array.from({ length: theoryCount }, () => 'Theory' as const),
  ];
}

export function isSubjectAssignedToDepartment(
  subject: Pick<Subject, 'departmentId' | 'assignedDepartmentIds'>,
  departmentId: string
): boolean {
  if (!departmentId) return false;
  if (subject.departmentId === departmentId) return true;
  if (
    Array.isArray(subject.assignedDepartmentIds) &&
    subject.assignedDepartmentIds.includes(departmentId)
  ) {
    return true;
  }
  return false;
}

export function getParentDepartmentLabel(
  parentDepartmentId: string | undefined,
  departments: Department[],
  fallbackDeptId?: string
): string {
  const raw = (parentDepartmentId || '').trim();
  if (!raw) {
    if (!fallbackDeptId) return '';
    const fb = departments.find((d) => d.id === fallbackDeptId);
    return fb ? fb.name : fallbackDeptId;
  }
  const matched = departments.find(
    (d) => d.id === raw || d.code.toLowerCase() === raw.toLowerCase()
  );
  return matched ? matched.name : raw;
}

function getCohortKey(item: {
  departmentId: string;
  classId?: string;
  sectionId?: string;
  semester: number;
  section?: string;
  shift: ShiftType;
}): string {
  const sec = (item.section || 'A').trim().toUpperCase() || 'A';
  if (item.sectionId) return `sec:${item.sectionId}`;
  if (item.classId) return `cls:${item.classId}|${sec}`;
  return `${item.departmentId}|sem${item.semester}|${item.shift}|${sec}`;
}

const SHIFTS: ShiftType[] = ['Morning', 'Evening'];

export const JUMMAH_BREAK_START_MIN = 12 * 60 + 40; // 12:40 PM
export const JUMMAH_BREAK_END_MIN = 14 * 60; // 02:00 PM

export function isBreakLikeSubject(sub?: Partial<Subject> | null): boolean {
  if (!sub) return false;
  const code = String(sub.code || '').trim().toUpperCase();
  const name = String(sub.name || '').trim().toUpperCase();
  const rawType = String((sub as { type?: string }).type || '').trim().toUpperCase();
  return code === 'BREAK' || rawType === 'BREAK' || name.includes('JUMMAH BREAK');
}

export function parseTimeToMinutes(raw: string, fallbackShift?: ShiftType): number | null {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return null;
  const match = /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/.exec(s);
  if (!match) return null;
  let hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || mm < 0 || mm > 59) return null;
  const meridiem = match[3];
  if (meridiem) {
    if (hh < 1 || hh > 12) return null;
    if (meridiem === 'AM') {
      if (hh === 12) hh = 0;
    } else if (meridiem === 'PM') {
      if (hh !== 12) hh += 12;
    }
  } else {
    if (hh < 0 || hh > 23) return null;
    // Handle ambiguous 12-hour strings like "01:30" or "02:00" without AM/PM
    if (hh >= 1 && hh <= 7 && fallbackShift !== 'Morning') {
      hh += 12;
    }
  }
  return hh * 60 + mm;
}

export function isFridayJummahBlockedSlot(
  day: DayOfWeek | string,
  slotIndex: number,
  timeSlots: TimeSlot[] = TIME_SLOTS,
  slotOverride?: TimeSlot
): boolean {
  if (String(day || '').trim().toLowerCase() !== 'friday') return false;
  const slot = slotOverride ?? timeSlots.find((s) => s.index === slotIndex);
  if (!slot) return false;
  let startMin = parseTimeToMinutes(slot.startTime, slot.shift);
  let endMin = parseTimeToMinutes(slot.endTime, slot.shift);
  if ((startMin === null || endMin === null) && slot.label) {
    const parts = slot.label.split(/[–-]/).map((p) => p.trim());
    if (parts.length === 2) {
      startMin = startMin ?? parseTimeToMinutes(parts[0], slot.shift);
      endMin = endMin ?? parseTimeToMinutes(parts[1], slot.shift);
    }
  }
  if (startMin === null || endMin === null) return false;
  if (endMin <= startMin && endMin < 12 * 60) endMin += 12 * 60;
  return startMin < JUMMAH_BREAK_END_MIN && endMin > JUMMAH_BREAK_START_MIN;
}

function getShiftSlotIndices(shift: ShiftType, timeSlots: TimeSlot[] = TIME_SLOTS): number[] {
  return timeSlots.filter((s) => s.shift === shift).map((s) => s.index);
}

export function isTeacherEligibleForShift(
  teacher: Teacher | undefined,
  shift: ShiftType
): boolean {
  if (!teacher) return false;
  return teacher.shift === 'Both' || teacher.shift === shift;
}

export function isTeacherAvailableAt(
  teacher: Teacher | undefined,
  day: DayOfWeek,
  slotIndex: number,
  shift: ShiftType,
  timeSlots?: TimeSlot[]
): boolean {
  if (!teacher) return false;
  if (!isTeacherEligibleForShift(teacher, shift)) return false;
  if (timeSlots && timeSlots.length > 0 && !timeSlots.some((s) => s.index === slotIndex && s.shift === shift)) {
    return false;
  }
  if (teacher.unavailableDays?.includes(day)) return false;
  if (teacher.unavailableSlots?.includes(slotIndex)) return false;
  return true;
}

export function getEffectiveTeacherLimits(
  teacher: Teacher | undefined,
  subjects: Subject[],
  entries?: TimetableEntry[]
): {
  baseMaxDay: number;
  baseMaxWeek: number;
  labBonusWeek: number;
  labBonusDay: number;
  maxDay: number;
  maxWeek: number;
} {
  const baseMaxDay = teacher?.maxLecturesPerDay ?? 3;
  const baseMaxWeek = teacher?.maxLecturesPerWeek ?? (teacher?.shift === 'Both' ? 16 : 12);
  if (!teacher) {
    return {
      baseMaxDay,
      baseMaxWeek,
      labBonusWeek: 0,
      labBonusDay: 0,
      maxDay: baseMaxDay,
      maxWeek: baseMaxWeek,
    };
  }

  const labSubjects = subjects.filter((s) => s.teacherId === teacher.id && Boolean(s.isLab));
  const seenLabSubIds = new Set(labSubjects.map((s) => s.id));
  let labBonusWeek = labSubjects.reduce((sum, s) => {
    const total = Math.max(1, s.lecturesPerWeek || 1);
    return sum + total;
  }, 0);
  let labCourseCount = labSubjects.length;

  // Include Lab entries from locked/cross-dept schedules if outside scoped subjects
  if (Array.isArray(entries) && entries.length > 0) {
    const extraLabSubCounts = new Map<string, number>();
    for (const e of entries) {
      if (e.teacherId === teacher.id && e.sessionType === 'Lab' && !seenLabSubIds.has(e.subjectId)) {
        extraLabSubCounts.set(e.subjectId, (extraLabSubCounts.get(e.subjectId) || 0) + 1);
      }
    }
    for (const count of extraLabSubCounts.values()) {
      labBonusWeek += Math.max(2, count);
      labCourseCount += 1;
    }
  }

  const labBonusDay = labCourseCount > 0 ? Math.min(2, labCourseCount) : 0;
  const shiftDailyCap = teacher.shift === 'Both' ? 8 : 4;
  const rawMaxWeek = baseMaxWeek + labBonusWeek;
  const maxWeek =
    teacher.maxCreditHoursPerSemester !== undefined && teacher.maxCreditHoursPerSemester > 0
      ? Math.min(rawMaxWeek, Math.max(2, Math.round(teacher.maxCreditHoursPerSemester)))
      : rawMaxWeek;
  return {
    baseMaxDay,
    baseMaxWeek,
    labBonusWeek,
    labBonusDay,
    maxDay: Math.min(Math.max(baseMaxDay, shiftDailyCap), baseMaxDay + labBonusDay),
    maxWeek,
  };
}

export function doesRoomMatchSubject(
  room: Room | undefined,
  subject: Subject | undefined,
  day: DayOfWeek,
  sessionTypeOverride?: SessionType,
  relaxCapacityOrEquip?: boolean
): { ok: boolean; reason?: 'not_operational' | 'lab_unavailable' | 'type_mismatch' | 'capacity' | 'equipment' } {
  if (!room || !subject) return { ok: false, reason: 'type_mismatch' };
  if (room.isOperational === false) return { ok: false, reason: 'not_operational' };
  if (room.unavailableDays?.includes(day)) return { ok: false, reason: 'lab_unavailable' };

  const isLabSession = sessionTypeOverride
    ? sessionTypeOverride === 'Lab'
    : Boolean(subject.isLab);

  if (isLabSession) {
    if (room.type === 'Lecture Hall') return { ok: false, reason: 'type_mismatch' };
    if (
      !relaxCapacityOrEquip &&
      subject.preferredLabType &&
      subject.preferredLabType !== 'Lab' &&
      room.type !== 'Lab' &&
      room.type !== subject.preferredLabType
    ) {
      return { ok: false, reason: 'type_mismatch' };
    }
  } else {
    if (room.type !== 'Lecture Hall') return { ok: false, reason: 'type_mismatch' };
  }

  const enrolled = subject.enrolledStudents ?? (isLabSession ? 30 : 45);
  if (!relaxCapacityOrEquip && room.capacity < enrolled) {
    return { ok: false, reason: 'capacity' };
  }

  if (!relaxCapacityOrEquip && isLabSession && subject.requiredEquipment?.trim()) {
    const req = subject.requiredEquipment.trim().toLowerCase();
    const hasEquip = (room.equipment ?? []).some((eq) => eq.toLowerCase().includes(req));
    if (!hasEquip) {
      return { ok: false, reason: 'equipment' };
    }
  }

  return { ok: true };
}

function shuffleWithSeed<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  let s = seed;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

function buildCohortDayPlans(
  departments: Department[],
  semestersCount: number,
  subjects: Subject[],
  teacherMap: Map<string, Teacher>,
  seed: number,
  timeSlots: TimeSlot[] = TIME_SLOTS
): CohortDayPlan[] {
  const plans: CohortDayPlan[] = [];
  const teacherDayPlanned = new Map<string, number>();
  const maxSubjectSemester = subjects.reduce(
    (maxSem, sub) => Math.max(maxSem, Number(sub.semester) || 1),
    1
  );
  const effectiveSemesters = Math.max(semestersCount || 1, maxSubjectSemester);

  for (const dept of departments) {
    for (const shift of SHIFTS) {
      const shiftSlotCount = getShiftSlotIndices(shift, timeSlots).length;
      if (shiftSlotCount === 0) continue;
      for (let sem = 1; sem <= effectiveSemesters; sem++) {
        // HEC Curriculum Rule: include ALL subjects mapped to this target department & semester,
        // regardless of parentDepartmentId, subjectCategory, or course code prefix.
        const semShiftSubjects = subjects.filter(
          (s) =>
            !isBreakLikeSubject(s) &&
            isSubjectAssignedToDepartment(s, dept.id) &&
            (Number(s.semester) || 1) === sem &&
            (String(s.shift || 'Morning').trim().toLowerCase() === shift.toLowerCase())
        );
        if (semShiftSubjects.length === 0) continue;

        const secGroups = new Map<string, Subject[]>();
        for (const sub of semShiftSubjects) {
          const sec = (sub.section || 'A').trim().toUpperCase() || 'A';
          const arr = secGroups.get(sec) || [];
          arr.push(sub);
          secGroups.set(sec, arr);
        }

        const cohortMap = new Map<
          string,
          { classId?: string; sectionId?: string; section: string; subjects: Subject[] }
        >();
        for (const [sec, secSubs] of secGroups.entries()) {
          // Unify primary AND cross-departmental/compulsory subjects into the exact same cohort key,
          // classId, and sectionId so they never split into phantom parallel cohorts.
          const primaryAnchor =
            secSubs.find((s) => s.departmentId === dept.id && (s.sectionId || s.classId)) ||
            secSubs.find((s) => Boolean(s.sectionId || s.classId));
          const resolvedClassId =
            primaryAnchor && primaryAnchor.departmentId === dept.id
              ? primaryAnchor.classId
              : undefined;
          const resolvedSectionId =
            primaryAnchor && primaryAnchor.departmentId === dept.id
              ? primaryAnchor.sectionId
              : undefined;
          const key = getCohortKey({
            departmentId: dept.id,
            classId: resolvedClassId,
            sectionId: resolvedSectionId,
            semester: sem,
            section: sec,
            shift,
          });
          cohortMap.set(key, {
            classId: resolvedClassId,
            sectionId: resolvedSectionId,
            section: sec,
            subjects: secSubs,
          });
        }

        const orderedCohortKeys = Array.from(cohortMap.keys()).sort();

        for (const cohortKey of orderedCohortKeys) {
          const cohort = cohortMap.get(cohortKey)!;
          const cohortSubjects = cohort.subjects;
          if (cohortSubjects.length === 0) continue;

          const dayBuckets: PlannedSession[][] = [[], [], [], [], []];
          const totalSessions = cohortSubjects.reduce((acc, s) => acc + s.lecturesPerWeek, 0);
          const maxPerDay = Math.min(shiftSlotCount, Math.max(3, Math.ceil(totalSessions / 5)));

          const orderedSubjects = shuffleWithSeed(
            cohortSubjects,
            seed + sem * 31 + (shift === 'Evening' ? 97 : 13) + hashString(cohortKey)
          ).sort(
            (a, b) => Number(b.isLab) - Number(a.isLab) || b.lecturesPerWeek - a.lecturesPerWeek
          );

          let dayOffset =
            (sem + dept.code.charCodeAt(0) + hashString(cohortKey) + (shift === 'Evening' ? 2 : 0)) %
            5;

          for (const sub of orderedSubjects) {
            const teacher = sub.teacherId ? teacherMap.get(sub.teacherId) : undefined;
            const hasTeacher = Boolean(teacher && sub.teacherId && sub.teacherId !== '__TBA__');
            const tMaxDay = getEffectiveTeacherLimits(teacher, subjects).maxDay;
            const sessionTypes = getSubjectSessionTypes(sub);
            let sIdx = 0;

            const sortedDays = [0, 1, 2, 3, 4].sort((d1, d2) => {
              const dayName1 = DAYS[d1];
              const dayName2 = DAYS[d2];
              const unavail1 = hasTeacher && teacher?.unavailableDays?.includes(dayName1) ? 1 : 0;
              const unavail2 = hasTeacher && teacher?.unavailableDays?.includes(dayName2) ? 1 : 0;
              if (unavail1 !== unavail2) return unavail1 - unavail2;

              const pref1 =
                hasTeacher &&
                teacher?.preferredDays &&
                teacher.preferredDays.length > 0 &&
                !teacher.preferredDays.includes(dayName1)
                  ? 1
                  : 0;
              const pref2 =
                hasTeacher &&
                teacher?.preferredDays &&
                teacher.preferredDays.length > 0 &&
                !teacher.preferredDays.includes(dayName2)
                  ? 1
                  : 0;
              if (pref1 !== pref2) return pref1 - pref2;

              const tLoad1 = hasTeacher ? teacherDayPlanned.get(`${sub.teacherId}|${d1}`) || 0 : 0;
              const tLoad2 = hasTeacher ? teacherDayPlanned.get(`${sub.teacherId}|${d2}`) || 0 : 0;
              const over1 = hasTeacher && tLoad1 >= tMaxDay ? 1 : 0;
              const over2 = hasTeacher && tLoad2 >= tMaxDay ? 1 : 0;
              if (over1 !== over2) return over1 - over2;

              const cDiff = dayBuckets[d1].length - dayBuckets[d2].length;
              if (cDiff !== 0) return cDiff;
              if (tLoad1 !== tLoad2) return tLoad1 - tLoad2;
              return ((d1 + dayOffset) % 5) - ((d2 + dayOffset) % 5);
            });

            for (const d of sortedDays) {
              if (sIdx >= sessionTypes.length) break;
              const tLoad = hasTeacher ? teacherDayPlanned.get(`${sub.teacherId}|${d}`) || 0 : 0;
              if (dayBuckets[d].length < maxPerDay && (!hasTeacher || tLoad < tMaxDay)) {
                dayBuckets[d].push({ subject: sub, sessionType: sessionTypes[sIdx] });
                if (hasTeacher) {
                  teacherDayPlanned.set(`${sub.teacherId}|${d}`, tLoad + 1);
                }
                sIdx++;
              }
            }

            while (sIdx < sessionTypes.length) {
              const bestDay = [0, 1, 2, 3, 4].sort((d1, d2) => {
                const unavail1 = hasTeacher && teacher?.unavailableDays?.includes(DAYS[d1]) ? 1 : 0;
                const unavail2 = hasTeacher && teacher?.unavailableDays?.includes(DAYS[d2]) ? 1 : 0;
                if (unavail1 !== unavail2) return unavail1 - unavail2;
                const pref1 =
                  hasTeacher &&
                  teacher?.preferredDays &&
                  teacher.preferredDays.length > 0 &&
                  !teacher.preferredDays.includes(DAYS[d1])
                    ? 1
                    : 0;
                const pref2 =
                  hasTeacher &&
                  teacher?.preferredDays &&
                  teacher.preferredDays.length > 0 &&
                  !teacher.preferredDays.includes(DAYS[d2])
                    ? 1
                    : 0;
                if (pref1 !== pref2) return pref1 - pref2;
                const sameSub1 = dayBuckets[d1].some((p) => p.subject.id === sub.id) ? 1 : 0;
                const sameSub2 = dayBuckets[d2].some((p) => p.subject.id === sub.id) ? 1 : 0;
                if (sameSub1 !== sameSub2) return sameSub1 - sameSub2;
                const tLoad1 = hasTeacher ? teacherDayPlanned.get(`${sub.teacherId}|${d1}`) || 0 : 0;
                const tLoad2 = hasTeacher ? teacherDayPlanned.get(`${sub.teacherId}|${d2}`) || 0 : 0;
                if (tLoad1 !== tLoad2) return tLoad1 - tLoad2;
                return dayBuckets[d1].length - dayBuckets[d2].length;
              })[0];
              if (dayBuckets[bestDay].length >= shiftSlotCount) break;
              dayBuckets[bestDay].push({ subject: sub, sessionType: sessionTypes[sIdx] });
              if (hasTeacher) {
                teacherDayPlanned.set(
                  `${sub.teacherId}|${bestDay}`,
                  (teacherDayPlanned.get(`${sub.teacherId}|${bestDay}`) || 0) + 1
                );
              }
              sIdx++;
            }

            dayOffset = (dayOffset + 1) % 5;
          }

          DAYS.forEach((day, idx) => {
            if (dayBuckets[idx].length > 0) {
              plans.push({
                departmentId: dept.id,
                classId: cohort.classId,
                sectionId: cohort.sectionId,
                cohortKey,
                semester: sem,
                section: cohort.section,
                shift,
                day,
                sessions: dayBuckets[idx],
              });
            }
          });
        }
      }
    }
  }

  return plans;
}

function getCandidateRooms(
  subject: Subject,
  rooms: Room[],
  day: DayOfWeek,
  sessionTypeOverride?: SessionType,
  targetDepartmentId?: string
): Room[] {
  const isLabSession = sessionTypeOverride
    ? sessionTypeOverride === 'Lab'
    : Boolean(subject.isLab);
  const enrolled = subject.enrolledStudents ?? (isLabSession ? 30 : 45);
  const reqEquip = isLabSession ? subject.requiredEquipment?.trim().toLowerCase() : undefined;
  const targetDept = (targetDepartmentId || subject.departmentId || '').trim();

  const operational = rooms.filter(
    (r) => r.isOperational !== false && !r.unavailableDays?.includes(day)
  );
  const basePool = operational.length > 0 ? operational : rooms.filter((r) => r.isOperational !== false);

  const typeFiltered = isLabSession
    ? (() => {
        const labs = basePool.filter((r) => r.type !== 'Lecture Hall');
        if (subject.preferredLabType && subject.preferredLabType !== 'Lab') {
          const pref = labs.filter((r) => r.type === subject.preferredLabType);
          const generic = labs.filter((r) => r.type === 'Lab');
          const other = labs.filter(
            (r) => r.type !== subject.preferredLabType && r.type !== 'Lab'
          );
          return [...pref, ...generic, ...other];
        }
        return labs;
      })()
    : basePool.filter((r) => r.type === 'Lecture Hall');

  // Prefer dedicated rooms belonging to this department, then shared/unassigned campus rooms,
  // then overflow rooms from other departments so departments with 0 dedicated rooms always schedule cleanly.
  const getRoomDeptPriority = (room: Room): number => {
    const rDept = room.departmentId ? room.departmentId.trim() : '';
    if (rDept && targetDept && rDept === targetDept) return 0;
    if (!rDept || rDept === 'shared' || rDept === 'all') return 1;
    return 2;
  };

  return [...typeFiltered].sort((a, b) => {
    const aCapOk = a.capacity >= enrolled ? 1 : 0;
    const bCapOk = b.capacity >= enrolled ? 1 : 0;
    if (bCapOk !== aCapOk) return bCapOk - aCapOk;

    if (reqEquip) {
      const aEq = (a.equipment ?? []).some((e) => e.toLowerCase().includes(reqEquip)) ? 1 : 0;
      const bEq = (b.equipment ?? []).some((e) => e.toLowerCase().includes(reqEquip)) ? 1 : 0;
      if (bEq !== aEq) return bEq - aEq;
    }

    const deptPriDiff = getRoomDeptPriority(a) - getRoomDeptPriority(b);
    if (deptPriDiff !== 0) return deptPriDiff;

    if (aCapOk === 1) {
      return a.capacity - b.capacity;
    }
    return b.capacity - a.capacity;
  });
}

export function findAlternativeSlotsForEntry(params: {
  entry: TimetableEntry;
  timetable: TimetableEntry[];
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  timeSlots?: TimeSlot[];
  limit?: number;
}): AlternativeSlotSuggestion[] {
  const { entry, timetable, teachers, rooms, subjects, timeSlots = TIME_SLOTS, limit = 5 } = params;
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const teacher = teacherMap.get(entry.teacherId);
  const subject = subjectMap.get(entry.subjectId);
  if (!subject) return [];

  const hasAssignedTeacher = Boolean(
    entry.teacherId && entry.teacherId !== '__TBA__' && teacher
  );
  const effectiveSessionType: SessionType = isEntryLabSession(entry, subject) ? 'Lab' : 'Theory';

  const targetCohortKey = getCohortKey(entry);
  const shiftSlots = timeSlots.filter((s) => s.shift === entry.shift);

  const suggestions: AlternativeSlotSuggestion[] = [];

  const effectiveTeacherDayLimit = getEffectiveTeacherLimits(teacher, subjects, timetable).maxDay;

  for (const day of DAYS) {
    const teacherDayCount = hasAssignedTeacher
      ? timetable.filter(
          (e) => e.id !== entry.id && e.teacherId === entry.teacherId && e.day === day
        ).length
      : 0;
    if (hasAssignedTeacher && teacher && teacherDayCount >= effectiveTeacherDayLimit && day !== entry.day) {
      continue;
    }

    const cohortDaySlots = timetable
      .filter((e) => e.id !== entry.id && getCohortKey(e) === targetCohortKey && e.day === day)
      .map((e) => e.slotIndex);

    for (const slot of shiftSlots) {
      if (day === entry.day && slot.index === entry.slotIndex) continue;
      if (isFridayJummahBlockedSlot(day, slot.index, timeSlots, slot)) continue;

      if (hasAssignedTeacher && teacher && !isTeacherAvailableAt(teacher, day, slot.index, entry.shift)) {
        continue;
      }

      const teacherBusy = hasAssignedTeacher
        ? timetable.some(
            (e) =>
              e.id !== entry.id &&
              e.teacherId === entry.teacherId &&
              e.day === day &&
              e.slotIndex === slot.index
          )
        : false;
      if (teacherBusy) continue;

      const cohortBusy = timetable.some(
        (e) =>
          e.id !== entry.id &&
          getCohortKey(e) === targetCohortKey &&
          e.day === day &&
          e.slotIndex === slot.index
      );
      if (cohortBusy) continue;

      const candidateRooms = getCandidateRooms(subject, rooms, day, effectiveSessionType);
      const validRoom = candidateRooms.find((room) => {
        const match = doesRoomMatchSubject(room, subject, day, effectiveSessionType);
        if (!match.ok) return false;
        const roomBusy = timetable.some(
          (e) => e.id !== entry.id && e.roomId === room.id && e.day === day && e.slotIndex === slot.index
        );
        return !roomBusy;
      });

      if (!validRoom) continue;

      const nextSlots = [...cohortDaySlots, slot.index].sort((a, b) => a - b);
      let createsGap = false;
      for (let i = 1; i < nextSlots.length; i++) {
        if (nextSlots[i] - nextSlots[i - 1] - 1 > 0) {
          createsGap = true;
          break;
        }
      }

      suggestions.push({
        day,
        slotIndex: slot.index,
        slotLabel: slot.label,
        roomId: validRoom.id,
        roomCode: validRoom.code,
        roomCapacity: validRoom.capacity,
        createsGap,
      });
    }
  }

  suggestions.sort((a, b) => Number(a.createsGap) - Number(b.createsGap));
  return suggestions.slice(0, limit);
}

export function generateTimetable(params: {
  departments: Department[];
  semestersCount: number;
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  lockedEntries?: TimetableEntry[];
  timeSlots?: TimeSlot[];
  seed?: number;
}): { timetable: TimetableEntry[]; verification: VerificationReport } {
  const {
    departments,
    semestersCount,
    teachers,
    rooms,
    subjects,
    lockedEntries = [],
    timeSlots = TIME_SLOTS,
  } = params;
  const baseSeed = params.seed ?? Math.floor(Date.now() % 100000);

  if (departments.length === 0 || subjects.length === 0 || timeSlots.length === 0) {
    return {
      timetable: [...lockedEntries],
      verification: verifyTimetable({
        timetable: [...lockedEntries],
        teachers,
        rooms,
        subjects,
        timeSlots,
        unscheduledSessions: 0,
        unscheduledSubjects: [],
      }),
    };
  }

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const teacherLimitsMap = new Map(
    teachers.map((t) => [t.id, getEffectiveTeacherLimits(t, subjects, lockedEntries)])
  );
  const morningSlots = getShiftSlotIndices('Morning', timeSlots);
  const eveningSlots = getShiftSlotIndices('Evening', timeSlots);

  let bestEntries: TimetableEntry[] = [...lockedEntries];
  let bestReport: VerificationReport | null = null;

  // Adaptive attempt budget prevents browser freezes on large 1,000+ subject imports
  // or mathematically room-constrained campuses while staying thorough for normal schedules.
  const operationalRoomCount = rooms.filter((r) => r.isOperational !== false).length;
  const totalRequestedSessions = subjects.reduce(
    (sum, s) => sum + (isBreakLikeSubject(s) ? 0 : Math.max(1, s.lecturesPerWeek || 1)),
    0
  );
  const totalRoomSlotCapacity = Math.max(1, operationalRoomCount * timeSlots.length * DAYS.length);
  const isSeverelyConstrained = totalRequestedSessions > totalRoomSlotCapacity;
  const maxAttempts =
    subjects.length > 600 || isSeverelyConstrained
      ? 2
      : subjects.length > 250
      ? 4
      : 12;

  let prevBestUnscheduled = Infinity;
  let stagnantAttempts = 0;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const attemptSeed = baseSeed + attempt * 7919;
    const dayPlans = buildCohortDayPlans(
      departments,
      semestersCount,
      subjects,
      teacherMap,
      attemptSeed,
      timeSlots
    );

    const orderedPlans = shuffleWithSeed(dayPlans, attemptSeed).sort((a, b) => {
      const aLabs = a.sessions.filter((s) => s.sessionType === 'Lab').length;
      const bLabs = b.sessions.filter((s) => s.sessionType === 'Lab').length;
      if (bLabs !== aLabs) return bLabs - aLabs;
      if (b.sessions.length !== a.sessions.length) return b.sessions.length - a.sessions.length;
      return a.semester - b.semester;
    });

    const teacherBusy = new Map<string, Set<string>>();
    const roomBusy = new Map<string, Set<string>>();
    const teacherDailyCount = new Map<string, number>();
    const teacherWeeklyCount = new Map<string, number>();

    for (const day of DAYS) {
      for (const slot of timeSlots) {
        const key = `${day}|${slot.index}`;
        teacherBusy.set(key, new Set());
        roomBusy.set(key, new Set());
      }
    }

    for (const locked of lockedEntries) {
      const busyKey = `${locked.day}|${locked.slotIndex}`;
      if (locked.teacherId && locked.teacherId !== '__TBA__') {
        teacherBusy.get(busyKey)?.add(locked.teacherId);
        const tDayKey = `${locked.teacherId}|${locked.day}`;
        teacherDailyCount.set(tDayKey, (teacherDailyCount.get(tDayKey) || 0) + 1);
        teacherWeeklyCount.set(locked.teacherId, (teacherWeeklyCount.get(locked.teacherId) || 0) + 1);
      }
      roomBusy.get(busyKey)?.add(locked.roomId);
    }

    const entries: TimetableEntry[] = [...lockedEntries];
    const residualSessions: Array<{
      plan: CohortDayPlan;
      subject: Subject;
      sessionType: SessionType;
    }> = [];

    const makeEntry = (
      plan: Pick<
        CohortDayPlan,
        'departmentId' | 'classId' | 'sectionId' | 'semester' | 'section' | 'shift'
      >,
      day: DayOfWeek,
      slotIndex: number,
      subject: Subject,
      sessionType: SessionType,
      roomId: string
    ): TimetableEntry => {
      const shiftSlug = plan.shift === 'Morning' ? 'm' : 'e';
      const secSlug = plan.section.toLowerCase().replace(/[^a-z0-9]/g, '') || 'a';
      const clsSlug = plan.classId
        ? `-${plan.classId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-14)}`
        : '';
      return {
        id: `tt-${plan.departmentId}${clsSlug}-${shiftSlug}-${plan.semester}-${secSlug}-${day}-${slotIndex}`,
        departmentId: plan.departmentId,
        parentDepartmentId: subject.parentDepartmentId || subject.departmentId,
        classId: plan.classId,
        sectionId: plan.sectionId,
        semester: plan.semester,
        section: plan.section,
        shift: plan.shift,
        day,
        slotIndex,
        subjectId: subject.id,
        teacherId: subject.teacherId || '',
        roomId,
        sessionType,
      };
    };

    for (const plan of orderedPlans) {
      const baseShiftSlots = plan.shift === 'Morning' ? morningSlots : eveningSlots;
      const shiftSlots =
        plan.day === 'Friday'
          ? baseShiftSlots.filter((si) => !isFridayJummahBlockedSlot(plan.day, si, timeSlots))
          : baseShiftSlots;
      const k = plan.sessions.length;
      if (k === 0) continue;
      if (k > shiftSlots.length) {
        // Place what fits in the day, send overflow to residual rescue across other days
        for (let i = shiftSlots.length; i < k; i++) {
          residualSessions.push({
            plan,
            subject: plan.sessions[i].subject,
            sessionType: plan.sessions[i].sessionType,
          });
        }
        plan.sessions = plan.sessions.slice(0, shiftSlots.length);
      }

      const effectiveK = plan.sessions.length;
      const numWindows = Math.max(1, shiftSlots.length - effectiveK + 1);
      const rawWindows: number[] = [];
      for (let i = 0; i < numWindows; i++) {
        rawWindows.push(i);
      }
      const rotateOffset =
        (plan.semester + hashString(plan.cohortKey) + attempt) %
        numWindows;
      const rotated = [
        ...rawWindows.slice(rotateOffset),
        ...rawWindows.slice(0, rotateOffset),
      ];
      const windowIndices = rotated.sort((wA, wB) => {
        let maxA = 0;
        let sumA = 0;
        let maxB = 0;
        let sumB = 0;
        for (let off = 0; off < effectiveK; off++) {
          const loadA = roomBusy.get(`${plan.day}|${shiftSlots[wA + off]}`)?.size || 0;
          const loadB = roomBusy.get(`${plan.day}|${shiftSlots[wB + off]}`)?.size || 0;
          if (loadA > maxA) maxA = loadA;
          if (loadB > maxB) maxB = loadB;
          sumA += loadA;
          sumB += loadB;
        }
        if (maxA !== maxB) return maxA - maxB;
        return sumA - sumB;
      });

      let placedAssignment: Array<{
        slotIndex: number;
        subject: Subject;
        sessionType: SessionType;
        roomId: string;
      }> | null = null;

      for (const startOffset of windowIndices) {
        const usedSessionIndices = new Set<number>();
        const currentAlloc: Array<{
          slotIndex: number;
          subject: Subject;
          sessionType: SessionType;
          roomId: string;
        }> = [];

        const sessionList = [...plan.sessions].sort(
          (a, b) =>
            Number(b.sessionType === 'Lab') - Number(a.sessionType === 'Lab') ||
            (b.subject.enrolledStudents ?? 45) - (a.subject.enrolledStudents ?? 45)
        );

        const assignSlot = (offset: number): boolean => {
          if (offset === effectiveK) return true;
          const slotIndex = shiftSlots[startOffset + offset];
          const busyKey = `${plan.day}|${slotIndex}`;
          const tBusy = teacherBusy.get(busyKey)!;
          const rBusy = roomBusy.get(busyKey)!;

          for (let idx = 0; idx < sessionList.length; idx++) {
            if (usedSessionIndices.has(idx)) continue;
            const planned = sessionList[idx];
            const sub = planned.subject;
            const sessionType = planned.sessionType;
            const teacher = sub.teacherId ? teacherMap.get(sub.teacherId) : undefined;
            const hasTeacher = Boolean(teacher && sub.teacherId && sub.teacherId !== '__TBA__');

            if (hasTeacher) {
              if (!isTeacherAvailableAt(teacher, plan.day, slotIndex, plan.shift, timeSlots)) continue;
              const tLimits = teacherLimitsMap.get(sub.teacherId);
              const maxDay = tLimits?.maxDay ?? teacher?.maxLecturesPerDay ?? 3;
              const maxWeek =
                tLimits?.maxWeek ??
                teacher?.maxLecturesPerWeek ??
                (teacher?.shift === 'Both' ? 16 : 12);
              const tDayKey = `${sub.teacherId}|${plan.day}`;
              const curTCount = teacherDailyCount.get(tDayKey) || 0;
              const curWCount = teacherWeeklyCount.get(sub.teacherId) || 0;

              if (tBusy.has(sub.teacherId)) continue;
              if (curTCount >= maxDay) continue;
              if (curWCount >= maxWeek) continue;

              const candidateRooms = getCandidateRooms(
                sub,
                rooms,
                plan.day,
                sessionType,
                plan.departmentId
              );
              let chosenRoom: Room | null = null;
              for (const room of candidateRooms) {
                if (!rBusy.has(room.id) && doesRoomMatchSubject(room, sub, plan.day, sessionType).ok) {
                  chosenRoom = room;
                  break;
                }
              }
              if (!chosenRoom) continue;

              usedSessionIndices.add(idx);
              tBusy.add(sub.teacherId);
              rBusy.add(chosenRoom.id);
              teacherDailyCount.set(tDayKey, curTCount + 1);
              teacherWeeklyCount.set(sub.teacherId, curWCount + 1);
              currentAlloc.push({ slotIndex, subject: sub, sessionType, roomId: chosenRoom.id });

              if (assignSlot(offset + 1)) {
                return true;
              }

              currentAlloc.pop();
              usedSessionIndices.delete(idx);
              tBusy.delete(sub.teacherId);
              rBusy.delete(chosenRoom.id);
              teacherDailyCount.set(tDayKey, curTCount);
              teacherWeeklyCount.set(sub.teacherId, curWCount);
            } else {
              const candidateRooms = getCandidateRooms(
                sub,
                rooms,
                plan.day,
                sessionType,
                plan.departmentId
              );
              let chosenRoom: Room | null = null;
              for (const room of candidateRooms) {
                if (!rBusy.has(room.id) && doesRoomMatchSubject(room, sub, plan.day, sessionType).ok) {
                  chosenRoom = room;
                  break;
                }
              }
              if (!chosenRoom) continue;

              usedSessionIndices.add(idx);
              rBusy.add(chosenRoom.id);
              currentAlloc.push({ slotIndex, subject: sub, sessionType, roomId: chosenRoom.id });

              if (assignSlot(offset + 1)) {
                return true;
              }

              currentAlloc.pop();
              usedSessionIndices.delete(idx);
              rBusy.delete(chosenRoom.id);
            }
          }

          return false;
        };

        if (assignSlot(0)) {
          placedAssignment = currentAlloc;
          break;
        }
      }

      if (placedAssignment) {
        for (const item of placedAssignment) {
          entries.push(
            makeEntry(
              plan,
              plan.day,
              item.slotIndex,
              item.subject,
              item.sessionType,
              item.roomId
            )
          );
        }
      } else {
        // Do NOT drop all k sessions when one teacher/slot fails — place whatever fits on plan.day
        // and send only the blocked session(s) to the cross-day residual rescue pass.
        const usedDaySlots = new Set<number>();
        const sortedSessions = [...plan.sessions].sort(
          (a, b) =>
            Number(b.sessionType === 'Lab') - Number(a.sessionType === 'Lab') ||
            (b.subject.enrolledStudents ?? 45) - (a.subject.enrolledStudents ?? 45)
        );
        for (const planned of sortedSessions) {
          const sub = planned.subject;
          const sessionType = planned.sessionType;
          const teacher = sub.teacherId ? teacherMap.get(sub.teacherId) : undefined;
          const hasTeacher = Boolean(teacher && sub.teacherId && sub.teacherId !== '__TBA__');
          let placedSingle = false;

          const orderedDaySlots = [...shiftSlots].sort((sA, sB) => {
            const prefA = hasTeacher && teacher?.preferredSlots?.includes(sA) ? 0 : 1;
            const prefB = hasTeacher && teacher?.preferredSlots?.includes(sB) ? 0 : 1;
            return prefA - prefB;
          });

          for (const slotIndex of orderedDaySlots) {
            if (usedDaySlots.has(slotIndex)) continue;
            const busyKey = `${plan.day}|${slotIndex}`;
            const tBusy = teacherBusy.get(busyKey)!;
            const rBusy = roomBusy.get(busyKey)!;

            if (hasTeacher) {
              if (!isTeacherAvailableAt(teacher, plan.day, slotIndex, plan.shift, timeSlots)) continue;
              const tLimits = teacherLimitsMap.get(sub.teacherId);
              const maxDay = tLimits?.maxDay ?? teacher?.maxLecturesPerDay ?? 3;
              const maxWeek =
                tLimits?.maxWeek ??
                teacher?.maxLecturesPerWeek ??
                (teacher?.shift === 'Both' ? 16 : 12);
              const tDayKey = `${sub.teacherId}|${plan.day}`;
              const curTCount = teacherDailyCount.get(tDayKey) || 0;
              const curWCount = teacherWeeklyCount.get(sub.teacherId) || 0;
              if (tBusy.has(sub.teacherId)) continue;
              if (curTCount >= maxDay || curWCount >= maxWeek) continue;

              const candidateRooms = getCandidateRooms(
                sub,
                rooms,
                plan.day,
                sessionType,
                plan.departmentId
              );
              const chosenRoom = candidateRooms.find(
                (r) => !rBusy.has(r.id) && doesRoomMatchSubject(r, sub, plan.day, sessionType).ok
              );
              if (!chosenRoom) continue;

              usedDaySlots.add(slotIndex);
              tBusy.add(sub.teacherId);
              rBusy.add(chosenRoom.id);
              teacherDailyCount.set(tDayKey, curTCount + 1);
              teacherWeeklyCount.set(sub.teacherId, curWCount + 1);
              entries.push(makeEntry(plan, plan.day, slotIndex, sub, sessionType, chosenRoom.id));
              placedSingle = true;
              break;
            } else {
              const candidateRooms = getCandidateRooms(
                sub,
                rooms,
                plan.day,
                sessionType,
                plan.departmentId
              );
              const chosenRoom = candidateRooms.find(
                (r) => !rBusy.has(r.id) && doesRoomMatchSubject(r, sub, plan.day, sessionType).ok
              );
              if (!chosenRoom) continue;

              usedDaySlots.add(slotIndex);
              rBusy.add(chosenRoom.id);
              entries.push(makeEntry(plan, plan.day, slotIndex, sub, sessionType, chosenRoom.id));
              placedSingle = true;
              break;
            }
          }

          if (!placedSingle) {
            residualSessions.push({ plan, subject: sub, sessionType });
          }
        }
      }
    }

    // Pass 2: Residual Rescue Pass — place any individually unplaced sessions across any open day/slot
    // of that cohort, ensuring Compulsory & Inter-Departmental courses (e.g. Fahm-e-Quran, Statistics,
    // System & Network Admin) are never silently dropped when one day bucket had contention.
    let unscheduled = 0;
    if (residualSessions.length > 0) {
      const cohortSlotBusy = new Set<string>();
      const cohortDaySlotList = new Map<string, number[]>();
      const cohortSubjectOnDay = new Set<string>();

      for (const e of entries) {
        const subRef = subjects.find((s) => s.id === e.subjectId);
        const sec = (e.section || subRef?.section || 'A').trim() || 'A';
        const cKey = getCohortKey({
          departmentId: e.departmentId,
          classId: e.classId,
          sectionId: e.sectionId,
          semester: e.semester,
          section: sec,
          shift: e.shift,
        });
        cohortSlotBusy.add(`${cKey}|${e.day}|${e.slotIndex}`);
        const cdKey = `${cKey}|${e.day}`;
        const list = cohortDaySlotList.get(cdKey) || [];
        list.push(e.slotIndex);
        cohortDaySlotList.set(cdKey, list);
        cohortSubjectOnDay.add(`${cKey}|${e.day}|${e.subjectId}`);
      }

      for (const res of residualSessions) {
        const { plan, subject: sub, sessionType } = res;
        const shiftSlots = plan.shift === 'Morning' ? morningSlots : eveningSlots;
        const teacher = sub.teacherId ? teacherMap.get(sub.teacherId) : undefined;
        const hasTeacher = Boolean(teacher && sub.teacherId && sub.teacherId !== '__TBA__');

        let rescued = false;
        // Stage 0: lab-adjusted caps; Stage 1: +1 daily / +4 weekly slack;
        // Stage 2: emergency rescue (ignore weekly/daily cap if teacher & room are clash-free, especially for Lab subjects)
        for (const rescueStage of [0, 1, 2] as const) {
          if (rescued) break;
          const relaxCaps = rescueStage >= 1;

          // Score candidate (day, slotIndex) pairs: prefer days without same subject and adjacent to existing cohort classes (0 gaps)
          const candidates: Array<{ day: DayOfWeek; slotIndex: number; score: number }> = [];
          for (const day of DAYS) {
            const existingSlots = cohortDaySlotList.get(`${plan.cohortKey}|${day}`) || [];
            const hasSameSub = cohortSubjectOnDay.has(`${plan.cohortKey}|${day}|${sub.id}`) ? 1 : 0;
            const nonPreferredDayPenalty =
              hasTeacher &&
              teacher?.preferredDays &&
              teacher.preferredDays.length > 0 &&
              !teacher.preferredDays.includes(day)
                ? 4
                : 0;
            for (const slotIndex of shiftSlots) {
              if (isFridayJummahBlockedSlot(day, slotIndex, timeSlots)) continue;
              if (cohortSlotBusy.has(`${plan.cohortKey}|${day}|${slotIndex}`)) continue;
              const adjacentBonus =
                existingSlots.length === 0 ||
                existingSlots.some((s) => Math.abs(s - slotIndex) === 1)
                  ? 0
                  : 1;
              const nonPreferredSlotPenalty =
                hasTeacher &&
                teacher?.preferredSlots &&
                teacher.preferredSlots.length > 0 &&
                !teacher.preferredSlots.includes(slotIndex)
                  ? 2
                  : 0;
              candidates.push({
                day,
                slotIndex,
                score:
                  hasSameSub * 100 +
                  adjacentBonus * 10 +
                  nonPreferredDayPenalty +
                  nonPreferredSlotPenalty +
                  existingSlots.length,
              });
            }
          }
          candidates.sort((a, b) => a.score - b.score);

          for (const cand of candidates) {
            const busyKey = `${cand.day}|${cand.slotIndex}`;
            const tBusy = teacherBusy.get(busyKey)!;
            const rBusy = roomBusy.get(busyKey)!;

            if (hasTeacher) {
              if (!isTeacherAvailableAt(teacher, cand.day, cand.slotIndex, plan.shift, timeSlots)) continue;
              const tLimits = teacherLimitsMap.get(sub.teacherId);
              const baseDay = tLimits?.maxDay ?? teacher?.maxLecturesPerDay ?? 3;
              const baseWeek =
                tLimits?.maxWeek ??
                teacher?.maxLecturesPerWeek ??
                (teacher?.shift === 'Both' ? 16 : 12);
              const maxDay =
                rescueStage === 0
                  ? baseDay
                  : rescueStage === 1
                  ? baseDay + 1
                  : shiftSlots.length;
              const hasExplicitCreditLimit =
                teacher?.maxCreditHoursPerSemester !== undefined &&
                teacher.maxCreditHoursPerSemester > 0;
              const maxWeek = hasExplicitCreditLimit
                ? baseWeek
                : rescueStage === 0
                ? baseWeek
                : rescueStage === 1
                ? baseWeek + 4
                : Number.MAX_SAFE_INTEGER;
              const tDayKey = `${sub.teacherId}|${cand.day}`;
              const curTCount = teacherDailyCount.get(tDayKey) || 0;
              const curWCount = teacherWeeklyCount.get(sub.teacherId) || 0;
              if (tBusy.has(sub.teacherId)) continue;
              if (curTCount >= maxDay || curWCount >= maxWeek) continue;

              const candidateRooms = getCandidateRooms(
                sub,
                rooms,
                cand.day,
                sessionType,
                plan.departmentId
              );
              let chosenRoom = candidateRooms.find(
                (r) => !rBusy.has(r.id) && doesRoomMatchSubject(r, sub, cand.day, sessionType).ok
              );
              if (!chosenRoom && (rescueStage === 2 || (relaxCaps && sessionType === 'Lab'))) {
                const strictMatchesAny = rooms.some(
                  (r) => doesRoomMatchSubject(r, sub, cand.day, sessionType).ok
                );
                if (!strictMatchesAny) {
                  chosenRoom = candidateRooms.find(
                    (r) =>
                      !rBusy.has(r.id) &&
                      doesRoomMatchSubject(r, sub, cand.day, sessionType, true).ok
                  );
                }
              }
              if (!chosenRoom) continue;

              tBusy.add(sub.teacherId);
              rBusy.add(chosenRoom.id);
              teacherDailyCount.set(tDayKey, curTCount + 1);
              teacherWeeklyCount.set(sub.teacherId, curWCount + 1);
              cohortSlotBusy.add(`${plan.cohortKey}|${cand.day}|${cand.slotIndex}`);
              cohortSubjectOnDay.add(`${plan.cohortKey}|${cand.day}|${sub.id}`);
              const list = cohortDaySlotList.get(`${plan.cohortKey}|${cand.day}`) || [];
              list.push(cand.slotIndex);
              cohortDaySlotList.set(`${plan.cohortKey}|${cand.day}`, list);
              entries.push(
                makeEntry(plan, cand.day, cand.slotIndex, sub, sessionType, chosenRoom.id)
              );
              rescued = true;
              break;
            } else {
              const candidateRooms = getCandidateRooms(
                sub,
                rooms,
                cand.day,
                sessionType,
                plan.departmentId
              );
              let chosenRoom = candidateRooms.find(
                (r) => !rBusy.has(r.id) && doesRoomMatchSubject(r, sub, cand.day, sessionType).ok
              );
              if (!chosenRoom && (rescueStage === 2 || (relaxCaps && sessionType === 'Lab'))) {
                const strictMatchesAny = rooms.some(
                  (r) => doesRoomMatchSubject(r, sub, cand.day, sessionType).ok
                );
                if (!strictMatchesAny) {
                  chosenRoom = candidateRooms.find(
                    (r) =>
                      !rBusy.has(r.id) &&
                      doesRoomMatchSubject(r, sub, cand.day, sessionType, true).ok
                  );
                }
              }
              if (!chosenRoom) continue;

              rBusy.add(chosenRoom.id);
              cohortSlotBusy.add(`${plan.cohortKey}|${cand.day}|${cand.slotIndex}`);
              cohortSubjectOnDay.add(`${plan.cohortKey}|${cand.day}|${sub.id}`);
              const list = cohortDaySlotList.get(`${plan.cohortKey}|${cand.day}`) || [];
              list.push(cand.slotIndex);
              cohortDaySlotList.set(`${plan.cohortKey}|${cand.day}`, list);
              entries.push(
                makeEntry(plan, cand.day, cand.slotIndex, sub, sessionType, chosenRoom.id)
              );
              rescued = true;
              break;
            }
          }
        }

        if (!rescued) {
          unscheduled += 1;
        }
      }
    }

    // Diagnose any missing or partially scheduled subjects (Theory or Lab) across scoped departments
    const unscheduledSubjects: UnscheduledSubjectWarning[] = [];
    const scheduledCountByDeptSubject = new Map<string, number>();
    const scheduledLabCountByDeptSubject = new Map<string, number>();
    for (const e of entries) {
      const k = `${e.departmentId}|${e.subjectId}`;
      scheduledCountByDeptSubject.set(k, (scheduledCountByDeptSubject.get(k) || 0) + 1);
      if (e.sessionType === 'Lab') {
        scheduledLabCountByDeptSubject.set(k, (scheduledLabCountByDeptSubject.get(k) || 0) + 1);
      }
    }

    const operationalLabs = rooms.filter((r) => r.isOperational !== false && r.type !== 'Lecture Hall');
    const maxOperationalLabCap = operationalLabs.reduce((m, r) => Math.max(m, r.capacity), 0);

    // Pre-index occupied slots per cohort & operational lecture halls ONCE (O(N) instead of O(subjects * entries))
    const occupiedSlotsByCohort = new Map<string, Set<string>>();
    for (const e of entries) {
      const ck = getCohortKey({
        departmentId: e.departmentId,
        classId: e.classId,
        sectionId: e.sectionId,
        semester: e.semester,
        section: e.section || 'A',
        shift: e.shift,
      });
      let slotSet = occupiedSlotsByCohort.get(ck);
      if (!slotSet) {
        slotSet = new Set<string>();
        occupiedSlotsByCohort.set(ck, slotSet);
      }
      slotSet.add(`${e.day}|${e.slotIndex}`);
    }
    const lectureHalls = rooms.filter((r) => r.isOperational !== false && r.type === 'Lecture Hall');

    for (const dept of departments) {
      const deptSubs = subjects.filter((s) => isSubjectAssignedToDepartment(s, dept.id));
      for (const sub of deptSubs) {
        if (isBreakLikeSubject(sub)) continue;
        const expected = Math.max(1, sub.lecturesPerWeek || 1);
        const expectedLabs = sub.isLab
          ? Math.max(0, Math.min(expected, Math.round(sub.labHoursPerWeek ?? expected)))
          : 0;
        const scheduled = scheduledCountByDeptSubject.get(`${dept.id}|${sub.id}`) || 0;
        const scheduledLabs = scheduledLabCountByDeptSubject.get(`${dept.id}|${sub.id}`) || 0;
        if (scheduled >= expected && scheduledLabs >= expectedLabs) continue;

        const teacher = sub.teacherId ? teacherMap.get(sub.teacherId) : undefined;
        const enrolled = sub.enrolledStudents ?? (sub.isLab ? 30 : 45);
        const normSubShift: ShiftType =
          String(sub.shift || 'Morning').trim().toLowerCase() === 'evening' ? 'Evening' : 'Morning';
        const cohortSlotsInShift = normSubShift === 'Morning' ? morningSlots : eveningSlots;
        const cohortKeyStr = getCohortKey({
          departmentId: dept.id,
          classId: sub.departmentId === dept.id ? sub.classId : undefined,
          sectionId: sub.departmentId === dept.id ? sub.sectionId : undefined,
          semester: sub.semester,
          section: (sub.section || 'A').trim().toUpperCase() || 'A',
          shift: normSubShift,
        });
        const occupiedCohortSlots = occupiedSlotsByCohort.get(cohortKeyStr);
        const hasOpenSlotWithFreeLectureHall = DAYS.some((d) =>
          cohortSlotsInShift.some((si) => {
            if (isFridayJummahBlockedSlot(d, si, timeSlots)) return false;
            if (occupiedCohortSlots?.has(`${d}|${si}`)) return false;
            const rBusy = roomBusy.get(`${d}|${si}`);
            return lectureHalls.some((lh) => !rBusy?.has(lh.id));
          })
        );

        let reason = 'No clash-free slot available in this shift.';
        if (sub.teacherId && sub.teacherId !== '__TBA__' && !teacher) {
          reason = `Assigned teacher ID (${sub.teacherId}) not found in faculty directory.`;
        } else if (teacher && !isTeacherEligibleForShift(teacher, sub.shift)) {
          reason = `Teacher ${teacher.name} is assigned to ${teacher.shift} shift only (cannot teach ${sub.shift}).`;
        } else if (sub.isLab && operationalLabs.length === 0) {
          reason = 'No operational Lab room available.';
        } else if (sub.isLab && scheduledLabs < expectedLabs && enrolled > maxOperationalLabCap) {
          reason = `Enrolled count (${enrolled}) exceeds largest Lab capacity (${maxOperationalLabCap}).`;
        } else if (!sub.isLab && lectureHalls.length === 0) {
          reason = 'No operational Lecture Hall available.';
        } else if (!sub.isLab && !hasOpenSlotWithFreeLectureHall) {
          reason = `All Lecture Halls are occupied during this cohort's open ${sub.shift} slots.`;
        } else if (teacher) {
          reason = `Teacher ${teacher.name} clashed with another class across all open ${sub.shift} slots.`;
        }

        unscheduledSubjects.push({
          subjectId: sub.id,
          code: sub.code,
          name: sub.name,
          departmentId: dept.id,
          parentDepartmentId: sub.parentDepartmentId || sub.departmentId,
          semester: sub.semester,
          shift: sub.shift,
          section: (sub.section || 'A').trim() || 'A',
          teacherId: sub.teacherId || '',
          expectedSessions: expected,
          scheduledSessions: scheduled,
          reason,
        });
      }
    }

    const report = verifyTimetable({
      timetable: entries,
      teachers,
      rooms,
      subjects,
      timeSlots,
      unscheduledSessions: unscheduled,
      unscheduledSubjects,
    });

    if (
      bestReport === null ||
      (report.isValid && !bestReport.isValid) ||
      report.unscheduledSessions < bestReport.unscheduledSessions ||
      (report.unscheduledSessions === bestReport.unscheduledSessions &&
        (report.conflicts?.length || 0) < (bestReport.conflicts?.length || 0))
    ) {
      bestEntries = entries;
      bestReport = report;
    }

    if (report.isValid && report.unscheduledSessions === 0) {
      break;
    }
    if (report.unscheduledSessions >= prevBestUnscheduled) {
      stagnantAttempts++;
      if (stagnantAttempts >= 2) break;
    } else {
      prevBestUnscheduled = report.unscheduledSessions;
      stagnantAttempts = 0;
    }
  }

  if (bestReport && bestReport.unscheduledSubjects && bestReport.unscheduledSubjects.length > 0) {
    const first = bestReport.unscheduledSubjects[0];
    console.warn(
      `[CampusGrid Scheduler] ${bestReport.unscheduledSubjects.length} subject(s) partially/unscheduled (first: ${first.code} — ${first.reason}).`
    );
  }

  return {
    timetable: bestEntries,
    verification:
      bestReport ??
      verifyTimetable({
        timetable: bestEntries,
        teachers,
        rooms,
        subjects,
        timeSlots,
        unscheduledSessions: 0,
        unscheduledSubjects: [],
      }),
  };
}

export function verifyTimetable(params: {
  timetable: TimetableEntry[];
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  timeSlots?: TimeSlot[];
  unscheduledSessions?: number;
  unscheduledSubjects?: UnscheduledSubjectWarning[];
}): VerificationReport {
  const {
    timetable,
    teachers,
    rooms,
    subjects,
    timeSlots = TIME_SLOTS,
    unscheduledSessions = 0,
    unscheduledSubjects = [],
  } = params;
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const slotMap = new Map(timeSlots.map((s) => [s.index, s]));

  const teacherSlotEntries = new Map<string, TimetableEntry[]>();
  const studentSlotEntries = new Map<string, TimetableEntry[]>();
  const roomSlotEntries = new Map<string, TimetableEntry[]>();

  let teacherClashes = 0;
  let studentClashes = 0;
  let roomClashes = 0;
  let capacityMismatches = 0;
  let labMismatches = 0;
  let labEquipmentMismatches = 0;
  let shiftMismatches = 0;
  let availabilityViolations = 0;
  let morningSessions = 0;
  let eveningSessions = 0;
  let labSessions = 0;

  const teacherDailyCounts = new Map<string, number>();
  const teacherWeeklyCounts = new Map<string, number>();
  const cohortDaySlots = new Map<string, TimetableEntry[]>();
  const conflicts: ScheduleConflict[] = [];

  const pushConflict = (c: ScheduleConflict) => {
    if (conflicts.length < 35) {
      conflicts.push(c);
    }
  };

  for (const entry of timetable) {
    const subForCohort = subjectMap.get(entry.subjectId);
    if (isBreakLikeSubject(subForCohort)) continue;
    const sameDeptCohort = subForCohort?.departmentId === entry.departmentId;
    const cohortKey = getCohortKey({
      departmentId: entry.departmentId,
      classId: entry.classId || (sameDeptCohort ? subForCohort?.classId : undefined),
      sectionId: entry.sectionId || (sameDeptCohort ? subForCohort?.sectionId : undefined),
      semester: entry.semester,
      section: entry.section || subForCohort?.section || 'A',
      shift: entry.shift,
    });

    const hasTeacher = Boolean(entry.teacherId && entry.teacherId !== '__TBA__');
    if (hasTeacher) {
      const tKey = `${entry.teacherId}|${entry.day}|${entry.slotIndex}`;
      const tList = teacherSlotEntries.get(tKey) || [];
      tList.push(entry);
      teacherSlotEntries.set(tKey, tList);
    }

    const sKey = `${cohortKey}|${entry.day}|${entry.slotIndex}`;
    const sList = studentSlotEntries.get(sKey) || [];
    sList.push(entry);
    studentSlotEntries.set(sKey, sList);

    const rKey = `${entry.roomId}|${entry.day}|${entry.slotIndex}`;
    const rList = roomSlotEntries.get(rKey) || [];
    rList.push(entry);
    roomSlotEntries.set(rKey, rList);

    if (hasTeacher) {
      const tDayKey = `${entry.teacherId}|${entry.day}`;
      teacherDailyCounts.set(tDayKey, (teacherDailyCounts.get(tDayKey) || 0) + 1);
      teacherWeeklyCounts.set(entry.teacherId, (teacherWeeklyCounts.get(entry.teacherId) || 0) + 1);
    }

    const sub = subjectMap.get(entry.subjectId);
    const room = roomMap.get(entry.roomId);
    const slot = slotMap.get(entry.slotIndex);
    const teacher = hasTeacher ? teacherMap.get(entry.teacherId) : undefined;

    if (entry.shift === 'Morning') morningSessions++;
    else eveningSessions++;

    const isLabSession = isEntryLabSession(entry, sub);
    if (isLabSession) {
      labSessions++;
      if (!room || room.type === 'Lecture Hall') {
        labMismatches++;
        pushConflict({
          id: `conf-lab-${entry.id}`,
          category: 'lab_equipment',
          title: `Lab Type Mismatch: ${sub?.code || entry.subjectId}`,
          description: `${sub?.name || 'Subject'} Lab session is scheduled in ${room?.code || 'an unknown room'} (${room?.type || 'None'}).`,
          entryId: entry.id,
        });
      }
    }

    if (room && sub) {
      const enrolled = sub.enrolledStudents ?? (isLabSession ? 30 : 45);
      if (room.capacity < enrolled) {
        capacityMismatches++;
        pushConflict({
          id: `conf-cap-${entry.id}`,
          category: 'capacity_mismatch',
          title: `Capacity Overflow: ${room.code} (${room.capacity} < ${enrolled})`,
          description: `${sub.code} (${sub.name}) has ${enrolled} students but ${room.name} seats ${room.capacity}.`,
          entryId: entry.id,
        });
      }

      if (room.isOperational === false || room.unavailableDays?.includes(entry.day)) {
        labEquipmentMismatches++;
        pushConflict({
          id: `conf-roomavail-${entry.id}`,
          category: 'lab_equipment',
          title: `${room.code} Unavailable on ${entry.day}`,
          description: `${room.name} is marked unavailable / under maintenance for ${sub.code}.`,
          entryId: entry.id,
        });
      } else if (isLabSession && sub.requiredEquipment?.trim()) {
        const req = sub.requiredEquipment.trim().toLowerCase();
        const hasEquip = (room.equipment ?? []).some((eq) => eq.toLowerCase().includes(req));
        if (!hasEquip) {
          labEquipmentMismatches++;
          pushConflict({
            id: `conf-equip-${entry.id}`,
            category: 'lab_equipment',
            title: `Missing Equipment in ${room.code}`,
            description: `${sub.code} requires "${sub.requiredEquipment}" which is missing in ${room.name}.`,
            entryId: entry.id,
          });
        }
      }
    }

    if (!slot || slot.shift !== entry.shift) {
      shiftMismatches++;
    } else if (teacher) {
      if (!entry.isSubstitute && !isTeacherEligibleForShift(teacher, entry.shift)) {
        shiftMismatches++;
      }
      if (
        teacher.unavailableDays?.includes(entry.day) ||
        teacher.unavailableSlots?.includes(entry.slotIndex)
      ) {
        availabilityViolations++;
        pushConflict({
          id: `conf-avail-${entry.id}`,
          category: 'teacher_unavailable',
          title: `Teacher Unavailable: ${teacher.name}`,
          description: `${teacher.name} is marked unavailable on ${entry.day} at ${slot?.label || ''} (${sub?.code || ''}).`,
          entryId: entry.id,
          teacherId: teacher.id,
        });
      }
    }

    const cKey = `${cohortKey}|${entry.day}`;
    const list = cohortDaySlots.get(cKey) || [];
    list.push(entry);
    cohortDaySlots.set(cKey, list);
  }

  for (const list of teacherSlotEntries.values()) {
    if (list.length > 1) {
      teacherClashes += list.length - 1;
      const first = list[0];
      const teacher = teacherMap.get(first.teacherId);
      const slot = slotMap.get(first.slotIndex);
      pushConflict({
        id: `conf-tclash-${first.id}`,
        category: 'teacher_clash',
        title: `Teacher Time Clash: ${teacher?.name || first.teacherId}`,
        description: `${list.length} concurrent classes on ${first.day} (${slot?.label || ''}).`,
        entryId: list[1].id,
        teacherId: first.teacherId,
      });
    }
  }

  for (const list of studentSlotEntries.values()) {
    if (list.length > 1) {
      studentClashes += list.length - 1;
      const first = list[0];
      const slot = slotMap.get(first.slotIndex);
      pushConflict({
        id: `conf-sclash-${first.id}`,
        category: 'student_clash',
        title: `Student Class Clash: Sem ${first.semester} Sec ${first.section || 'A'}`,
        description: `${list.length} subjects overlap on ${first.day} (${slot?.label || ''}).`,
        entryId: list[1].id,
      });
    }
  }

  for (const list of roomSlotEntries.values()) {
    if (list.length > 1) {
      roomClashes += list.length - 1;
      const first = list[0];
      const room = roomMap.get(first.roomId);
      const slot = slotMap.get(first.slotIndex);
      pushConflict({
        id: `conf-rclash-${first.id}`,
        category: 'room_clash',
        title: `Classroom Double Booked: ${room?.code || first.roomId}`,
        description: `${list.length} classes assigned to ${room?.name || 'room'} on ${first.day} (${slot?.label || ''}).`,
        entryId: list[1].id,
      });
    }
  }

  const teacherLimitsMap = new Map(
    teachers.map((t) => [t.id, getEffectiveTeacherLimits(t, subjects, timetable)])
  );

  let dailyLimitViolations = 0;
  for (const [key, count] of teacherDailyCounts.entries()) {
    const teacherId = key.split('|')[0];
    const limit =
      teacherLimitsMap.get(teacherId)?.maxDay ??
      teacherMap.get(teacherId)?.maxLecturesPerDay ??
      3;
    if (count > limit) {
      dailyLimitViolations += count - limit;
    }
  }

  let workloadImbalanceCount = 0;
  let totalWeeklyLoad = 0;
  let minTeacherWeeklyLoad = teachers.length > 0 ? Infinity : 0;
  let maxTeacherWeeklyLoad = 0;

  for (const teacher of teachers) {
    const load = teacherWeeklyCounts.get(teacher.id) || 0;
    totalWeeklyLoad += load;
    if (load < minTeacherWeeklyLoad) minTeacherWeeklyLoad = load;
    if (load > maxTeacherWeeklyLoad) maxTeacherWeeklyLoad = load;
    const weeklyCap =
      teacherLimitsMap.get(teacher.id)?.maxWeek ??
      teacher.maxLecturesPerWeek ??
      (teacher.shift === 'Both' ? 16 : 12);
    if (load > weeklyCap) {
      workloadImbalanceCount++;
      const sampleEntry = timetable.find((e) => e.teacherId === teacher.id);
      pushConflict({
        id: `conf-load-${teacher.id}`,
        category: 'workload_imbalance',
        title: `Teacher Overload: ${teacher.name}`,
        description: `Assigned ${load} hrs/week (limit: ${weeklyCap} hrs/week).`,
        teacherId: teacher.id,
        entryId: sampleEntry?.id,
      });
    }
  }
  if (minTeacherWeeklyLoad === Infinity) minTeacherWeeklyLoad = 0;
  const avgTeacherWeeklyLoad =
    teachers.length > 0 ? Math.round((totalWeeklyLoad / teachers.length) * 10) / 10 : 0;

  let freeGaps = 0;
  for (const entriesInDay of cohortDaySlots.values()) {
    if (entriesInDay.length <= 1) continue;
    const sorted = [...entriesInDay].sort((a, b) => a.slotIndex - b.slotIndex);
    for (let i = 1; i < sorted.length; i++) {
      let gap = 0;
      for (let sIdx = sorted[i - 1].slotIndex + 1; sIdx < sorted[i].slotIndex; sIdx++) {
        if (sorted[i].day === 'Friday' && isFridayJummahBlockedSlot('Friday', sIdx, timeSlots)) {
          continue;
        }
        gap++;
      }
      if (gap > 0) {
        freeGaps += gap;
        pushConflict({
          id: `conf-gap-${sorted[i].id}`,
          category: 'free_gap',
          title: `Student Free Gap: Sem ${sorted[i].semester} Sec ${sorted[i].section || 'A'}`,
          description: `${gap} empty hour(s) between classes on ${sorted[i].day} (${sorted[i].shift} Shift).`,
          entryId: sorted[i].id,
        });
      }
    }
  }

  for (const conflict of conflicts) {
    if (conflict.entryId) {
      const targetEntry = timetable.find((e) => e.id === conflict.entryId);
      if (targetEntry) {
        conflict.suggestions = findAlternativeSlotsForEntry({
          entry: targetEntry,
          timetable,
          teachers,
          rooms,
          subjects,
          timeSlots,
          limit: 3,
        });
      }
    }
  }

  const isValid =
    teacherClashes === 0 &&
    studentClashes === 0 &&
    roomClashes === 0 &&
    capacityMismatches === 0 &&
    freeGaps === 0 &&
    labMismatches === 0 &&
    labEquipmentMismatches === 0 &&
    shiftMismatches === 0 &&
    availabilityViolations === 0 &&
    dailyLimitViolations === 0 &&
    workloadImbalanceCount === 0 &&
    unscheduledSessions === 0;

  return {
    isValid,
    teacherClashes,
    studentClashes,
    roomClashes,
    capacityMismatches,
    freeGaps,
    labMismatches,
    labEquipmentMismatches,
    shiftMismatches,
    availabilityViolations,
    dailyLimitViolations,
    workloadImbalanceCount,
    avgTeacherWeeklyLoad,
    minTeacherWeeklyLoad,
    maxTeacherWeeklyLoad,
    totalScheduledSessions: timetable.length,
    morningSessions,
    eveningSessions,
    labSessions,
    unscheduledSessions,
    unscheduledSubjects,
    conflicts,
    generatedAt: new Date().toISOString(),
  };
}

export interface IdleRoomsSnapshot {
  day: DayOfWeek;
  slotIndex: number;
  shift: ShiftType;
  totalOperationalRooms: number;
  occupiedRooms: Room[];
  idleRooms: Room[];
  estimatedAcUnitsSaved: number;
  energyUtilizationPercent: number;
}

export function computeIdleRoomsSnapshot(params: {
  rooms: Room[];
  timetable: TimetableEntry[];
  day: DayOfWeek;
  slotIndex: number;
  shift: ShiftType;
  campusId?: string;
}): IdleRoomsSnapshot {
  const { rooms, timetable, day, slotIndex, shift, campusId } = params;
  const scopedRooms = rooms.filter((r) => {
    if (r.isOperational === false) return false;
    if (campusId && campusId !== 'all' && r.campusId && r.campusId !== campusId) return false;
    return true;
  });

  const busyRoomIds = new Set(
    timetable
      .filter((e) => e.day === day && e.slotIndex === slotIndex)
      .map((e) => e.roomId)
  );

  const occupiedRooms: Room[] = [];
  const idleRooms: Room[] = [];
  for (const room of scopedRooms) {
    if (busyRoomIds.has(room.id)) {
      occupiedRooms.push(room);
    } else {
      idleRooms.push(room);
    }
  }

  idleRooms.sort((a, b) => a.building.localeCompare(b.building) || a.code.localeCompare(b.code));

  const totalOperationalRooms = scopedRooms.length;
  const estimatedAcUnitsSaved = idleRooms.reduce(
    (sum, r) => sum + (r.capacity >= 60 ? 2 : 1),
    0
  );
  const energyUtilizationPercent =
    totalOperationalRooms > 0
      ? Math.round((occupiedRooms.length / totalOperationalRooms) * 100)
      : 0;

  return {
    day,
    slotIndex,
    shift,
    totalOperationalRooms,
    occupiedRooms,
    idleRooms,
    estimatedAcUnitsSaved,
    energyUtilizationPercent,
  };
}
