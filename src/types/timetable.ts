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

export const TIME_SLOTS: TimeSlot[] = [
  // Morning Shift (09:00 AM – 12:00 PM)
  { index: 0, shift: 'Morning', label: '09:00 – 09:45', startTime: '09:00 AM', endTime: '09:45 AM' },
  { index: 1, shift: 'Morning', label: '09:45 – 10:30', startTime: '09:45 AM', endTime: '10:30 AM' },
  { index: 2, shift: 'Morning', label: '10:30 – 11:15', startTime: '10:30 AM', endTime: '11:15 AM' },
  { index: 3, shift: 'Morning', label: '11:15 – 12:00', startTime: '11:15 AM', endTime: '12:00 PM' },
  // Evening Shift (01:00 PM – 04:00 PM)
  { index: 4, shift: 'Evening', label: '01:00 – 01:45', startTime: '01:00 PM', endTime: '01:45 PM' },
  { index: 5, shift: 'Evening', label: '01:45 – 02:30', startTime: '01:45 PM', endTime: '02:30 PM' },
  { index: 6, shift: 'Evening', label: '02:30 – 03:15', startTime: '02:30 PM', endTime: '03:15 PM' },
  { index: 7, shift: 'Evening', label: '03:15 – 04:00', startTime: '03:15 PM', endTime: '04:00 PM' },
];

export type RoomType = 'Lecture Hall' | 'Lab' | 'Computer Lab' | 'Physics Lab';

export interface Department {
  id: string;
  code: string;
  name: string;
  faculty: 'Science' | 'Arts';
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
  unavailableDays?: DayOfWeek[];
  unavailableSlots?: number[];
  preferredDays?: DayOfWeek[];
  preferredSlots?: number[];
  preferenceNotes?: string;
  preferredSubjects?: string[];
}

export interface Room {
  id: string;
  code: string;
  name: string;
  type: RoomType;
  capacity: number;
  building: string;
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
  name: string;
  enrolledStudents: number;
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

export interface AppState {
  universityName?: string;
  universityShortName?: string;
  universityTagline?: string;
  logoDataUrl?: string;
  brandPrimaryColor?: string;
  brandAccentColor?: string;
  academicTerm?: string;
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
}

export type ActiveTab =
  | 'dashboard'
  | 'timetable'
  | 'manage'
  | 'substitute'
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
}

export type NotificationRecipientRole = 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN' | 'TEACHER';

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
