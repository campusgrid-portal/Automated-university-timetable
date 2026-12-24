import {
  computeDynamicTimeSlots,
  DEFAULT_SHIFT_CONFIG,
  type AcademicClass,
  type AdmissionApplication,
  type AttendanceRecord,
  type ClassMediaDocument,
  type ClassSection,
  type CourseRegistrationTag,
  type Department,
  type ExamNotification,
  type ExamSeatingEntry,
  type FeedbackWindowConfig,
  type FeeVoucher,
  type MobilePushAlert,
  type NoticeItem,
  type NotificationLogEntry,
  type RegisteredCourseItem,
  type Room,
  type SemesterPackageSummary,
  type ShiftConfig,
  type ShiftType,
  type StudentAccount,
  type StudentCourseRegistration,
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
      Math.min(180, Math.round(Number(input?.lectureDurationMinutes) || 50))
    ),
    breakMinutes: Math.max(0, Math.min(30, Math.round(Number(input?.breakMinutes) || 0))),
    maxSectionCapacity: Math.max(
      15,
      Math.min(150, Math.round(Number(input?.maxSectionCapacity) || 40))
    ),
  };
  return {
    shiftConfig,
    dynamicTimeSlots: computeDynamicTimeSlots(shiftConfig),
  };
}

export function isBreakSubject(sub?: Partial<Subject> | null): boolean {
  if (!sub) return false;
  const code = String(sub.code || '').trim().toUpperCase();
  const name = String(sub.name || '').trim().toUpperCase();
  const rawType = String((sub as { type?: string }).type || '').trim().toUpperCase();
  return code === 'BREAK' || rawType === 'BREAK' || name.includes('JUMMAH BREAK');
}

export function getSubjectCreditBreakdown(sub: Partial<Subject>): {
  hecCreditFormat: string;
  theoryCredits: number;
  labCredits: number;
  creditHours: number;
} {
  if (isBreakSubject(sub)) {
    return { hecCreditFormat: '0+0', theoryCredits: 0, labCredits: 0, creditHours: 0 };
  }
  if (sub.hecCreditFormat && /^\d+\+\d+$/.test(sub.hecCreditFormat.trim())) {
    const [tStr, lStr] = sub.hecCreditFormat.trim().split('+');
    const theoryCredits = Math.max(0, Number(tStr) || 0);
    const labCredits = Math.max(0, Number(lStr) || 0);
    return {
      hecCreditFormat: `${theoryCredits}+${labCredits}`,
      theoryCredits,
      labCredits,
      creditHours: Math.max(1, theoryCredits + labCredits),
    };
  }
  const totalSessions = Math.max(1, Number(sub.lecturesPerWeek) || 3);
  const labHrs = sub.isLab ? Math.max(1, Math.min(totalSessions, Number(sub.labHoursPerWeek) || 1)) : 0;
  const theoryHrs = Math.max(0, totalSessions - labHrs);
  const theoryCredits = sub.theoryCredits !== undefined ? Number(sub.theoryCredits) : theoryHrs;
  const labCredits = sub.labCredits !== undefined ? Number(sub.labCredits) : (labHrs > 0 ? 1 : 0);
  const creditHours = sub.creditHours !== undefined ? Number(sub.creditHours) : Math.max(1, theoryCredits + labCredits);
  return {
    hecCreditFormat: `${theoryCredits}+${labCredits}`,
    theoryCredits,
    labCredits,
    creditHours,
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

function generateRollNumberFromTrackingId(params: {
  trackingId?: string | null;
  applicationCode?: string | null;
  departmentCode: string;
  departmentId: string;
  existingStudents: StudentAccount[];
  extraUsedRolls?: Set<string>;
  extraOffset?: number;
}): { rollNumber: string; challanNumber: string; seq: number } {
  const existingRollNumbers = new Set<string>(
    params.existingStudents.map((s) => s.rollNumber.toUpperCase())
  );
  if (params.extraUsedRolls) {
    for (const r of params.extraUsedRolls) {
      existingRollNumbers.add(r.toUpperCase());
    }
  }
  let maxSeq = 0;
  for (const stu of params.existingStudents) {
    if (stu.departmentId !== params.departmentId) continue;
    const m = /-(\d+)$/.exec(stu.rollNumber);
    const num = m ? Number(m[1]) : 0;
    if (num > maxSeq) maxSeq = num;
  }
  const deptUpper = (params.departmentCode || 'GEN').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'GEN';
  const prefix = deptUpper === 'BBA' ? 'BBA' : `BS${deptUpper}`;
  const rawTrack = (params.trackingId || params.applicationCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/^-+|-+$/g, '');

  let nextSeq = maxSeq + 1;
  let rollNumber = rawTrack
    ? rawTrack.startsWith(prefix)
      ? rawTrack
      : `${prefix}-${rawTrack}`
    : `${prefix}-F26-${String(nextSeq).padStart(3, '0')}`;

  let collisionCounter = 1;
  while (existingRollNumbers.has(rollNumber.toUpperCase())) {
    if (rawTrack) {
      rollNumber = `${prefix}-${rawTrack}-${collisionCounter}`;
      collisionCounter++;
    } else {
      nextSeq++;
      rollNumber = `${prefix}-F26-${String(nextSeq).padStart(3, '0')}`;
    }
  }
  const challanNumber = `CH-2026-${String(2000 + nextSeq + (params.extraOffset || 0))}`;
  return { rollNumber, challanNumber, seq: nextSeq };
}

export function runAutomatedMeritSelectionEngine(params: {
  admissions: AdmissionApplication[];
  departments: Department[];
  classes: AcademicClass[];
  sections: ClassSection[];
  existingStudents: StudentAccount[];
  minRequiredPercentage?: number;
  defaultFeeAmount?: number;
  maxSectionCapacity?: number;
  nowIso?: string;
}): MeritSelectionResult {
  const nowIso = params.nowIso || new Date().toISOString();
  const minPctThreshold =
    params.minRequiredPercentage !== undefined
      ? Math.max(35, Math.min(95, Number(params.minRequiredPercentage) || 60))
      : undefined;
  const effectiveMaxCap = Math.max(
    15,
    Math.min(150, Math.round(Number(params.maxSectionCapacity) || 40))
  );

  const deptMap = new Map(params.departments.map((d) => [d.id, d]));
  const nextSections: ClassSection[] = params.sections.map((s) => ({
    ...s,
    maxCapacity: s.maxCapacity ?? effectiveMaxCap,
    students: Array.isArray(s.students) ? [...s.students] : [],
  }));
  const nextAdmissions: AdmissionApplication[] = params.admissions.map((a) => ({ ...a }));
  const createdStudents: StudentAccount[] = [];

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

  // Step 1: Automated document & eligibility verification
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

  // Step 2: Rank strictly by merit
  eligiblePool.sort(
    (a, b) => b.percentage - a.percentage || a.createdAt.localeCompare(b.createdAt)
  );

  const deptRankCounter = new Map<string, number>();

  const provisionalCohortBooked = new Map<string, number>();

  for (const app of eligiblePool) {
    const rank = (deptRankCounter.get(app.departmentId) || 0) + 1;
    deptRankCounter.set(app.departmentId, rank);
    app.meritRank = rank;

    const targetClass =
      params.classes.find(
        (c) =>
          c.departmentId === app.departmentId &&
          c.semester === 1 &&
          c.shift === app.preferredShift
      ) ||
      params.classes.find((c) => c.departmentId === app.departmentId && c.semester === 1) ||
      params.classes.find((c) => c.departmentId === app.departmentId);

    const matchingSections = targetClass
      ? nextSections.filter((sec) => sec.classId === targetClass.id)
      : nextSections.filter((sec) => sec.departmentId === app.departmentId);

    const totalOpenSeats = matchingSections.reduce(
      (sum, sec) => sum + Math.max(0, (sec.maxCapacity ?? effectiveMaxCap) - sec.enrolledStudents),
      0
    );
    const cohortSlotKey = targetClass?.id || `${app.departmentId}|${app.preferredShift}`;
    const alreadyBooked = provisionalCohortBooked.get(cohortSlotKey) || 0;

    if (!targetClass || (matchingSections.length > 0 && alreadyBooked >= totalOpenSeats)) {
      app.status = 'Waitlisted';
      app.rejectionReason = `All allocated seats in ${deptMap.get(app.departmentId)?.code || 'department'} (${app.preferredShift} shift) are currently filled.`;
      app.processedAt = nowIso;
      waitlistedCount++;
      continue;
    }

    provisionalCohortBooked.set(cohortSlotKey, alreadyBooked + 1);

    const nextSeq = selectedCount + 1;
    const challanNumber = `CH-2026-${String(2100 + nextSeq + params.existingStudents.length)}`;
    const feeAmount = params.defaultFeeAmount ?? (app.departmentId === 'dept-ds' ? 82000 : 78500);
    const feeDueDate = '2026-12-30';

    const feeVoucher: FeeVoucher = {
      challanNumber,
      amount: feeAmount,
      dueDate: feeDueDate,
      issuedAt: nowIso,
      status: 'Unpaid',
      paidAt: null,
    };

    // STRICT BUSINESS RULE: Do NOT generate an official Roll Number or Section Student Roster entry
    // while Fee Status is Unpaid. Roll Number (mapped from Tracking ID) + Auto-Section + Semester Package
    // unlock strictly when Admin marks Fee Paid!
    app.status = 'Selected';
    app.assignedClassId = targetClass.id;
    app.assignedSectionId = null;
    app.assignedRollNumber = null;
    app.feeVoucher = feeVoucher;
    app.onboardedAt = null;
    app.rejectionReason = null;
    app.processedAt = nowIso;

    selectedCount++;
    selectedDetails.push({
      applicationCode: app.trackingId || app.applicationCode,
      fullName: app.fullName,
      departmentId: app.departmentId,
      meritRank: rank,
      rollNumber: 'Pending Fee Paid',
      sectionName: `${targetClass.name} (Pending Fee Clearance)`,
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

export function onboardPaidStudentFromApplication(params: {
  application: AdmissionApplication;
  departments: Department[];
  classes: AcademicClass[];
  sections: ClassSection[];
  existingStudents: StudentAccount[];
  subjects: Subject[];
  timetable: TimetableEntry[];
  examNotifications: ExamNotification[];
  maxSectionCapacity?: number;
  semesterStartDate?: string;
  semesterEndDate?: string;
  academicTerm?: string;
  actorName?: string;
  nowIso?: string;
}): {
  application: AdmissionApplication;
  student: StudentAccount;
  isNewStudent: boolean;
  sections: ClassSection[];
  classes: AcademicClass[];
  semesterPackage: SemesterPackageSummary;
  mobileAlert: MobilePushAlert;
} {
  const nowIso = params.nowIso || new Date().toISOString();
  const maxCap = Math.max(15, Math.min(150, Math.round(Number(params.maxSectionCapacity) || 40)));
  const dept = params.departments.find((d) => d.id === params.application.departmentId);
  const nextClasses = [...params.classes];
  const nextSections = params.sections.map((s) => ({
    ...s,
    students: Array.isArray(s.students) ? [...s.students] : [],
  }));

  let targetClass =
    nextClasses.find((c) => c.id === params.application.assignedClassId) ||
    nextClasses.find(
      (c) =>
        c.departmentId === params.application.departmentId &&
        c.semester === 1 &&
        c.shift === params.application.preferredShift
    ) ||
    nextClasses.find(
      (c) => c.departmentId === params.application.departmentId && c.semester === 1
    );

  if (!targetClass) {
    targetClass = {
      id: `cls-${params.application.departmentId}-sem1-${params.application.preferredShift.toLowerCase()}`,
      departmentId: params.application.departmentId,
      campusId: dept?.campusId || null,
      name: `BS ${dept?.code || 'Program'} Sem 1`,
      program: `BS ${dept?.code || 'Program'}`,
      semester: 1,
      shift: params.application.preferredShift || 'Morning',
      createdAt: nowIso,
    };
    nextClasses.push(targetClass);
  }

  let existingStudent = params.existingStudents.find(
    (s) =>
      s.admissionApplicationId === params.application.id ||
      (params.application.assignedRollNumber &&
        s.rollNumber.toLowerCase() === params.application.assignedRollNumber.toLowerCase())
  );

  let targetSection = existingStudent
    ? nextSections.find((s) => s.id === existingStudent!.sectionId)
    : undefined;

  if (!targetSection) {
    // Find an existing section under targetClass with room below maxSectionCapacity
    targetSection = nextSections.find(
      (sec) => sec.classId === targetClass!.id && sec.enrolledStudents < maxCap
    );
  }

  if (!targetSection) {
    // Auto-create Section A / B / C / D respecting maxSectionCapacity
    const existingClassSections = nextSections.filter((sec) => sec.classId === targetClass!.id);
    const usedNames = new Set(existingClassSections.map((s) => s.name.toUpperCase()));
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let nextName = 'A';
    for (const ch of alphabet) {
      if (!usedNames.has(ch)) {
        nextName = ch;
        break;
      }
    }
    targetSection = {
      id: `sec-${targetClass.id}-${nextName.toLowerCase()}-${Date.now().toString(36)}`,
      classId: targetClass.id,
      departmentId: targetClass.departmentId,
      campusId: targetClass.campusId || dept?.campusId || null,
      name: nextName,
      enrolledStudents: 0,
      maxCapacity: maxCap,
      students: [],
      createdAt: nowIso,
    };
    nextSections.push(targetSection);
  }

  const feeAmount =
    params.application.feeVoucher?.amount ||
    existingStudent?.feeAmount ||
    (params.application.departmentId === 'dept-ds' ? 82000 : 78500);
  const feeDueDate = params.application.feeVoucher?.dueDate || existingStudent?.feeDueDate || '2026-12-30';

  const trackingId =
    params.application.trackingId ||
    existingStudent?.trackingId ||
    params.application.applicationCode;

  let rollNumber = existingStudent?.rollNumber || params.application.assignedRollNumber || '';
  let challanNumber =
    existingStudent?.challanNumber || params.application.feeVoucher?.challanNumber || '';

  if (!rollNumber || !challanNumber) {
    const gen = generateRollNumberFromTrackingId({
      trackingId,
      applicationCode: params.application.applicationCode,
      departmentCode: dept?.code || 'GEN',
      departmentId: params.application.departmentId,
      existingStudents: params.existingStudents,
    });
    if (!rollNumber) rollNumber = gen.rollNumber;
    if (!challanNumber) challanNumber = gen.challanNumber;
  }

  const isNewStudent = !existingStudent;
  const studentId =
    existingStudent?.id ||
    `stu-${params.application.departmentId.replace('dept-', '')}-${Date.now()}`;

  const updatedStudent: StudentAccount = existingStudent
    ? {
        ...existingStudent,
        rollNumber,
        trackingId,
        fatherName: params.application.fatherName || existingStudent.fatherName,
        classId: targetClass.id,
        sectionId: targetSection.id,
        semester: targetClass.semester,
        section: targetSection.name,
        shift: targetClass.shift,
        feeStatus: 'Paid',
        feeAmount,
        feePaidAt: nowIso,
        challanNumber,
        onboardedAt: nowIso,
        academicTag: existingStudent.academicTag || 'Regular',
        status: 'Active',
      }
    : {
        id: studentId,
        rollNumber,
        trackingId,
        name: params.application.fullName,
        fatherName: params.application.fatherName,
        email: params.application.email,
        departmentId: params.application.departmentId,
        campusId: params.application.campusId ?? dept?.campusId ?? null,
        classId: targetClass.id,
        sectionId: targetSection.id,
        semester: targetClass.semester,
        section: targetSection.name,
        shift: targetClass.shift,
        admissionApplicationId: params.application.id,
        feeStatus: 'Paid',
        feeAmount,
        feeDueDate,
        feePaidAt: nowIso,
        challanNumber,
        onboardedAt: nowIso,
        academicTag: 'Regular',
        status: 'Active',
        createdAt: nowIso,
      };

  const alreadyInRoster = (targetSection.students || []).some(
    (st) => st.id === updatedStudent.id || st.rollNumber === updatedStudent.rollNumber
  );
  if (!alreadyInRoster) {
    targetSection.enrolledStudents += 1;
    targetSection.students = [
      ...(targetSection.students || []),
      {
        id: updatedStudent.id,
        rollNumber: updatedStudent.rollNumber,
        name: updatedStudent.name,
      },
    ];
  }

  const updatedApp: AdmissionApplication = {
    ...params.application,
    status: 'Selected',
    assignedClassId: targetClass.id,
    assignedSectionId: targetSection.id,
    assignedRollNumber: updatedStudent.rollNumber,
    feeVoucher: {
      challanNumber,
      amount: feeAmount,
      dueDate: feeDueDate,
      issuedAt: params.application.feeVoucher?.issuedAt || nowIso,
      status: 'Paid',
      paidAt: nowIso,
    },
    onboardedAt: nowIso,
    rejectionReason: null,
    processedAt: params.application.processedAt || nowIso,
  };

  const exactSubjects = params.subjects.filter(
    (s) =>
      s.departmentId === updatedStudent.departmentId &&
      s.semester === updatedStudent.semester &&
      ((s.section || 'A').trim() || 'A') === updatedStudent.section
  );
  const cohortSubjects =
    exactSubjects.length > 0
      ? exactSubjects
      : params.subjects.filter(
          (s) =>
            s.departmentId === updatedStudent.departmentId &&
            s.semester === updatedStudent.semester &&
            s.shift === updatedStudent.shift
        ).length > 0
      ? params.subjects.filter(
          (s) =>
            s.departmentId === updatedStudent.departmentId &&
            s.semester === updatedStudent.semester &&
            s.shift === updatedStudent.shift
        )
      : params.subjects.filter(
          (s) =>
            s.departmentId === updatedStudent.departmentId &&
            s.semester === updatedStudent.semester
        );

  const exactTimetable = params.timetable.filter(
    (t) =>
      t.departmentId === updatedStudent.departmentId &&
      t.semester === updatedStudent.semester &&
      ((t.section || 'A').trim() || 'A') === updatedStudent.section
  );
  const cohortTimetable =
    exactTimetable.length > 0
      ? exactTimetable
      : params.timetable.filter(
          (t) =>
            t.departmentId === updatedStudent.departmentId &&
            t.semester === updatedStudent.semester
        );
  const cohortExams = params.examNotifications.filter(
    (e) => e.departmentId === updatedStudent.departmentId && e.semester === updatedStudent.semester
  );

  const semesterStartDate = params.semesterStartDate || '2026-09-07';
  const semesterEndDate = params.semesterEndDate || '2027-01-15';
  const term = params.academicTerm || 'Fall 2026';

  const totalCreditHours = cohortSubjects.reduce(
    (sum, s) => sum + getSubjectCreditBreakdown(s).creditHours,
    0
  );
  const syllabusSummary =
    cohortSubjects.length > 0
      ? cohortSubjects
          .map((s) => `${s.code} ${s.name} (${getSubjectCreditBreakdown(s).hecCreditFormat} CH)`)
          .join(' · ')
      : `Sem ${updatedStudent.semester} HEC Curriculum`;

  const semesterPackage: SemesterPackageSummary = {
    academicTerm: term,
    startDate: semesterStartDate,
    endDate: semesterEndDate,
    subjectsCount: cohortSubjects.length,
    totalCreditHours,
    timetableSessions: cohortTimetable.length,
    examCount: cohortExams.length,
    assignedRollNumber: updatedStudent.rollNumber,
    sectionName: `${targetClass.name} · Sec ${targetSection.name}`,
    shift: targetClass.shift,
    syllabusSummary,
  };

  const alertText =
    `Welcome ${updatedStudent.name}! Fee Paid (${challanNumber}). ` +
    `Tracking ID ${trackingId} -> Roll No: ${updatedStudent.rollNumber} | Password: ${DEFAULT_STUDENT_PASSWORD_HINT} | ` +
    `Section: ${targetClass.name} Sec ${targetSection.name} (${targetClass.shift}) | ` +
    `Semester: ${semesterStartDate} to ${semesterEndDate} (${cohortSubjects.length} HEC subjects, ${totalCreditHours} CH, ${cohortTimetable.length} weekly slots).`;

  const mobileAlert: MobilePushAlert = {
    id: `mba-onb-${Date.now()}`,
    title: `Onboarding Activated: ${updatedStudent.rollNumber}`,
    message: alertText,
    category: 'onboarding',
    departmentId: updatedStudent.departmentId,
    section: updatedStudent.section,
    semester: updatedStudent.semester,
    targetRole: 'Students',
    whatsappText: alertText,
    createdBy: params.actorName || 'Admissions Office',
    createdAt: nowIso,
  };

  return {
    application: updatedApp,
    student: updatedStudent,
    isNewStudent,
    sections: nextSections,
    classes: nextClasses,
    semesterPackage,
    mobileAlert,
  };
}

export function parseAdmissionsFromPayload(
  rawTextOrJson: string | unknown,
  defaultDeptId: string,
  departments: Department[]
): Array<{
  trackingId: string;
  fullName: string;
  fatherName: string;
  email: string;
  phone: string;
  cnicOrId: string;
  departmentId: string;
  preferredShift: ShiftType;
  marksObtained: number;
  totalMarks: number;
  meritScore: number;
  documentsSubmitted: { transcript: boolean; idCard: boolean; photo: boolean };
  minRequiredPercentage?: number;
}> {
  const deptByCode = new Map(departments.map((d) => [d.code.toLowerCase(), d.id]));
  const deptByName = new Map(departments.map((d) => [d.name.toLowerCase(), d.id]));
  const validDeptIds = new Set(departments.map((d) => d.id));

  const resolveDept = (raw: unknown): string => {
    const str = String(raw || '').trim();
    if (validDeptIds.has(str)) return str;
    if (deptByCode.has(str.toLowerCase())) return deptByCode.get(str.toLowerCase())!;
    if (deptByName.has(str.toLowerCase())) return deptByName.get(str.toLowerCase())!;
    return defaultDeptId;
  };

  let rows: Array<Record<string, unknown>> = [];
  if (typeof rawTextOrJson === 'string') {
    const trimmed = rawTextOrJson.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) rows = parsed as Array<Record<string, unknown>>;
      else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const arr = obj.admissions || obj.applicants || obj.students || obj.data;
        if (Array.isArray(arr)) rows = arr as Array<Record<string, unknown>>;
      }
    } else {
      // CSV parse (header row + comma values)
      const lines = trimmed
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length >= 2) {
        const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
        for (let i = 1; i < lines.length; i++) {
          const vals = lines[i].split(',').map((v) => v.trim());
          const rec: Record<string, unknown> = {};
          headers.forEach((h, idx) => {
            rec[h] = vals[idx] ?? '';
          });
          rows.push(rec);
        }
      }
    }
  } else if (Array.isArray(rawTextOrJson)) {
    rows = rawTextOrJson as Array<Record<string, unknown>>;
  } else if (rawTextOrJson && typeof rawTextOrJson === 'object') {
    const obj = rawTextOrJson as Record<string, unknown>;
    const arr = obj.admissions || obj.applicants || obj.students || obj.data;
    if (Array.isArray(arr)) rows = arr as Array<Record<string, unknown>>;
  }

  return rows
    .map((r, idx) => {
      const fullName = String(
        r.fullName || r.fullname || r.name || r['full name'] || `Applicant ${idx + 1}`
      ).trim();
      const fatherName = String(
        r.fatherName ||
          r.fathername ||
          r.father_name ||
          r.father ||
          r.guardianName ||
          r.guardianname ||
          r['father name'] ||
          ''
      ).trim();
      const trackingId = String(
        r.trackingId ||
          r.trackingid ||
          r.tracking_id ||
          r.tracking ||
          r['tracking id'] ||
          r.applicationCode ||
          r.applicationcode ||
          r.appCode ||
          r.appcode ||
          `TRK-2026-${String(idx + 101).padStart(4, '0')}`
      )
        .trim()
        .toUpperCase();
      const email = String(
        r.email || `${fullName.toLowerCase().replace(/[^a-z0-9]/g, '.')}@applicant.edu`
      )
        .trim()
        .toLowerCase();

      const rawMerit =
        r.meritScore ?? r.meritscore ?? r.merit_score ?? r.merit ?? r['merit score'] ?? r.percentage;
      const totalMarks = Number(r.totalMarks ?? r.totalmarks ?? r.total ?? 1100) || 1100;
      let marksObtained =
        Number(r.marksObtained ?? r.marksobtained ?? r.marks ?? r.score ?? 0) || 0;
      let meritScore = rawMerit !== undefined && rawMerit !== '' ? Number(rawMerit) || 0 : 0;
      if (marksObtained <= 0 && meritScore > 0) {
        marksObtained =
          meritScore <= 100
            ? Math.round((meritScore / 100) * totalMarks)
            : Math.min(totalMarks, meritScore);
      } else if (marksObtained <= 0) {
        marksObtained = 850;
      }
      if (meritScore <= 0) {
        meritScore = Math.round((marksObtained / totalMarks) * 10000) / 100;
      }

      const rawShift = String(
        r.preferredShift || r.preferredshift || r.shift || 'Morning'
      ).trim();
      const docsRaw = (r.documentsSubmitted as Record<string, unknown> | undefined) || {};
      const toBool = (v: unknown, fb = true) =>
        v === undefined || v === '' ? fb : v === true || String(v).toLowerCase() === 'true' || v === '1' || String(v).toLowerCase() === 'yes';
      return {
        trackingId,
        fullName,
        fatherName,
        email,
        phone: String(r.phone || r.contact || '0300-0000000').trim(),
        cnicOrId: String(r.cnicOrId || r.cnicorid || r.cnic || `35202-0000${100 + idx}-1`).trim(),
        departmentId: resolveDept(
          r.departmentId || r.departmentid || r.department || r.dept || r.program
        ),
        preferredShift: rawShift === 'Evening' ? ('Evening' as const) : ('Morning' as const),
        marksObtained,
        totalMarks,
        meritScore,
        documentsSubmitted: {
          transcript: toBool(docsRaw.transcript ?? r.transcript, true),
          idCard: toBool(docsRaw.idCard ?? r.idCard, true),
          photo: toBool(docsRaw.photo ?? r.photo, true),
        },
        minRequiredPercentage: r.minRequiredPercentage
          ? Number(r.minRequiredPercentage)
          : undefined,
      };
    })
    .filter((item) => Boolean(item.fullName));
}

export function validateAndBuildCourseRegistration(params: {
  studentId: string;
  academicTerm: string;
  subjects: Subject[];
  selectedCourses: Array<{ subjectId: string; tag: CourseRegistrationTag }>;
  maxCreditHours?: number;
  nowIso?: string;
}): { ok: true; registration: StudentCourseRegistration } | { ok: false; error: string } {
  const maxCreditHours = Math.max(9, Math.min(27, Number(params.maxCreditHours) || 21));
  if (!Array.isArray(params.selectedCourses) || params.selectedCourses.length === 0) {
    return { ok: false, error: 'Select at least one course to submit semester registration.' };
  }

  const subjectMap = new Map(params.subjects.map((s) => [s.id, s]));
  const seenIds = new Set<string>();
  const courses: RegisteredCourseItem[] = [];
  let totalCredits = 0;

  for (const item of params.selectedCourses) {
    if (!item.subjectId || seenIds.has(item.subjectId)) continue;
    const sub = subjectMap.get(item.subjectId);
    if (!sub) continue;
    seenIds.add(item.subjectId);
    const ch = getSubjectCreditBreakdown(sub).creditHours;
    const tag: CourseRegistrationTag =
      item.tag === 'Repeater' || item.tag === 'Improver' ? item.tag : 'Regular';
    totalCredits += ch;
    courses.push({
      subjectId: sub.id,
      code: sub.code,
      name: sub.name,
      creditHours: ch,
      tag,
      semester: sub.semester,
    });
  }

  if (courses.length === 0) {
    return { ok: false, error: 'No valid subjects found in your course selection.' };
  }

  if (totalCredits > maxCreditHours) {
    return {
      ok: false,
      error: `Credit hour limit exceeded: selected ${totalCredits} CH (maximum allowed is ${maxCreditHours} CH).`,
    };
  }

  return {
    ok: true,
    registration: {
      studentId: params.studentId,
      academicTerm: params.academicTerm || 'Fall 2026',
      maxCreditHours,
      totalCredits,
      courses,
      updatedAt: params.nowIso || new Date().toISOString(),
    },
  };
}

export function generateClashFreeExamDatesheetAndSeating(params: {
  examType: 'Midterm' | 'Final' | 'Practical';
  startDate: string;
  departments: Department[];
  subjects: Subject[];
  rooms: Room[];
  students: StudentAccount[];
  actorName: string;
  departmentId?: string;
  nowIso?: string;
}): {
  exams: ExamNotification[];
  seatingPlan: ExamSeatingEntry[];
} {
  const nowIso = params.nowIso || new Date().toISOString();
  const baseDate = new Date(`${params.startDate || '2026-11-16'}T09:00:00Z`);
  const validDate = Number.isNaN(baseDate.getTime()) ? new Date('2026-11-16T09:00:00Z') : baseDate;

  const examWindows = ['09:00 AM – 11:30 AM', '01:30 PM – 04:00 PM'];
  const operationalHalls = params.rooms
    .filter((r) => r.isOperational !== false && r.type === 'Lecture Hall')
    .sort((a, b) => b.capacity - a.capacity);
  const fallbackHalls =
    operationalHalls.length > 0
      ? operationalHalls
      : params.rooms.filter((r) => r.isOperational !== false);

  const scopedSubjects = params.subjects.filter((s) =>
    params.departmentId && params.departmentId !== 'all' ? s.departmentId === params.departmentId : true
  );

  // Deduplicate by departmentId + semester + code (so Sec A and Sec B take same paper together)
  const uniquePaperMap = new Map<string, Subject>();
  for (const sub of scopedSubjects) {
    const key = `${sub.departmentId}|${sub.semester}|${sub.code.toUpperCase()}`;
    if (!uniquePaperMap.has(key)) uniquePaperMap.set(key, sub);
  }
  const uniquePapers = Array.from(uniquePaperMap.values()).sort(
    (a, b) =>
      a.departmentId.localeCompare(b.departmentId) ||
      a.semester - b.semester ||
      a.code.localeCompare(b.code)
  );

  const cohortSlotBusy = new Set<string>();
  const hallSlotBusy = new Set<string>();
  const exams: ExamNotification[] = [];
  const seatingPlan: ExamSeatingEntry[] = [];

  for (let pIdx = 0; pIdx < uniquePapers.length; pIdx++) {
    const sub = uniquePapers[pIdx];
    const cohortStudents = params.students
      .filter(
        (stu) =>
          stu.departmentId === sub.departmentId &&
          stu.semester === sub.semester &&
          stu.feeStatus === 'Paid'
      )
      .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));

    let assignedDateStr = '';
    let assignedWindow = examWindows[0];
    let assignedHall = fallbackHalls[0] || {
      id: 'hall-main',
      code: 'Exam Hall A',
      name: 'Main Examination Hall',
      capacity: 120,
    };

    // Find first clash-free (date, timeWindow, examHall) where cohort has no other paper and hall is free
    let placed = false;
    for (let dayOffset = 0; dayOffset < 35 && !placed; dayOffset++) {
      const d = new Date(validDate.getTime() + dayOffset * 86400000);
      const dayOfWeek = d.getUTCDay();
      if (dayOfWeek === 0 || dayOfWeek === 6) continue; // skip weekends
      const dateStr = d.toISOString().slice(0, 10);

      for (const win of examWindows) {
        const cohortKey = `${sub.departmentId}|${sub.semester}|${dateStr}|${win}`;
        if (cohortSlotBusy.has(cohortKey)) continue;

        const freeHall = fallbackHalls.find(
          (h) => !hallSlotBusy.has(`${h.id}|${dateStr}|${win}`)
        );
        if (!freeHall && fallbackHalls.length > 0) continue;

        assignedDateStr = dateStr;
        assignedWindow = win;
        if (freeHall) assignedHall = freeHall;
        cohortSlotBusy.add(cohortKey);
        hallSlotBusy.add(`${assignedHall.id}|${dateStr}|${win}`);
        placed = true;
        break;
      }
    }

    if (!assignedDateStr) {
      assignedDateStr = new Date(validDate.getTime() + pIdx * 86400000).toISOString().slice(0, 10);
    }

    const examId = `exm-auto-${Date.now()}-${pIdx}-${sub.code.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    exams.push({
      id: examId,
      title: `${params.examType} Examination — ${sub.code}`,
      examType: params.examType,
      departmentId: sub.departmentId,
      semester: sub.semester,
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      examDate: assignedDateStr,
      examTime: assignedWindow,
      roomOrHall: assignedHall.code,
      instructions: `Fee-cleared Paid students seated in ${assignedHall.code} (Seat #1–${Math.max(1, cohortStudents.length)}).`,
      createdBy: params.actorName,
      createdAt: nowIso,
    });

    // Build Roll-Number-wise Room Seating Plan strictly for Paid students
    cohortStudents.forEach((stu, idx) => {
      seatingPlan.push({
        id: `seat-${examId}-${stu.id}`,
        examId,
        examDate: assignedDateStr,
        examTime: assignedWindow,
        subjectCode: sub.code,
        subjectName: sub.name,
        departmentId: sub.departmentId,
        semester: sub.semester,
        roomCode: assignedHall.code,
        seatNumber: idx + 1,
        studentId: stu.id,
        rollNumber: stu.rollNumber,
        studentName: stu.name,
      });
    });
  }

  return { exams, seatingPlan };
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
  courseRegistrations?: StudentCourseRegistration[];
  examSeatingPlan?: ExamSeatingEntry[];
  mobileAlerts?: MobilePushAlert[];
  semesterStartDate?: string;
  semesterEndDate?: string;
  timetableMedia?: ClassMediaDocument[];
  examMedia?: ClassMediaDocument[];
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

  const courseRegistration =
    (params.courseRegistrations || []).find((r) => r.studentId === student.id) || null;
  const registeredSubjectIds = new Set([
    ...(courseRegistration?.courses || []).map((c) => c.subjectId),
    ...(student.retakeSubjectIds || []),
  ]);

  const rawTimetable = params.timetable
    .filter((e) => matchesCohort(e) || registeredSubjectIds.has(e.subjectId))
    .sort((a, b) => a.slotIndex - b.slotIndex);
  const classTimetable =
    rawTimetable.length > 0
      ? rawTimetable
      : params.timetable
          .filter((e) => e.departmentId === student.departmentId && e.semester === student.semester)
          .sort((a, b) => a.slotIndex - b.slotIndex);

  const rawSubjects = params.subjects.filter(
    (s) => !isBreakSubject(s) && (matchesCohort(s) || registeredSubjectIds.has(s.id))
  );
  const classSubjects =
    rawSubjects.length > 0
      ? rawSubjects
      : params.subjects.filter(
          (s) =>
            !isBreakSubject(s) &&
            s.departmentId === student.departmentId &&
            s.semester === student.semester
        );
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

  // STRICT BUSINESS RULE: Exam Notifications, Seating Plan, Exam Media & Roll Number Slip ONLY visible when feeStatus === 'Paid'
  // AND strictly scoped to the student's own department, semester, and section.
  const isFeePaid = student.feeStatus === 'Paid';
  const studentSecUpper = (student.section || 'A').trim().toUpperCase();
  const matchesStudentSection = (sec?: string | null) => {
    const clean = (sec || '').trim().toUpperCase();
    return !clean || clean === 'ALL' || clean === studentSecUpper;
  };

  const eligibleExams = isFeePaid
    ? params.examNotifications
        .filter(
          (ex) =>
            ex.departmentId === student.departmentId &&
            ex.semester === student.semester &&
            matchesStudentSection(ex.section)
        )
        .sort((a, b) => a.examDate.localeCompare(b.examDate))
    : [];

  const examSeatingPlan = isFeePaid
    ? (params.examSeatingPlan || [])
        .filter(
          (seat) =>
            (seat.studentId === student.id ||
              seat.rollNumber.toLowerCase() === student.rollNumber.toLowerCase()) &&
            matchesStudentSection(seat.section)
        )
        .sort((a, b) => a.examDate.localeCompare(b.examDate))
    : [];

  const timetableMedia = (params.timetableMedia || [])
    .filter(
      (m) =>
        m.departmentId === student.departmentId &&
        m.semester === student.semester &&
        matchesStudentSection(m.section) &&
        (!m.shift || m.shift === 'All' || m.shift === student.shift)
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const examMedia = isFeePaid
    ? (params.examMedia || [])
        .filter(
          (m) =>
            m.departmentId === student.departmentId &&
            m.semester === student.semester &&
            matchesStudentSection(m.section)
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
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
    .sort(
      (a, b) =>
        Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) ||
        b.createdAt.localeCompare(a.createdAt)
    );

  const visibleMobileAlerts = (params.mobileAlerts || [])
    .filter((a) => {
      if (a.targetRole === 'Teachers') return false;
      if (!isFeePaid && a.category === 'exam') return false;
      if (a.departmentId && a.departmentId !== student.departmentId) return false;
      if (a.semester != null && a.semester !== student.semester) return false;
      if (!matchesStudentSection(a.section)) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const totalCreditHours = classSubjects.reduce(
    (sum, s) => sum + getSubjectCreditBreakdown(s).creditHours,
    0
  );
  const syllabusSummary =
    classSubjects.length > 0
      ? classSubjects
          .map((s) => `${s.code} ${s.name} (${getSubjectCreditBreakdown(s).hecCreditFormat} CH)`)
          .join(' · ')
      : `Sem ${student.semester} HEC Curriculum`;

  const semesterPackage: SemesterPackageSummary = {
    academicTerm: params.academicTerm || 'Fall 2026',
    startDate: params.semesterStartDate || '2026-09-07',
    endDate: params.semesterEndDate || '2027-01-15',
    subjectsCount: classSubjects.length,
    totalCreditHours,
    timetableSessions: classTimetable.length,
    examCount: eligibleExams.length,
    assignedRollNumber: student.rollNumber,
    sectionName: `${academicClass?.name || `Sem ${student.semester}`} · Sec ${student.section}`,
    shift: student.shift,
    syllabusSummary,
  };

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
      : `Fee Status is UNPAID (Challan ${student.challanNumber} · PKR ${student.feeAmount.toLocaleString()}). Exam notifications, date sheet, seating plan, and roll number slip are restricted until your fee is marked Paid.`,
    notices: visibleNotices,
    courseRegistration,
    examSeatingPlan,
    mobileAlerts: visibleMobileAlerts,
    semesterPackage,
    timetableMedia,
    examMedia,
  };
}

export function validateTimeBoundUniqueFeedback(params: {
  feedbackWindow: FeedbackWindowConfig;
  teacherId: string;
  subjectId?: string | null;
  semester?: number | null;
  academicTerm?: string | null;
  studentIdentity: string;
  allowedTeacherIds?: string[] | null;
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

  if (
    Array.isArray(params.allowedTeacherIds) &&
    params.allowedTeacherIds.length > 0 &&
    !params.allowedTeacherIds.includes(params.teacherId)
  ) {
    return {
      ok: false,
      status: 403,
      error: 'Restricted: Students can only submit feedback for teachers assigned to their own class/registered courses.',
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
