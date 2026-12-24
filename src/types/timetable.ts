export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;
export type DayOfWeek = (typeof DAYS)[number];

export type ShiftType = 'Morning' | 'Evening';
export type TeacherShift = 'Morning' | 'Evening' | 'Both';

export interface TimeSlot {
  index: number;
  shift: ShiftType;
  label: string;
  startTime: string;
  endTime: string;
}

export interface ShiftConfig {
  morningStart: string;
  morningEnd: string;
  eveningStart: string;
  eveningEnd: string;
  lectureDurationMinutes: number;
  breakMinutes?: number;
  maxSectionCapacity?: number;
}

export const DEFAULT_SHIFT_CONFIG: ShiftConfig = {
  morningStart: '08:30',
  morningEnd: '13:30',
  eveningStart: '13:30',
  eveningEnd: '17:40',
  lectureDurationMinutes: 50,
  breakMinutes: 0,
  maxSectionCapacity: 40,
};

function parseHmToMinutes(hm: string, fallbackMinutes: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hm || '').trim());
  if (!m) return fallbackMinutes;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return fallbackMinutes;
  }
  return hh * 60 + mm;
}

function formatMinutes12h(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${suffix}`;
}

function formatMinutesCompactLabel(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function computeDynamicTimeSlots(config?: Partial<ShiftConfig> | null): TimeSlot[] {
  const merged: ShiftConfig = {
    morningStart: config?.morningStart || DEFAULT_SHIFT_CONFIG.morningStart,
    morningEnd: config?.morningEnd || DEFAULT_SHIFT_CONFIG.morningEnd,
    eveningStart: config?.eveningStart || DEFAULT_SHIFT_CONFIG.eveningStart,
    eveningEnd: config?.eveningEnd || DEFAULT_SHIFT_CONFIG.eveningEnd,
    lectureDurationMinutes: Math.max(
      25,
      Math.min(180, Math.round(Number(config?.lectureDurationMinutes) || 50))
    ),
    breakMinutes: Math.max(0, Math.min(30, Math.round(Number(config?.breakMinutes) || 0))),
  };

  const duration = merged.lectureDurationMinutes;
  const gap = merged.breakMinutes ?? 0;
  const slots: TimeSlot[] = [];
  let idx = 0;

  const pushShiftSlots = (shift: ShiftType, startHm: string, endHm: string, fbStart: number, fbEnd: number) => {
    const startMin = parseHmToMinutes(startHm, fbStart);
    const endMin = Math.max(startMin + duration, parseHmToMinutes(endHm, fbEnd));
    let cursor = startMin;
    let countForShift = 0;
    while (cursor + duration <= endMin && countForShift < 8) {
      const slotEnd = cursor + duration;
      slots.push({
        index: idx++,
        shift,
        label: `${formatMinutesCompactLabel(cursor)} – ${formatMinutesCompactLabel(slotEnd)}`,
        startTime: formatMinutes12h(cursor),
        endTime: formatMinutes12h(slotEnd),
      });
      countForShift++;
      cursor = slotEnd + gap;
    }
    if (countForShift === 0) {
      const slotEnd = startMin + duration;
      slots.push({
        index: idx++,
        shift,
        label: `${formatMinutesCompactLabel(startMin)} – ${formatMinutesCompactLabel(slotEnd)}`,
        startTime: formatMinutes12h(startMin),
        endTime: formatMinutes12h(slotEnd),
      });
    }
  };

  pushShiftSlots('Morning', merged.morningStart, merged.morningEnd, 8 * 60 + 30, 12 * 60);
  pushShiftSlots('Evening', merged.eveningStart, merged.eveningEnd, 13 * 60, 16 * 60 + 30);

  return slots;
}

export function getEffectiveTimeSlots(
  source?: { shiftConfig?: ShiftConfig; dynamicTimeSlots?: TimeSlot[] } | null
): TimeSlot[] {
  if (source?.dynamicTimeSlots && source.dynamicTimeSlots.length > 0) {
    return source.dynamicTimeSlots;
  }
  if (source?.shiftConfig) {
    return computeDynamicTimeSlots(source.shiftConfig);
  }
  return TIME_SLOTS;
}

export function getShiftTimeWindowLabel(
  shift: ShiftType,
  timeSlots?: TimeSlot[] | null,
  shiftConfig?: Partial<ShiftConfig> | null
): string {
  const slots = (timeSlots && timeSlots.length > 0
    ? timeSlots
    : computeDynamicTimeSlots(shiftConfig)
  ).filter((s) => s.shift === shift);
  if (slots.length > 0) {
    return `${slots[0].startTime} – ${slots[slots.length - 1].endTime}`;
  }
  const startHm =
    shift === 'Evening'
      ? shiftConfig?.eveningStart || DEFAULT_SHIFT_CONFIG.eveningStart
      : shiftConfig?.morningStart || DEFAULT_SHIFT_CONFIG.morningStart;
  const endHm =
    shift === 'Evening'
      ? shiftConfig?.eveningEnd || DEFAULT_SHIFT_CONFIG.eveningEnd
      : shiftConfig?.morningEnd || DEFAULT_SHIFT_CONFIG.morningEnd;
  const fallbackStart = shift === 'Evening' ? 13 * 60 : 8 * 60 + 30;
  const fallbackEnd = shift === 'Evening' ? 16 * 60 + 30 : 12 * 60;
  return `${formatMinutes12h(parseHmToMinutes(startHm, fallbackStart))} – ${formatMinutes12h(parseHmToMinutes(endHm, fallbackEnd))}`;
}

export const TIME_SLOTS: TimeSlot[] = computeDynamicTimeSlots(DEFAULT_SHIFT_CONFIG);

export type RoomType = 'Lecture Hall' | 'Lab' | 'Computer Lab' | 'Physics Lab';

export interface Campus {
  id: string;
  code: string;
  name: string;
  city: string;
  address?: string;
  isActive?: boolean;
}

export interface SaasPlanConfig {
  planTier: 'Starter' | 'Pro' | 'Enterprise';
  status: 'Active' | 'Trial' | 'Suspended';
  institutionCode: string;
  maxCampuses: number;
  maxDepartments: number;
  maxStudents: number;
  renewalDate: string;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  faculty: 'Science' | 'Arts';
  campusId?: string | null;
}

export interface Teacher {
  id: string;
  employeeCode: string;
  name: string;
  email?: string;
  qualification?: string;
  departmentId: string;
  shift: TeacherShift;
  maxLecturesPerDay: number;
  maxLecturesPerWeek?: number;
  maxCreditHoursPerSemester?: number;
  unavailableDays?: DayOfWeek[];
  unavailableSlots?: number[];
  preferredDays?: DayOfWeek[];
  preferredSlots?: number[];
  preferenceNotes?: string;
  preferredSubjects?: string[];
  preferredSubjectChoices?: string[];
}

export interface Room {
  id: string;
  code: string;
  name: string;
  type: RoomType;
  capacity: number;
  building: string;
  floor?: string;
  campusId?: string | null;
  departmentId?: string | null;
  equipment?: string[];
  unavailableDays?: DayOfWeek[];
  isOperational?: boolean;
}

export interface SectionStudent {
  id: string;
  rollNumber: string;
  name: string;
}

export interface AcademicClass {
  id: string;
  departmentId: string;
  campusId?: string | null;
  name: string;
  program: string;
  semester: number;
  shift: ShiftType;
  createdAt?: string;
}

export interface ClassSection {
  id: string;
  classId: string;
  departmentId: string;
  campusId?: string | null;
  name: string;
  enrolledStudents: number;
  maxCapacity?: number;
  students?: SectionStudent[];
  createdAt?: string;
}

export type SubjectCategory =
  | 'Core'
  | 'General Education'
  | 'Arts & Humanities'
  | 'Math & Science'
  | 'Interdisciplinary';

export type SessionType = 'Theory' | 'Lab';

export const HEC_OFFERING_UNITS = [
  'Islamic Studies',
  'Mathematics & Statistics',
  'English & Humanities',
  'Pakistan Studies',
  'Management Sciences',
  'General Education',
] as const;

export interface Subject {
  id: string;
  code: string;
  name: string;
  /** Target / Enrolled Department where students take this course */
  departmentId: string;
  /** Offering / Parent Department or Academic Unit owning the course/faculty */
  parentDepartmentId?: string;
  /** Additional target departments where this course is also scheduled */
  assignedDepartmentIds?: string[];
  classId?: string;
  sectionId?: string;
  semester: number;
  section?: string;
  enrolledStudents?: number;
  shift: ShiftType;
  subjectCategory?: SubjectCategory;
  isLab: boolean;
  labHoursPerWeek?: number;
  preferredLabType?: 'Lab' | 'Computer Lab' | 'Physics Lab';
  requiredEquipment?: string;
  lecturesPerWeek: number;
  hecCreditFormat?: string;
  theoryCredits?: number;
  labCredits?: number;
  creditHours?: number;
  teacherId: string;
}

export interface TimetableEntry {
  id: string;
  /** Target / Enrolled Department whose cohort is attending this class */
  departmentId: string;
  /** Offering / Parent Department if different from target department */
  parentDepartmentId?: string;
  classId?: string;
  sectionId?: string;
  semester: number;
  section?: string;
  shift: ShiftType;
  day: DayOfWeek;
  slotIndex: number;
  subjectId: string;
  teacherId: string;
  roomId: string;
  sessionType?: SessionType;
  isSubstitute?: boolean;
  originalTeacherId?: string;
}

export interface AlternativeSlotSuggestion {
  day: DayOfWeek;
  slotIndex: number;
  slotLabel: string;
  roomId: string;
  roomCode: string;
  roomCapacity: number;
  createsGap: boolean;
}

export type ConflictCategory =
  | 'teacher_clash'
  | 'student_clash'
  | 'room_clash'
  | 'capacity_mismatch'
  | 'workload_imbalance'
  | 'free_gap'
  | 'teacher_unavailable'
  | 'lab_equipment';

export interface ScheduleConflict {
  id: string;
  category: ConflictCategory;
  title: string;
  description: string;
  entryId?: string;
  teacherId?: string;
  suggestions?: AlternativeSlotSuggestion[];
}

export interface UnscheduledSubjectWarning {
  subjectId: string;
  code: string;
  name: string;
  departmentId: string;
  parentDepartmentId?: string;
  semester: number;
  shift: ShiftType;
  section: string;
  teacherId: string;
  expectedSessions: number;
  scheduledSessions: number;
  reason: string;
}

export interface VerificationReport {
  isValid: boolean;
  teacherClashes: number;
  studentClashes: number;
  roomClashes: number;
  capacityMismatches: number;
  freeGaps: number;
  labMismatches: number;
  labEquipmentMismatches: number;
  shiftMismatches: number;
  availabilityViolations: number;
  dailyLimitViolations: number;
  workloadImbalanceCount: number;
  avgTeacherWeeklyLoad: number;
  minTeacherWeeklyLoad: number;
  maxTeacherWeeklyLoad: number;
  totalScheduledSessions: number;
  morningSessions: number;
  eveningSessions: number;
  labSessions: number;
  unscheduledSessions: number;
  unscheduledSubjects?: UnscheduledSubjectWarning[];
  conflicts?: ScheduleConflict[];
  generatedAt: string;
}

export interface AbsentRecord {
  id: string;
  teacherId: string;
  date: string;
  day: DayOfWeek;
  reason: string;
  createdAt: string;
}

// ============================================================================
// University ERP Extension Types (Admissions, Students, Fees/Exams,
// Attendance, Notices, Dynamic Shifts, Time-Bound Unique Feedback)
// ============================================================================

export interface AdmissionDocumentStatus {
  transcript: boolean;
  idCard: boolean;
  photo: boolean;
}

export type AdmissionStatus = 'Pending' | 'Eligible' | 'Selected' | 'Rejected' | 'Waitlisted';

export type FeeStatus = 'Paid' | 'Unpaid';

export interface FeeVoucher {
  challanNumber: string;
  amount: number;
  dueDate: string;
  issuedAt: string;
  status: FeeStatus;
  paidAt?: string | null;
}

export interface AdmissionApplication {
  id: string;
  applicationCode: string;
  trackingId?: string;
  fullName: string;
  fatherName?: string;
  email: string;
  phone: string;
  cnicOrId: string;
  departmentId: string;
  campusId?: string | null;
  preferredShift: ShiftType;
  marksObtained: number;
  totalMarks: number;
  percentage: number;
  meritScore?: number;
  minRequiredPercentage: number;
  documentsSubmitted: AdmissionDocumentStatus;
  documentsVerified: boolean;
  meritRank?: number | null;
  status: AdmissionStatus;
  assignedClassId?: string | null;
  assignedSectionId?: string | null;
  assignedRollNumber?: string | null;
  feeVoucher?: FeeVoucher | null;
  onboardedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  processedAt?: string | null;
}

export interface StudentAccount {
  id: string;
  rollNumber: string;
  studentNumber?: string;
  trackingId?: string;
  name: string;
  fatherName?: string;
  email: string;
  departmentId: string;
  campusId?: string | null;
  classId: string;
  sectionId: string;
  semester: number;
  section: string;
  shift: ShiftType;
  admissionApplicationId?: string | null;
  feeStatus: FeeStatus;
  feeAmount: number;
  feeDueDate: string;
  feePaidAt?: string | null;
  challanNumber: string;
  onboardedAt?: string | null;
  academicTag?: CourseRegistrationTag;
  retakeSubjectIds?: string[];
  status: 'Active' | 'Inactive' | 'Graduated';
  passwordVersion?: number;
  /** Only populated on authorized Department Admin (own dept) / Super Admin responses */
  generatedPassword?: string;
  createdAt: string;
}

export interface SelectiveDeleteOptions {
  teachers: boolean;
  students: boolean;
  departmentsAndSections: boolean;
  subjectsAndLabs: boolean;
  timetable: boolean;
  exams: boolean;
}

export type CourseRegistrationTag = 'Regular' | 'Repeater' | 'Improver';

export interface RegisteredCourseItem {
  subjectId: string;
  code: string;
  name: string;
  creditHours: number;
  tag: CourseRegistrationTag;
  semester: number;
}

export interface StudentCourseRegistration {
  studentId: string;
  academicTerm: string;
  maxCreditHours: number;
  totalCredits: number;
  courses: RegisteredCourseItem[];
  updatedAt: string;
}

export interface QrAttendanceSession {
  id: string;
  token: string;
  teacherId: string;
  teacherName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string;
  classId: string;
  sectionId: string;
  semester: number;
  section: string;
  slotIndex: number;
  day: DayOfWeek;
  date: string;
  roomId?: string | null;
  createdAt: string;
  expiresAt: string;
  rotationSeconds: number;
  verifiedStudentIds: string[];
}

export interface ExamSeatingEntry {
  id: string;
  examId: string;
  examDate: string;
  examTime: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string;
  classId?: string | null;
  semester: number;
  section?: string | null;
  roomCode: string;
  seatNumber: number;
  studentId: string;
  rollNumber: string;
  studentName: string;
}

export interface ClassMediaDocument {
  id: string;
  kind: 'timetable' | 'exam_datesheet';
  fileType: 'image' | 'pdf';
  title: string;
  departmentId: string;
  classId?: string | null;
  semester: number;
  /** Target section letter ('A', 'B', etc.) or 'All' for all sections of that cohort */
  section: string;
  shift?: ShiftType | 'All';
  examType?: 'Midterm' | 'Final' | 'Practical';
  mimeType: string;
  dataUrl: string;
  fileSizeBytes: number;
  notes?: string;
  uploadedBy: string;
  createdAt: string;
}

export interface MobilePushAlert {
  id: string;
  title: string;
  message: string;
  category:
    | 'schedule_change'
    | 'room_change'
    | 'cancel'
    | 'extra_class'
    | 'onboarding'
    | 'fee'
    | 'exam';
  departmentId?: string | null;
  section?: string | null;
  semester?: number | null;
  targetRole: 'All' | 'Students' | 'Teachers';
  whatsappText: string;
  createdBy: string;
  createdAt: string;
}

export interface SemesterPackageSummary {
  academicTerm: string;
  startDate: string;
  endDate: string;
  subjectsCount: number;
  totalCreditHours?: number;
  timetableSessions: number;
  examCount: number;
  assignedRollNumber: string;
  sectionName: string;
  shift: ShiftType;
  syllabusSummary?: string;
}

export interface ExamNotification {
  id: string;
  title: string;
  examType: 'Midterm' | 'Final' | 'Practical';
  departmentId: string;
  classId?: string | null;
  semester: number;
  /** Target section letter ('A', 'B', ...) or 'All'/undefined for all cohort sections */
  section?: string | null;
  subjectId?: string | null;
  subjectCode: string;
  subjectName: string;
  examDate: string;
  examTime: string;
  roomOrHall: string;
  instructions?: string;
  createdBy: string;
  createdAt: string;
}

export interface FeedbackWindowConfig {
  isOpen: boolean;
  title: string;
  academicTerm: string;
  startsAt: string;
  endsAt: string;
  updatedBy?: string;
  updatedAt?: string;
}

export type AttendanceStatus = 'Present' | 'Absent' | 'Late';

export interface AttendanceEntryItem {
  studentId: string;
  rollNumber: string;
  studentName: string;
  status: AttendanceStatus;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  departmentId: string;
  classId: string;
  sectionId: string;
  semester: number;
  section: string;
  subjectId: string;
  subjectCode?: string;
  subjectName?: string;
  teacherId: string;
  slotIndex: number;
  entries: AttendanceEntryItem[];
  markedBy: string;
  createdAt: string;
}

export type NoticeCategory = 'General' | 'Academic' | 'Exam' | 'Fee' | 'Admission';
export type NoticeAudience = 'All' | 'Students' | 'Teachers' | 'Department';

export interface NoticeItem {
  id: string;
  title: string;
  body: string;
  category: NoticeCategory;
  audience: NoticeAudience;
  departmentId?: string | null;
  isPinned?: boolean;
  postedBy: string;
  createdAt: string;
}

export interface StudentPortalData {
  student: StudentAccount;
  department: Department | null;
  academicClass: AcademicClass | null;
  sectionObj: ClassSection | null;
  timetable: TimetableEntry[];
  subjects: Subject[];
  teachers: Teacher[];
  rooms: Room[];
  attendanceSummary: Array<{
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    totalClasses: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    percentage: number;
  }>;
  attendanceRecords: AttendanceRecord[];
  feeAlerts: NotificationLogEntry[];
  /** Strictly empty when student.feeStatus !== 'Paid' */
  examNotifications: ExamNotification[];
  /** Strictly null when student.feeStatus !== 'Paid' */
  rollNumberSlip: {
    slipNumber: string;
    studentName: string;
    rollNumber: string;
    departmentName: string;
    semester: number;
    section: string;
    shift: ShiftType;
    academicTerm: string;
    exams: ExamNotification[];
    issuedAt: string;
  } | null;
  examAccessBlocked: boolean;
  examBlockReason: string | null;
  notices: NoticeItem[];
  courseRegistration?: StudentCourseRegistration | null;
  examSeatingPlan?: ExamSeatingEntry[];
  mobileAlerts?: MobilePushAlert[];
  semesterPackage?: SemesterPackageSummary | null;
  /** Admin-uploaded timetable images/PDFs strictly matching this student's class/section */
  timetableMedia?: ClassMediaDocument[];
  /** Admin-uploaded exam date sheet images/PDFs strictly matching this student's class/section (empty if Unpaid) */
  examMedia?: ClassMediaDocument[];
}

export interface AppState {
  universityName?: string;
  universityShortName?: string;
  universityTagline?: string;
  logoDataUrl?: string;
  brandPrimaryColor?: string;
  brandAccentColor?: string;
  academicTerm?: string;
  shiftConfig?: ShiftConfig;
  dynamicTimeSlots?: TimeSlot[];
  maxSectionCapacity?: number;
  admissionsOpen?: boolean;
  admissionPortalUrl?: string;
  meritListUrl?: string;
  semesterStartDate?: string;
  semesterEndDate?: string;
  campuses?: Campus[];
  saasPlan?: SaasPlanConfig;
  departments: Department[];
  classes?: AcademicClass[];
  sections?: ClassSection[];
  semestersCount: number;
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  timetable: TimetableEntry[];
  verification: VerificationReport;
  absentRecords: AbsentRecord[];
  feedbackWindow?: FeedbackWindowConfig;
  notices?: NoticeItem[];
  students?: StudentAccount[];
  admissions?: AdmissionApplication[];
  attendanceRecords?: AttendanceRecord[];
  courseRegistrations?: StudentCourseRegistration[];
  qrSessions?: QrAttendanceSession[];
  examSeatingPlan?: ExamSeatingEntry[];
  mobileAlerts?: MobilePushAlert[];
  timetableMedia?: ClassMediaDocument[];
  examMedia?: ClassMediaDocument[];
}

export type ActiveTab =
  | 'dashboard'
  | 'timetable'
  | 'manage'
  | 'substitute'
  | 'admissions'
  | 'fees'
  | 'attendance'
  | 'notices'
  | 'admins'
  | 'audit'
  | 'notifications'
  | 'backup'
  | 'feedback';

export type UserRole = 'admin' | 'teacher' | 'student';

export type RbacRole = 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN' | 'TEACHER' | 'STUDENT';

export interface DepartmentAdminPermissions {
  manageTeachers: boolean;
  manageSubjects: boolean;
  manageRooms: boolean;
  generateTimetable: boolean;
  rescheduleTimetable: boolean;
  manageSubstitutes: boolean;
  viewReports: boolean;
}

export const DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS: DepartmentAdminPermissions = {
  manageTeachers: true,
  manageSubjects: true,
  manageRooms: true,
  generateTimetable: true,
  rescheduleTimetable: true,
  manageSubstitutes: true,
  viewReports: true,
};

export interface AdminAccountSummary {
  id: string;
  email: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN';
  assignedDepartmentIds: string[];
  primaryDepartmentId?: string | null;
  permissions: DepartmentAdminPermissions;
  isActive: boolean;
  passwordVersion?: number;
  /** Only populated for authorized Super Admin credential views */
  generatedPassword?: string;
  lastLoginAt?: string | null;
  createdAt?: string | null;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorEmail?: string | null;
  actorRole: 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN';
  action: string;
  targetType: string;
  targetId?: string | null;
  departmentId?: string | null;
  details: string;
  createdAt: string;
}

export interface AuthSession {
  role: UserRole;
  rbacRole?: RbacRole;
  adminUserId?: string;
  fullName?: string;
  token?: string;
  departmentId?: string;
  departmentName?: string;
  allowedDepartmentIds?: string[];
  permissions?: DepartmentAdminPermissions;
  isRegistrar?: boolean;
  userEmail?: string;
  authProvider?: 'google' | 'department';
  teacherId?: string;
  teacherName?: string;
  studentId?: string;
  rollNumber?: string;
  studentName?: string;
  classId?: string;
  sectionId?: string;
  semester?: number;
  section?: string;
  shift?: ShiftType;
}

export type NotificationRecipientRole =
  | 'SUPER_ADMIN'
  | 'DEPARTMENT_ADMIN'
  | 'TEACHER'
  | 'STUDENT';

export type NotificationDeliveryStatus = 'sent' | 'queued_no_smtp' | 'failed';

export interface NotificationLogEntry {
  id: string;
  recipientRole: NotificationRecipientRole;
  recipientId?: string | null;
  recipientName: string;
  recipientEmail?: string | null;
  departmentId?: string | null;
  eventType: string;
  subject: string;
  message: string;
  deliveryStatus: NotificationDeliveryStatus;
  deliveryMode: 'smtp' | 'outbox';
  errorMessage?: string | null;
  actorName?: string | null;
  createdAt: string;
}

export interface SmtpStatusSummary {
  configured: boolean;
  fromAddress?: string;
}

export interface NotificationDirectoryRecipient {
  role: NotificationRecipientRole;
  id: string;
  name: string;
  email?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
}

export interface BackupSnapshotMeta {
  id: string;
  label: string;
  reason: 'manual' | 'pre_restore';
  createdBy: string;
  createdAt: string;
  sizeBytes: number;
  counts: {
    departments: number;
    classes: number;
    sections: number;
    teachers: number;
    rooms: number;
    subjects: number;
    timetable: number;
    absentRecords: number;
    adminUsers: number;
    auditLogs: number;
    notificationLogs: number;
    teacherFeedback: number;
  };
}

export interface TeacherFeedbackEntry {
  id: string;
  teacherId: string;
  teacherName: string;
  departmentId: string;
  subjectId?: string | null;
  subjectCode?: string | null;
  subjectName?: string | null;
  academicTerm?: string | null;
  submittedByStudentId?: string | null;
  rating: number;
  clarityRating?: number;
  punctualityRating?: number;
  comment: string;
  studentName?: string | null;
  studentRollNumber?: string | null;
  isAnonymous: boolean;
  semester?: number | null;
  section?: string | null;
  createdAt: string;
}

export interface TeacherRatingSummary {
  teacherId: string;
  teacherName: string;
  employeeCode: string;
  departmentId: string;
  reviewCount: number;
  avgRating: number;
  avgClarity: number;
  avgPunctuality: number;
}
