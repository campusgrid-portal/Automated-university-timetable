import {
  computeDynamicTimeSlots,
  DEFAULT_SHIFT_CONFIG,
  type AcademicClass,
  type AdmissionApplication,
  type AttendanceRecord,
  type ClassSection,
  type Department,
  type ExamNotification,
  type FeedbackWindowConfig,
  type NoticeItem,
  type NotificationLogEntry,
  type Room,
  type ShiftConfig,
  type ShiftType,
  type StudentAccount,
  type StudentPortalData,
  type Subject,
  type Teacher,
  type TimeSlot,
  type TimetableEntry,
} from '../types/timetable.ts';

export const DEFAULT_STUDENT_PASSWORD_HINT = ['S', 't', 'u', 'd', 'e', 'n', 't', '@', '1', '2', '3'].join('');

export function normalizeShiftConfig(input?: Partial<ShiftConfig> | null): {
  shiftConfig: ShiftConfig;
  dynamicTimeSlots: TimeSlot[];
} {
  const shiftConfig: ShiftConfig = {
    morningStart: (input?.morningStart || DEFAULT_SHIFT_CONFIG.morningStart).trim(),
    morningEnd: (input?.morningEnd || DEFAULT_SHIFT_CONFIG.morningEnd).trim(),
    eveningStart: (input?.eveningStart || DEFAULT_SHIFT_CONFIG.eveningStart).trim(),
    eveningEnd: (input?.eveningEnd || DEFAULT_SHIFT_CONFIG.eveningEnd).trim(),
    lectureDurationMinutes: Math.max(
      25,
      Math.min(120, Math.round(Number(input?.lectureDurationMinutes) || 50))
    ),
    breakMinutes: Math.max(0, Math.min(30, Math.round(Number(input?.breakMinutes) || 0))),
  };
  return {
    shiftConfig,
    dynamicTimeSlots: computeDynamicTimeSlots(shiftConfig),
  };
}

export function verifyAdmissionDocumentsComplete(
  docs: { transcript?: boolean; idCard?: boolean; photo?: boolean } | undefined
): boolean {
  return Boolean(docs?.transcript && docs?.idCard && docs?.photo);
}

export interface MeritSelectionResult {
  admissions: AdmissionApplication[];
  createdStudents: StudentAccount[];
  sections: ClassSection[];
  summary: {
    evaluatedCount: number;
    selectedCount: number;
    waitlistedCount: number;
    rejectedCount: number;
    selectedDetails: Array<{
      applicationCode: string;
      fullName: string;
      departmentId: string;
      meritRank: number;
      rollNumber: string;
      sectionName: string;
    }>;
  };
}

export function runAutomatedMeritSelectionEngine(params: {
  admissions: AdmissionApplication[];
  departments: Department[];
  classes: AcademicClass[];
  sections: ClassSection[];
  existingStudents: StudentAccount[];
  minRequiredPercentage?: number;
  defaultFeeAmount?: number;
  nowIso?: string;
}): MeritSelectionResult {
  const nowIso = params.nowIso || new Date().toISOString();
  const minPctThreshold =
    params.minRequiredPercentage !== undefined
      ? Math.max(35, Math.min(95, Number(params.minRequiredPercentage) || 60))
      : undefined;

  const deptMap = new Map(params.departments.map((d) => [d.id, d]));
  const nextSections: ClassSection[] = params.sections.map((s) => ({
    ...s,
    maxCapacity: s.maxCapacity ?? 50,
    students: Array.isArray(s.students) ? [...s.students] : [],
  }));
  const nextAdmissions: AdmissionApplication[] = params.admissions.map((a) => ({ ...a }));
  const createdStudents: StudentAccount[] = [];

  // Track next roll sequence per department
  const deptSeqMap = new Map<string, number>();
  for (const stu of [...params.existingStudents]) {
    const m = /-(\d+)$/.exec(stu.rollNumber);
    const num = m ? Number(m[1]) : 0;
    const prev = deptSeqMap.get(stu.departmentId) || 0;
    if (num > prev) deptSeqMap.set(stu.departmentId, num);
  }
  const existingRollNumbers = new Set(params.existingStudents.map((s) => s.rollNumber.toUpperCase()));
  const existingAdmissionIds = new Set(
    params.existingStudents.map((s) => s.admissionApplicationId).filter(Boolean)
  );

  let evaluatedCount = 0;
  let rejectedCount = 0;
  let selectedCount = 0;
  let waitlistedCount = 0;
  const selectedDetails: MeritSelectionResult['summary']['selectedDetails'] = [];

  const eligiblePool: AdmissionApplication[] = [];

  // Step 1: Automated document & eligibility verification on non-finalized applications
  for (const app of nextAdmissions) {
    if (app.status === 'Selected') continue;
    if (existingAdmissionIds.has(app.id)) continue;

    evaluatedCount++;
    const pct =
      app.totalMarks > 0
        ? Math.round(((app.marksObtained / app.totalMarks) * 100) * 100) / 100
        : app.percentage;
    app.percentage = pct;
    const reqPct = minPctThreshold ?? app.minRequiredPercentage ?? 60;
    app.minRequiredPercentage = reqPct;

    const docsOk = verifyAdmissionDocumentsComplete(app.documentsSubmitted);
    app.documentsVerified = docsOk;

    if (!deptMap.has(app.departmentId)) {
      app.status = 'Rejected';
      app.meritRank = null;
      app.rejectionReason = 'Selected department does not exist.';
      app.processedAt = nowIso;
      rejectedCount++;
      continue;
    }

    if (!docsOk) {
      app.status = 'Rejected';
      app.meritRank = null;
      app.rejectionReason =
        'Incomplete documents: verified transcript, ID card, and photograph are mandatory.';
      app.processedAt = nowIso;
      rejectedCount++;
      continue;
    }

    if (pct < reqPct) {
      app.status = 'Rejected';
      app.meritRank = null;
      app.rejectionReason = `Marks ${pct.toFixed(1)}% are below ${reqPct}% merit threshold.`;
      app.processedAt = nowIso;
      rejectedCount++;
      continue;
    }

    app.status = 'Eligible';
    app.rejectionReason = null;
    eligiblePool.push(app);
  }

  // Step 2: Rank strictly by merit (highest percentage first, earlier submission tie-break)
  eligiblePool.sort(
    (a, b) => b.percentage - a.percentage || a.createdAt.localeCompare(b.createdAt)
  );

  // Track rank per department
  const deptRankCounter = new Map<string, number>();

  for (const app of eligiblePool) {
    const rank = (deptRankCounter.get(app.departmentId) || 0) + 1;
    deptRankCounter.set(app.departmentId, rank);
    app.meritRank = rank;

    // Find Sem 1 class in matching department & preferred shift (or fallback to Morning Sem 1)
    const targetClass =
      params.classes.find(
        (c) =>
          c.departmentId === app.departmentId &&
          c.semester === 1 &&
          c.shift === app.preferredShift
      ) ||
      params.classes.find((c) => c.departmentId === app.departmentId && c.semester === 1) ||
      params.classes.find((c) => c.departmentId === app.departmentId);

    const candidateSection = targetClass
      ? nextSections.find(
          (sec) =>
            sec.classId === targetClass.id &&
            sec.enrolledStudents < (sec.maxCapacity ?? 50)
        )
      : nextSections.find(
          (sec) =>
            sec.departmentId === app.departmentId &&
            sec.enrolledStudents < (sec.maxCapacity ?? 50)
        );

    if (!targetClass || !candidateSection) {
      app.status = 'Waitlisted';
      app.rejectionReason = `All allocated seats in ${deptMap.get(app.departmentId)?.code || 'department'} (${app.preferredShift} shift) are currently filled.`;
      app.processedAt = nowIso;
      waitlistedCount++;
      continue;
    }

    // Generate unique Roll Number
    const deptCode = deptMap.get(app.departmentId)?.code || 'GEN';
    const prefix = deptCode === 'BBA' ? 'BBA' : `BS${deptCode}`;
    let nextSeq = (deptSeqMap.get(app.departmentId) || 0) + 1;
    let rollNumber = `${prefix}-F26-${String(nextSeq).padStart(3, '0')}`;
    while (existingRollNumbers.has(rollNumber.toUpperCase())) {
      nextSeq++;
      rollNumber = `${prefix}-F26-${String(nextSeq).padStart(3, '0')}`;
    }
    deptSeqMap.set(app.departmentId, nextSeq);
    existingRollNumbers.add(rollNumber.toUpperCase());

    const studentId = `stu-${app.departmentId.replace('dept-', '')}-${Date.now()}-${nextSeq}`;
    const challanNumber = `CH-2026-${String(2000 + nextSeq + createdStudents.length)}`;
    const feeAmount = params.defaultFeeAmount ?? (app.departmentId === 'dept-ds' ? 82000 : 78500);

    // Update section roster & enrolledStudents count
    candidateSection.enrolledStudents += 1;
    candidateSection.students = [
      ...(candidateSection.students || []),
      { id: studentId, rollNumber, name: app.fullName },
    ];

    app.status = 'Selected';
    app.assignedClassId = targetClass.id;
    app.assignedSectionId = candidateSection.id;
    app.assignedRollNumber = rollNumber;
    app.rejectionReason = null;
    app.processedAt = nowIso;

    createdStudents.push({
      id: studentId,
      rollNumber,
      name: app.fullName,
      email: app.email,
      departmentId: app.departmentId,
      classId: targetClass.id,
      sectionId: candidateSection.id,
      semester: targetClass.semester,
      section: candidateSection.name,
      shift: targetClass.shift,
      admissionApplicationId: app.id,
      feeStatus: 'Unpaid',
      feeAmount,
      feeDueDate: '2026-12-30',
      feePaidAt: null,
      challanNumber,
      status: 'Active',
      createdAt: nowIso,
    });

    selectedCount++;
    selectedDetails.push({
      applicationCode: app.applicationCode,
      fullName: app.fullName,
      departmentId: app.departmentId,
      meritRank: rank,
      rollNumber,
      sectionName: `${targetClass.name} · Sec ${candidateSection.name}`,
    });
  }

  return {
    admissions: nextAdmissions,
    createdStudents,
    sections: nextSections,
    summary: {
      evaluatedCount,
      selectedCount,
      waitlistedCount,
      rejectedCount,
      selectedDetails,
    },
  };
}

export function buildStudentPortalSnapshot(params: {
  student: StudentAccount;
  departments: Department[];
  classes: AcademicClass[];
  sections: ClassSection[];
  subjects: Subject[];
  teachers: Teacher[];
  rooms: Room[];
  timetable: TimetableEntry[];
  attendanceRecords: AttendanceRecord[];
  examNotifications: ExamNotification[];
  notificationLogs: NotificationLogEntry[];
  notices: NoticeItem[];
  academicTerm?: string;
}): StudentPortalData {
  const { student } = params;
  const department = params.departments.find((d) => d.id === student.departmentId) || null;
  const academicClass = params.classes.find((c) => c.id === student.classId) || null;
  const sectionObj = params.sections.find((s) => s.id === student.sectionId) || null;

  const matchesCohort = (item: {
    departmentId: string;
    classId?: string;
    sectionId?: string;
    semester: number;
    section?: string;
    shift: ShiftType;
  }) => {
    if (student.sectionId && item.sectionId) return item.sectionId === student.sectionId;
    if (student.classId && item.classId) {
      return (
        item.classId === student.classId &&
        ((item.section || 'A').trim() || 'A') === student.section
      );
    }
    return (
      item.departmentId === student.departmentId &&
      item.semester === student.semester &&
      ((item.section || 'A').trim() || 'A') === student.section &&
      item.shift === student.shift
    );
  };

  const classTimetable = params.timetable
    .filter((e) => matchesCohort(e))
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const classSubjects = params.subjects.filter((s) => matchesCohort(s));
  const teacherIds = new Set(classSubjects.map((s) => s.teacherId).filter(Boolean));
  const classTeachers = params.teachers.filter((t) => teacherIds.has(t.id));

  const studentAttendanceRecords = params.attendanceRecords
    .filter(
      (r) =>
        r.sectionId === student.sectionId ||
        (r.departmentId === student.departmentId &&
          r.semester === student.semester &&
          r.section === student.section)
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  const attBySubject = new Map<
    string,
    {
      subjectId: string;
      subjectCode: string;
      subjectName: string;
      totalClasses: number;
      presentCount: number;
      lateCount: number;
      absentCount: number;
    }
  >();

  for (const sub of classSubjects) {
    attBySubject.set(sub.id, {
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      totalClasses: 0,
      presentCount: 0,
      lateCount: 0,
      absentCount: 0,
    });
  }

  for (const rec of studentAttendanceRecords) {
    const mine = rec.entries.find(
      (e) => e.studentId === student.id || e.rollNumber === student.rollNumber
    );
    if (!mine) continue;
    const sub = params.subjects.find((s) => s.id === rec.subjectId);
    const bucket = attBySubject.get(rec.subjectId) || {
      subjectId: rec.subjectId,
      subjectCode: rec.subjectCode || sub?.code || 'SUB',
      subjectName: rec.subjectName || sub?.name || 'Subject',
      totalClasses: 0,
      presentCount: 0,
      lateCount: 0,
      absentCount: 0,
    };
    bucket.totalClasses += 1;
    if (mine.status === 'Present') bucket.presentCount += 1;
    else if (mine.status === 'Late') bucket.lateCount += 1;
    else bucket.absentCount += 1;
    attBySubject.set(rec.subjectId, bucket);
  }

  const attendanceSummary = Array.from(attBySubject.values()).map((b) => {
    const attended = b.presentCount + b.lateCount;
    const percentage =
      b.totalClasses > 0 ? Math.round((attended / b.totalClasses) * 1000) / 10 : 100;
    return { ...b, percentage };
  });

  const feeAlerts = params.notificationLogs
    .filter(
      (n) =>
        n.recipientRole === 'STUDENT' &&
        (n.recipientId === student.id || n.recipientId === student.rollNumber) &&
        n.eventType === 'FEE_ALERT'
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // STRICT BUSINESS RULE: Exam Notifications & Roll Number Slip ONLY visible when feeStatus === 'Paid'
  const isFeePaid = student.feeStatus === 'Paid';
  const eligibleExams = isFeePaid
    ? params.examNotifications
        .filter(
          (ex) => ex.departmentId === student.departmentId && ex.semester === student.semester
        )
        .sort((a, b) => a.examDate.localeCompare(b.examDate))
    : [];

  const rollNumberSlip = isFeePaid
    ? {
        slipNumber: `SLIP-${student.rollNumber}`,
        studentName: student.name,
        rollNumber: student.rollNumber,
        departmentName: department?.name || student.departmentId,
        semester: student.semester,
        section: student.section,
        shift: student.shift,
        academicTerm: params.academicTerm || 'Fall 2026',
        exams: eligibleExams,
        issuedAt: new Date().toISOString(),
      }
    : null;

  const visibleNotices = params.notices
    .filter((n) => {
      if (n.audience === 'Teachers') return false;
      if (n.departmentId && n.departmentId !== student.departmentId) return false;
      return true;
    })
    .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || b.createdAt.localeCompare(a.createdAt));

  return {
    student,
    department,
    academicClass,
    sectionObj,
    timetable: classTimetable,
    subjects: classSubjects,
    teachers: classTeachers,
    rooms: params.rooms,
    attendanceSummary,
    attendanceRecords: studentAttendanceRecords,
    feeAlerts,
    examNotifications: eligibleExams,
    rollNumberSlip,
    examAccessBlocked: !isFeePaid,
    examBlockReason: isFeePaid
      ? null
      : `Fee Status is UNPAID (Challan ${student.challanNumber} · PKR ${student.feeAmount.toLocaleString()}). Exam notifications, date sheet, and roll number slip are restricted until your fee is marked Paid.`,
    notices: visibleNotices,
  };
}

export function validateTimeBoundUniqueFeedback(params: {
  feedbackWindow: FeedbackWindowConfig;
  teacherId: string;
  subjectId?: string | null;
  semester?: number | null;
  academicTerm?: string | null;
  studentIdentity: string;
  existingFeedback: Array<{
    teacherId: string;
    subjectId?: string | null;
    semester?: number | null;
    academicTerm?: string | null;
    submittedByStudentId?: string | null;
    studentRollNumber?: string | null;
  }>;
  nowMs?: number;
}): { ok: true } | { ok: false; status: number; error: string } {
  const now = params.nowMs ?? Date.now();
  const win = params.feedbackWindow;
  if (!win.isOpen) {
    return {
      ok: false,
      status: 403,
      error: 'Teacher feedback window is currently closed by Administration.',
    };
  }
  const startMs = Date.parse(win.startsAt);
  const endMs = Date.parse(win.endsAt);
  if (!Number.isNaN(startMs) && now < startMs) {
    return {
      ok: false,
      status: 403,
      error: `Teacher feedback window has not started yet (opens ${new Date(startMs).toLocaleString()}).`,
    };
  }
  if (!Number.isNaN(endMs) && now > endMs) {
    return {
      ok: false,
      status: 403,
      error: 'Teacher feedback submission window has expired.',
    };
  }

  const normalizedStudent = params.studentIdentity.trim().toLowerCase();
  if (!normalizedStudent) {
    return {
      ok: false,
      status: 400,
      error: 'Student Roll Number or verified Student ID is required to enforce once-per-semester feedback.',
    };
  }

  const targetTerm = (params.academicTerm || win.academicTerm || 'Fall 2026').trim().toLowerCase();

  const duplicate = params.existingFeedback.some((entry) => {
    const entryStu = (entry.submittedByStudentId || entry.studentRollNumber || '').trim().toLowerCase();
    if (!entryStu || entryStu !== normalizedStudent) return false;
    if (entry.teacherId !== params.teacherId) return false;

    const entryTerm = (entry.academicTerm || win.academicTerm || 'Fall 2026').trim().toLowerCase();
    return entryTerm === targetTerm;
  });

  if (duplicate) {
    return {
      ok: false,
      status: 409,
      error:
        'Duplicate submission blocked: One student can submit feedback for a specific teacher only ONCE.',
    };
  }

  return { ok: true };
}
