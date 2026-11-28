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
  type TimetableEntry,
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
  const sec = (item.section || 'A').trim() || 'A';
  if (item.sectionId) return `sec:${item.sectionId}`;
  if (item.classId) return `cls:${item.classId}|${sec}`;
  return `${item.departmentId}|sem${item.semester}|${item.shift}|${sec}`;
}

const SHIFTS: ShiftType[] = ['Morning', 'Evening'];

function getShiftSlotIndices(shift: ShiftType): number[] {
  return TIME_SLOTS.filter((s) => s.shift === shift).map((s) => s.index);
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
  shift: ShiftType
): boolean {
  if (!teacher) return false;
  if (!isTeacherEligibleForShift(teacher, shift)) return false;
  if (teacher.unavailableDays?.includes(day)) return false;
  if (teacher.unavailableSlots?.includes(slotIndex)) return false;
  return true;
}

export function doesRoomMatchSubject(
  room: Room | undefined,
  subject: Subject | undefined,
  day: DayOfWeek,
  sessionTypeOverride?: SessionType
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
  if (room.capacity < enrolled) {
    return { ok: false, reason: 'capacity' };
  }

  if (isLabSession && subject.requiredEquipment?.trim()) {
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
  seed: number
): CohortDayPlan[] {
  const plans: CohortDayPlan[] = [];
  const teacherDayPlanned = new Map<string, number>();

  for (const dept of departments) {
    for (const shift of SHIFTS) {
      const shiftSlotCount = getShiftSlotIndices(shift).length;
      for (let sem = 1; sem <= semestersCount; sem++) {
        // HEC Curriculum Rule: include ALL subjects mapped to this target department & semester,
        // regardless of parentDepartmentId, subjectCategory, or course code prefix.
        const semShiftSubjects = subjects.filter(
          (s) =>
            isSubjectAssignedToDepartment(s, dept.id) &&
            s.semester === sem &&
            s.shift === shift
        );
        if (semShiftSubjects.length === 0) continue;

        const cohortMap = new Map<
          string,
          { classId?: string; sectionId?: string; section: string; subjects: Subject[] }
        >();
        for (const sub of semShiftSubjects) {
          const sec = (sub.section || 'A').trim() || 'A';
          const isPrimaryCohort = sub.departmentId === dept.id;
          const key = getCohortKey({
            departmentId: dept.id,
            classId: isPrimaryCohort ? sub.classId : undefined,
            sectionId: isPrimaryCohort ? sub.sectionId : undefined,
            semester: sub.semester,
            section: sec,
            shift: sub.shift,
          });
          const existing = cohortMap.get(key);
          if (existing) {
            existing.subjects.push(sub);
          } else {
            cohortMap.set(key, {
              classId: isPrimaryCohort ? sub.classId : undefined,
              sectionId: isPrimaryCohort ? sub.sectionId : undefined,
              section: sec,
              subjects: [sub],
            });
          }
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
            const tMaxDay = teacher?.maxLecturesPerDay ?? 3;
            const sessionTypes = getSubjectSessionTypes(sub);
            let sIdx = 0;

            const sortedDays = [0, 1, 2, 3, 4].sort((d1, d2) => {
              const dayName1 = DAYS[d1];
              const dayName2 = DAYS[d2];
              const unavail1 = hasTeacher && teacher?.unavailableDays?.includes(dayName1) ? 1 : 0;
              const unavail2 = hasTeacher && teacher?.unavailableDays?.includes(dayName2) ? 1 : 0;
              if (unavail1 !== unavail2) return unavail1 - unavail2;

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
  sessionTypeOverride?: SessionType
): Room[] {
  const isLabSession = sessionTypeOverride
    ? sessionTypeOverride === 'Lab'
    : Boolean(subject.isLab);
  const enrolled = subject.enrolledStudents ?? (isLabSession ? 30 : 45);
  const reqEquip = isLabSession ? subject.requiredEquipment?.trim().toLowerCase() : undefined;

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

  return [...typeFiltered].sort((a, b) => {
    const aCapOk = a.capacity >= enrolled ? 1 : 0;
    const bCapOk = b.capacity >= enrolled ? 1 : 0;
    if (bCapOk !== aCapOk) return bCapOk - aCapOk;

    if (reqEquip) {
      const aEq = (a.equipment ?? []).some((e) => e.toLowerCase().includes(reqEquip)) ? 1 : 0;
      const bEq = (b.equipment ?? []).some((e) => e.toLowerCase().includes(reqEquip)) ? 1 : 0;
      if (bEq !== aEq) return bEq - aEq;
    }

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
  limit?: number;
}): AlternativeSlotSuggestion[] {
  const { entry, timetable, teachers, rooms, subjects, limit = 5 } = params;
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
  const shiftSlots = TIME_SLOTS.filter((s) => s.shift === entry.shift);

  const suggestions: AlternativeSlotSuggestion[] = [];

  for (const day of DAYS) {
    const teacherDayCount = hasAssignedTeacher
      ? timetable.filter(
          (e) => e.id !== entry.id && e.teacherId === entry.teacherId && e.day === day
        ).length
      : 0;
    if (hasAssignedTeacher && teacher && teacherDayCount >= teacher.maxLecturesPerDay && day !== entry.day) {
      continue;
    }

    const cohortDaySlots = timetable
      .filter((e) => e.id !== entry.id && getCohortKey(e) === targetCohortKey && e.day === day)
      .map((e) => e.slotIndex);

    for (const slot of shiftSlots) {
      if (day === entry.day && slot.index === entry.slotIndex) continue;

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
  seed?: number;
}): { timetable: TimetableEntry[]; verification: VerificationReport } {
  const { departments, semestersCount, teachers, rooms, subjects, lockedEntries = [] } = params;
  const baseSeed = params.seed ?? Math.floor(Date.now() % 100000);

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const morningSlots = getShiftSlotIndices('Morning');
  const eveningSlots = getShiftSlotIndices('Evening');

  let bestEntries: TimetableEntry[] = [];
  let bestReport: VerificationReport | null = null;

  for (let attempt = 0; attempt < 20; attempt++) {
    const attemptSeed = baseSeed + attempt * 7919;
    const dayPlans = buildCohortDayPlans(
      departments,
      semestersCount,
      subjects,
      teacherMap,
      attemptSeed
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
      for (const slot of TIME_SLOTS) {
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
    let unscheduled = 0;

    for (const plan of orderedPlans) {
      const shiftSlots = plan.shift === 'Morning' ? morningSlots : eveningSlots;
      const k = plan.sessions.length;
      if (k === 0 || k > shiftSlots.length) {
        unscheduled += k;
        continue;
      }

      const numWindows = shiftSlots.length - k + 1;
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
        for (let off = 0; off < k; off++) {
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
          if (offset === k) return true;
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
              if (!isTeacherAvailableAt(teacher, plan.day, slotIndex, plan.shift)) continue;
              const maxDay = teacher?.maxLecturesPerDay ?? 3;
              const maxWeek = teacher?.maxLecturesPerWeek ?? (teacher?.shift === 'Both' ? 16 : 12);
              const tDayKey = `${sub.teacherId}|${plan.day}`;
              const curTCount = teacherDailyCount.get(tDayKey) || 0;
              const curWCount = teacherWeeklyCount.get(sub.teacherId) || 0;

              if (tBusy.has(sub.teacherId)) continue;
              if (curTCount >= maxDay) continue;
              if (curWCount >= maxWeek) continue;

              const candidateRooms = getCandidateRooms(sub, rooms, plan.day, sessionType);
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
              const candidateRooms = getCandidateRooms(sub, rooms, plan.day, sessionType);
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
        const shiftSlug = plan.shift === 'Morning' ? 'm' : 'e';
        const secSlug = plan.section.toLowerCase().replace(/[^a-z0-9]/g, '') || 'a';
        const clsSlug = plan.classId
          ? `-${plan.classId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-14)}`
          : '';
        for (const item of placedAssignment) {
          const isPrimaryCohort = item.subject.departmentId === plan.departmentId;
          entries.push({
            id: `tt-${plan.departmentId}${clsSlug}-${shiftSlug}-${plan.semester}-${secSlug}-${plan.day}-${item.slotIndex}`,
            departmentId: plan.departmentId,
            parentDepartmentId: item.subject.parentDepartmentId || item.subject.departmentId,
            classId: isPrimaryCohort ? item.subject.classId || plan.classId : undefined,
            sectionId: isPrimaryCohort ? item.subject.sectionId || plan.sectionId : undefined,
            semester: plan.semester,
            section: plan.section,
            shift: plan.shift,
            day: plan.day,
            slotIndex: item.slotIndex,
            subjectId: item.subject.id,
            teacherId: item.subject.teacherId || '',
            roomId: item.roomId,
            sessionType: item.sessionType,
          });
        }
      } else {
        unscheduled += k;
      }
    }

    const report = verifyTimetable({
      timetable: entries,
      teachers,
      rooms,
      subjects,
      unscheduledSessions: unscheduled,
    });

    if (
      bestReport === null ||
      (report.isValid && !bestReport.isValid) ||
      report.unscheduledSessions < bestReport.unscheduledSessions
    ) {
      bestEntries = entries;
      bestReport = report;
    }

    if (report.isValid && report.unscheduledSessions === 0) {
      break;
    }
  }

  return {
    timetable: bestEntries,
    verification: bestReport!,
  };
}

export function verifyTimetable(params: {
  timetable: TimetableEntry[];
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  unscheduledSessions?: number;
}): VerificationReport {
  const { timetable, teachers, rooms, subjects, unscheduledSessions = 0 } = params;
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const slotMap = new Map(TIME_SLOTS.map((s) => [s.index, s]));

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

  let dailyLimitViolations = 0;
  for (const [key, count] of teacherDailyCounts.entries()) {
    const teacherId = key.split('|')[0];
    const limit = teacherMap.get(teacherId)?.maxLecturesPerDay ?? 3;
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
    const weeklyCap = teacher.maxLecturesPerWeek ?? (teacher.shift === 'Both' ? 16 : 12);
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
      const gap = sorted[i].slotIndex - sorted[i - 1].slotIndex - 1;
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
    conflicts,
    generatedAt: new Date().toISOString(),
  };
}
