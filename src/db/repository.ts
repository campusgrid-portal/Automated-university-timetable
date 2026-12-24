import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
  DEFAULT_SHIFT_CONFIG,
  computeDynamicTimeSlots,
  getEffectiveTimeSlots,
  type AbsentRecord,
  type AcademicClass,
  type AdminAccountSummary,
  type AdmissionApplication,
  type AppState,
  type AttendanceEntryItem,
  type AttendanceRecord,
  type AuditLogEntry,
  type BackupSnapshotMeta,
  type Campus,
  type ClassMediaDocument,
  type ClassSection,
  type CourseRegistrationTag,
  type DayOfWeek,
  type Department,
  type DepartmentAdminPermissions,
  type ExamNotification,
  type ExamSeatingEntry,
  type FeedbackWindowConfig,
  type FeeStatus,
  type MobilePushAlert,
  type NoticeAudience,
  type NoticeCategory,
  type NoticeItem,
  type NotificationDirectoryRecipient,
  type NotificationLogEntry,
  type NotificationRecipientRole,
  type QrAttendanceSession,
  type Room,
  type RoomType,
  type SaasPlanConfig,
  type SectionStudent,
  type SemesterPackageSummary,
  type ShiftConfig,
  type ShiftType,
  type StudentAccount,
  type StudentCourseRegistration,
  type StudentPortalData,
  type Subject,
  type SubjectCategory,
  TIME_SLOTS,
  type Teacher,
  type TeacherFeedbackEntry,
  type TeacherRatingSummary,
  type TeacherShift,
  type TimetableEntry,
} from '../types/timetable.ts';
import {
  DEFAULT_STUDENT_PASSWORD_HINT,
  buildStudentPortalSnapshot,
  generateClashFreeExamDatesheetAndSeating,
  getSubjectCreditBreakdown,
  normalizeShiftConfig,
  onboardPaidStudentFromApplication,
  parseAdmissionsFromPayload,
  runAutomatedMeritSelectionEngine,
  validateAndBuildCourseRegistration,
  validateTimeBoundUniqueFeedback,
} from '../utils/erpEngine.ts';
import {
  QR_GRACE_WINDOW_MS,
  computeAdminGeneratedPassword,
  computeStudentRollPassword,
  inferDefaultRoomBlock,
  inferDefaultRoomFloor,
  normalizeQrToken,
} from '../utils/credentials.ts';
import {
  findAlternativeSlotsForEntry,
  generateTimetable,
  isSubjectAssignedToDepartment,
  isTeacherAvailableAt,
  verifyTimetable,
} from '../utils/scheduler.ts';
import {
  applyDatasetBundleToState,
  normalizeDatasetInput,
  type DatasetEntityCategory,
} from '../utils/datasetImporter.ts';
import { buildErpSeedData, getRichUniversitySeed } from '../utils/seedData.ts';
import { injectBsit5eIntoDatabase } from '../utils/bsit5eData.ts';

const SEMESTERS_COUNT = 8;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE_PATH = path.resolve(DATA_DIR, 'campusgrid-db.json');
const DB_TMP_PATH = path.resolve(DATA_DIR, 'campusgrid-db.json.tmp');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const SAFE_BACKUP_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

const DEFAULT_DEPARTMENTS: Department[] = [
  { id: 'dept-cs', code: 'CS', name: 'Computer Science', faculty: 'Science' },
  { id: 'dept-phy', code: 'PHY', name: 'Physics', faculty: 'Science' },
  { id: 'dept-eng', code: 'ENG', name: 'English', faculty: 'Arts' },
  { id: 'dept-eco', code: 'ECO', name: 'Economics', faculty: 'Arts' },
];

const DEFAULT_ROOMS: Room[] = [
  {
    id: 'rm-lh-101',
    code: 'LH-101',
    name: 'Main Lecture Hall 101',
    type: 'Lecture Hall',
    capacity: 70,
    building: 'Academic Block A',
    equipment: ['Projector', 'Smart Board'],
    isOperational: true,
  },
  {
    id: 'rm-lh-102',
    code: 'LH-102',
    name: 'Main Lecture Hall 102',
    type: 'Lecture Hall',
    capacity: 65,
    building: 'Academic Block A',
    equipment: ['Projector'],
    isOperational: true,
  },
  {
    id: 'rm-cs-lab1',
    code: 'CS-LAB-1',
    name: 'Computing Lab 1',
    type: 'Computer Lab',
    capacity: 45,
    building: 'CS Block',
    equipment: ['Workstations', 'Projector'],
    isOperational: true,
    departmentId: 'dept-cs',
  },
  {
    id: 'rm-phy-lab1',
    code: 'PHY-LAB-1',
    name: 'Physics Lab 1',
    type: 'Physics Lab',
    capacity: 40,
    building: 'Science Block',
    equipment: ['Optics Bench', 'Oscilloscopes'],
    isOperational: true,
    departmentId: 'dept-phy',
  },
];

const DEFAULT_PASSWORDS: Record<string, string> = {
  'dept-cs': 'cs@1234',
  'dept-phy': 'phy@1234',
  'dept-eng': 'eng@1234',
  'dept-eco': 'eco@1234',
};

interface StoredAdminUser {
  id: string;
  email: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN';
  passwordHash: string;
  assignedDepartmentIds: string[];
  primaryDepartmentId?: string | null;
  permissions: DepartmentAdminPermissions;
  isActive: boolean;
  passwordVersion?: number;
  generatedPassword?: string;
  lastLoginAt?: string | null;
  createdAt?: string | null;
  createdBy?: string | null;
}

interface StoredAdminSession {
  token: string;
  adminUserId?: string | null;
  role: 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN';
  departmentId: string;
  departmentName: string;
  allowedDepartmentIds: string[];
  email?: string | null;
  fullName?: string | null;
  isRegistrar: boolean;
  createdAt: string;
}

interface StoredDepartmentRecord extends Department {
  passwordHash: string;
  createdAt: string;
}

interface StoredUniversitySettings {
  universityName: string;
  universityShortName: string;
  universityTagline: string;
  logoDataUrl: string;
  brandPrimaryColor: string;
  brandAccentColor: string;
  academicTerm: string;
  semestersCount: number;
  shiftConfig?: ShiftConfig;
  maxSectionCapacity?: number;
  admissionsOpen?: boolean;
  admissionPortalUrl?: string;
  meritListUrl?: string;
  semesterStartDate?: string;
  semesterEndDate?: string;
  saasPlan?: SaasPlanConfig;
  isWorkspaceEmptyCleared?: boolean;
  bsit5eSeeded?: boolean;
  stateVersion: number;
  updatedAt: string;
}

interface StoredStudentRecord extends StudentAccount {
  passwordHash: string;
}

interface StoredStudentSession {
  token: string;
  studentId: string;
  rollNumber: string;
  createdAt: string;
}

interface CampusGridDatabase {
  settings: StoredUniversitySettings;
  campuses?: Campus[];
  departments: StoredDepartmentRecord[];
  classes: AcademicClass[];
  sections: ClassSection[];
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  timetable: TimetableEntry[];
  absentRecords: AbsentRecord[];
  adminUsers: StoredAdminUser[];
  adminSessions: StoredAdminSession[];
  auditLogs: AuditLogEntry[];
  notificationLogs: NotificationLogEntry[];
  teacherFeedback: TeacherFeedbackEntry[];
  students?: StoredStudentRecord[];
  studentSessions?: StoredStudentSession[];
  admissions?: AdmissionApplication[];
  examNotifications?: ExamNotification[];
  feedbackWindow?: FeedbackWindowConfig;
  attendanceRecords?: AttendanceRecord[];
  notices?: NoticeItem[];
  courseRegistrations?: StudentCourseRegistration[];
  qrSessions?: QrAttendanceSession[];
  examSeatingPlan?: ExamSeatingEntry[];
  mobileAlerts?: MobilePushAlert[];
  timetableMedia?: ClassMediaDocument[];
  examMedia?: ClassMediaDocument[];
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function hashLegacySha256(password: string): string {
  return crypto.createHash('sha256').update(`campusgrid-salt:${password}`).digest('hex');
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  try {
    if (storedHash.startsWith('scrypt:')) {
      const parts = storedHash.split(':');
      if (parts.length !== 3) return false;
      const [, salt, expectedHex] = parts;
      const actualBuf = crypto.scryptSync(password, salt, 64);
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (actualBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(actualBuf, expectedBuf);
    }
    const legacyBuf = Buffer.from(hashLegacySha256(password), 'hex');
    const storedBuf = Buffer.from(storedHash, 'hex');
    if (legacyBuf.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(legacyBuf, storedBuf);
  } catch {
    return false;
  }
}

export function normalizeTeacherShift(value: unknown): TeacherShift {
  if (value === 'Morning' || value === 'Evening' || value === 'Both') return value;
  return 'Both';
}

export function normalizeSubjectShift(value: unknown): ShiftType {
  return value === 'Evening' ? 'Evening' : 'Morning';
}

function normalizePermissions(
  input?: Partial<DepartmentAdminPermissions> | null
): DepartmentAdminPermissions {
  return {
    manageTeachers: input?.manageTeachers ?? true,
    manageSubjects: input?.manageSubjects ?? true,
    manageRooms: input?.manageRooms ?? true,
    generateTimetable: input?.generateTimetable ?? true,
    rescheduleTimetable: input?.rescheduleTimetable ?? true,
    manageSubstitutes: input?.manageSubstitutes ?? true,
    viewReports: input?.viewReports ?? true,
  };
}

function formatSemesterOrdinal(sem: number): string {
  const mod100 = sem % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${sem}th`;
  if (sem % 10 === 1) return `${sem}st`;
  if (sem % 10 === 2) return `${sem}nd`;
  if (sem % 10 === 3) return `${sem}rd`;
  return `${sem}th`;
}

function normalizeSectionName(raw?: string | null): string {
  const trimmed = (raw || 'A').trim();
  if (!trimmed) return 'A';
  if (/^[a-z]$/i.test(trimmed)) return trimmed.toUpperCase();
  return trimmed;
}

function buildSeedDatabase(): CampusGridDatabase {
  const now = new Date().toISOString();
  const richSeed = getRichUniversitySeed();
  const depts: StoredDepartmentRecord[] = richSeed.departments.map((d) => ({
    ...d,
    passwordHash: hashPasswordScrypt(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
    createdAt: now,
  }));

  const defaultStuHash = hashPasswordScrypt(DEFAULT_STUDENT_PASSWORD_HINT);
  const dbObj: CampusGridDatabase = {
    settings: {
      universityName: 'CampusGrid University',
      universityShortName: 'CG',
      universityTagline: 'University Academic Scheduling ERP',
      logoDataUrl: '',
      brandPrimaryColor: '#0F294A',
      brandAccentColor: '#D97706',
      academicTerm: 'Fall 2026',
      semestersCount: SEMESTERS_COUNT,
      shiftConfig: richSeed.erp.shiftConfig,
      stateVersion: 5,
      updatedAt: now,
    },
    departments: depts,
    classes: richSeed.classes,
    sections: richSeed.sections,
    teachers: richSeed.teachers,
    rooms: richSeed.rooms.map((r) => ({ ...r })),
    subjects: richSeed.subjects,
    timetable: richSeed.timetable,
    absentRecords: [],
    adminUsers: [],
    adminSessions: [],
    auditLogs: [],
    notificationLogs: [],
    teacherFeedback: [],
    students: richSeed.erp.students.map((s) => ({ ...s, passwordHash: defaultStuHash })),
    studentSessions: [],
    admissions: richSeed.erp.admissions,
    examNotifications: richSeed.erp.examNotifications,
    feedbackWindow: richSeed.erp.feedbackWindow,
    attendanceRecords: richSeed.erp.attendanceRecords,
    notices: richSeed.erp.notices,
  };

  syncAdminAndCohortMigrations(dbObj);
  return dbObj;
}

function syncAdminAndCohortMigrations(dbObj: CampusGridDatabase): boolean {
  let dirty = false;

  if (!dbObj.settings) {
    dbObj.settings = {
      universityName: 'CampusGrid University',
      universityShortName: 'CG',
      universityTagline: 'University Academic Scheduling ERP',
      logoDataUrl: '',
      brandPrimaryColor: '#0F294A',
      brandAccentColor: '#D97706',
      academicTerm: 'Fall 2026',
      semestersCount: SEMESTERS_COUNT,
      stateVersion: 5,
      updatedAt: new Date().toISOString(),
    };
    dirty = true;
  }

  if (!Array.isArray(dbObj.classes)) {
    dbObj.classes = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.sections)) {
    dbObj.sections = [];
    dirty = true;
  }
  if (
    !dbObj.settings.isWorkspaceEmptyCleared &&
    dbObj.teachers.length === 0 &&
    dbObj.subjects.length === 0 &&
    dbObj.timetable.length === 0
  ) {
    const richSeed = getRichUniversitySeed();
    const nowIso = new Date().toISOString();
    const existingDeptIds = new Set(dbObj.departments.map((d) => d.id));
    for (const d of richSeed.departments) {
      if (!existingDeptIds.has(d.id)) {
        dbObj.departments.push({
          ...d,
          passwordHash: hashPasswordScrypt(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
          createdAt: nowIso,
        });
      }
    }
    dbObj.classes = richSeed.classes;
    dbObj.sections = richSeed.sections;
    dbObj.teachers = richSeed.teachers;
    dbObj.rooms = richSeed.rooms.map((r) => ({ ...r }));
    dbObj.subjects = richSeed.subjects;
    dbObj.timetable = richSeed.timetable;
    const defHash = hashPasswordScrypt(DEFAULT_STUDENT_PASSWORD_HINT);
    dbObj.students = richSeed.erp.students.map((s) => ({ ...s, passwordHash: defHash }));
    dbObj.attendanceRecords = richSeed.erp.attendanceRecords;
    dirty = true;
  }
  if (!Array.isArray(dbObj.adminUsers)) {
    dbObj.adminUsers = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.adminSessions)) {
    dbObj.adminSessions = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.auditLogs)) {
    dbObj.auditLogs = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.notificationLogs)) {
    dbObj.notificationLogs = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.teacherFeedback)) {
    dbObj.teacherFeedback = [];
    dirty = true;
  }
  if (!dbObj.settings.shiftConfig) {
    dbObj.settings.shiftConfig = { ...DEFAULT_SHIFT_CONFIG };
    dirty = true;
  }
  if (dbObj.settings.isWorkspaceEmptyCleared) {
    if (!Array.isArray(dbObj.students)) {
      dbObj.students = [];
      dirty = true;
    }
    if (!Array.isArray(dbObj.admissions)) {
      dbObj.admissions = [];
      dirty = true;
    }
    if (!Array.isArray(dbObj.examNotifications)) {
      dbObj.examNotifications = [];
      dirty = true;
    }
    if (!Array.isArray(dbObj.attendanceRecords)) {
      dbObj.attendanceRecords = [];
      dirty = true;
    }
    if (!Array.isArray(dbObj.notices)) {
      dbObj.notices = [];
      dirty = true;
    }
    if (!dbObj.feedbackWindow) {
      dbObj.feedbackWindow = buildErpSeedData({
        departments: [],
        classes: [],
        sections: [],
        subjects: [],
        teachers: [],
      }).feedbackWindow;
      dirty = true;
    }
  } else if (
    !Array.isArray(dbObj.students) ||
    !Array.isArray(dbObj.admissions) ||
    !Array.isArray(dbObj.examNotifications) ||
    !dbObj.feedbackWindow ||
    !Array.isArray(dbObj.attendanceRecords) ||
    !Array.isArray(dbObj.notices)
  ) {
    const seededErp = buildErpSeedData({
      departments: dbObj.departments,
      classes: dbObj.classes,
      sections: dbObj.sections,
      subjects: dbObj.subjects,
      teachers: dbObj.teachers,
    });
    if (!Array.isArray(dbObj.students)) {
      const defHash = hashPasswordScrypt(DEFAULT_STUDENT_PASSWORD_HINT);
      dbObj.students = seededErp.students.map((s) => ({ ...s, passwordHash: defHash }));
      dirty = true;
    }
    if (!Array.isArray(dbObj.studentSessions)) {
      dbObj.studentSessions = [];
      dirty = true;
    }
    if (!Array.isArray(dbObj.admissions)) {
      dbObj.admissions = seededErp.admissions;
      dirty = true;
    }
    if (!Array.isArray(dbObj.examNotifications)) {
      dbObj.examNotifications = seededErp.examNotifications;
      dirty = true;
    }
    if (!dbObj.feedbackWindow) {
      dbObj.feedbackWindow = seededErp.feedbackWindow;
      dirty = true;
    }
    if (!Array.isArray(dbObj.attendanceRecords)) {
      dbObj.attendanceRecords = seededErp.attendanceRecords;
      dirty = true;
    }
    if (!Array.isArray(dbObj.notices)) {
      dbObj.notices = seededErp.notices;
      dirty = true;
    }
  }
  if (!Array.isArray(dbObj.studentSessions)) {
    dbObj.studentSessions = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.campuses) || dbObj.campuses.length === 0) {
    dbObj.campuses = [
      {
        id: 'camp-main',
        code: 'MAIN',
        name: 'Main Campus',
        city: 'Islamabad',
        address: 'Sector H-12 Academic Complex',
        isActive: true,
      },
    ];
    dirty = true;
  }
  if (!dbObj.settings.saasPlan) {
    dbObj.settings.saasPlan = {
      planTier: 'Enterprise',
      status: 'Active',
      institutionCode: dbObj.settings.universityShortName || 'CGU',
      maxCampuses: 10,
      maxDepartments: 50,
      maxStudents: 15000,
      renewalDate: '2027-08-31',
    };
    dirty = true;
  }
  if (dbObj.settings.maxSectionCapacity === undefined) {
    dbObj.settings.maxSectionCapacity = dbObj.settings.shiftConfig?.maxSectionCapacity || 50;
    dirty = true;
  }
  if (dbObj.settings.admissionsOpen === undefined) {
    dbObj.settings.admissionsOpen = true;
    dirty = true;
  }
  if (dbObj.settings.admissionPortalUrl === undefined) {
    dbObj.settings.admissionPortalUrl = '';
    dirty = true;
  }
  if (!dbObj.settings.semesterStartDate) {
    dbObj.settings.semesterStartDate = '2026-09-07';
    dirty = true;
  }
  if (!dbObj.settings.semesterEndDate) {
    dbObj.settings.semesterEndDate = '2027-01-15';
    dirty = true;
  }
  if (!Array.isArray(dbObj.courseRegistrations)) {
    dbObj.courseRegistrations = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.qrSessions)) {
    dbObj.qrSessions = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.examSeatingPlan)) {
    dbObj.examSeatingPlan = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.mobileAlerts)) {
    dbObj.mobileAlerts = [];
    dirty = true;
  }

  // 1. Sync Super Admin password if SUPER_ADMIN_PASSWORD env var is present
  const envSuperPass = (process.env.SUPER_ADMIN_PASSWORD || '').trim();
  if (envSuperPass) {
    const existingSuper = dbObj.adminUsers.find((a) => a.role === 'SUPER_ADMIN');
    if (!existingSuper) {
      dbObj.adminUsers.push({
        id: 'adm-super-chancellor',
        email: 'superadmin@campusgrid.edu',
        fullName: 'University Super Admin',
        role: 'SUPER_ADMIN',
        passwordHash: hashPasswordScrypt(envSuperPass),
        assignedDepartmentIds: ['*'],
        primaryDepartmentId: null,
        permissions: DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
        isActive: true,
        createdAt: new Date().toISOString(),
        createdBy: 'system',
      });
      dirty = true;
    } else if (!verifyPasswordHash(envSuperPass, existingSuper.passwordHash)) {
      existingSuper.passwordHash = hashPasswordScrypt(envSuperPass);
      existingSuper.isActive = true;
      dirty = true;
    }
  }

  // 2. Ensure every department has an adminUsers row
  const usedEmails = new Set(dbObj.adminUsers.map((a) => a.email.toLowerCase()));
  for (const dept of dbObj.departments) {
    const alreadyMapped = dbObj.adminUsers.some(
      (a) =>
        a.role === 'DEPARTMENT_ADMIN' &&
        (a.primaryDepartmentId === dept.id || a.assignedDepartmentIds.includes(dept.id))
    );
    if (alreadyMapped) continue;

    let candidateEmail = `${dept.code.toLowerCase().replace(/[^a-z0-9]/g, '')}.admin@campusgrid.edu`;
    if (usedEmails.has(candidateEmail)) {
      candidateEmail = `${dept.id.toLowerCase()}.admin@campusgrid.edu`;
    }
    usedEmails.add(candidateEmail);

    dbObj.adminUsers.push({
      id: `adm-${dept.id}`,
      email: candidateEmail,
      fullName: `${dept.name} Admin`,
      role: 'DEPARTMENT_ADMIN',
      passwordHash:
        dept.passwordHash ||
        hashPasswordScrypt(DEFAULT_PASSWORDS[dept.id] || `${dept.code.toLowerCase()}@1234`),
      assignedDepartmentIds: [dept.id],
      primaryDepartmentId: dept.id,
      permissions: DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
      isActive: true,
      createdAt: new Date().toISOString(),
      createdBy: 'migration',
    });
    dirty = true;
  }

  if (!Array.isArray(dbObj.timetableMedia)) {
    dbObj.timetableMedia = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.examMedia)) {
    dbObj.examMedia = [];
    dirty = true;
  }

  if (!dbObj.settings.isWorkspaceEmptyCleared && !dbObj.settings.bsit5eSeeded) {
    const sc = dbObj.settings.shiftConfig;
    if (sc && sc.morningStart === '08:30' && sc.morningEnd === '12:00') {
      sc.morningEnd = '13:30';
      if (sc.eveningStart === '13:00') sc.eveningStart = '13:30';
      if (sc.eveningEnd === '16:30') sc.eveningEnd = '17:40';
    }
    const defHash = hashPasswordScrypt(DEFAULT_STUDENT_PASSWORD_HINT);
    dbObj.students = Array.isArray(dbObj.students) ? dbObj.students : [];
    injectBsit5eIntoDatabase({
      departments: dbObj.departments,
      classes: dbObj.classes,
      sections: dbObj.sections,
      teachers: dbObj.teachers,
      rooms: dbObj.rooms,
      subjects: dbObj.subjects,
      timetable: dbObj.timetable,
      students: dbObj.students,
      defaultStudentPasswordHash: defHash,
    });
    dbObj.settings.bsit5eSeeded = true;
    dirty = true;
  }

  return dirty;
}

let loadedDb: CampusGridDatabase | null = null;
let initPromise: Promise<CampusGridDatabase> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

async function persistDatabase(dbObj: CampusGridDatabase): Promise<void> {
  writeQueue = writeQueue.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });
    const serialized = JSON.stringify(dbObj, null, 2);
    await fs.promises.writeFile(DB_TMP_PATH, serialized, 'utf8');
    await fs.promises.rename(DB_TMP_PATH, DB_FILE_PATH);
  });
  await writeQueue;
}

async function getDb(): Promise<CampusGridDatabase> {
  if (loadedDb) return loadedDb;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });

    if (fs.existsSync(DB_FILE_PATH)) {
      try {
        const raw = await fs.promises.readFile(DB_FILE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<CampusGridDatabase> & {
          state?: AppState;
          passwordHashes?: Record<string, string>;
        };

        if (parsed && Array.isArray(parsed.departments) && parsed.settings) {
          const normalizedDb: CampusGridDatabase = {
            settings: parsed.settings,
            departments: parsed.departments as StoredDepartmentRecord[],
            classes: Array.isArray(parsed.classes) ? parsed.classes : [],
            sections: Array.isArray(parsed.sections) ? parsed.sections : [],
            teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
            rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
            subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
            timetable: Array.isArray(parsed.timetable) ? parsed.timetable : [],
            absentRecords: Array.isArray(parsed.absentRecords) ? parsed.absentRecords : [],
            adminUsers: Array.isArray(parsed.adminUsers) ? parsed.adminUsers : [],
            adminSessions: Array.isArray(parsed.adminSessions) ? parsed.adminSessions : [],
            auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
            notificationLogs: Array.isArray(parsed.notificationLogs) ? parsed.notificationLogs : [],
            teacherFeedback: Array.isArray(parsed.teacherFeedback) ? parsed.teacherFeedback : [],
            students: Array.isArray(parsed.students) ? parsed.students : undefined,
            studentSessions: Array.isArray(parsed.studentSessions) ? parsed.studentSessions : [],
            admissions: Array.isArray(parsed.admissions) ? parsed.admissions : undefined,
            examNotifications: Array.isArray(parsed.examNotifications)
              ? parsed.examNotifications
              : undefined,
            feedbackWindow: parsed.feedbackWindow,
            attendanceRecords: Array.isArray(parsed.attendanceRecords)
              ? parsed.attendanceRecords
              : undefined,
            notices: Array.isArray(parsed.notices) ? parsed.notices : undefined,
            campuses: Array.isArray(parsed.campuses) ? parsed.campuses : undefined,
            courseRegistrations: Array.isArray(parsed.courseRegistrations)
              ? parsed.courseRegistrations
              : [],
            qrSessions: Array.isArray(parsed.qrSessions) ? parsed.qrSessions : [],
            examSeatingPlan: Array.isArray(parsed.examSeatingPlan) ? parsed.examSeatingPlan : [],
            mobileAlerts: Array.isArray(parsed.mobileAlerts) ? parsed.mobileAlerts : [],
            timetableMedia: Array.isArray(parsed.timetableMedia) ? parsed.timetableMedia : [],
            examMedia: Array.isArray(parsed.examMedia) ? parsed.examMedia : [],
          };
          const migrated = syncAdminAndCohortMigrations(normalizedDb);
          loadedDb = normalizedDb;
          if (migrated) {
            await persistDatabase(loadedDb);
          }
          return loadedDb;
        }

        // Migrate legacy `{ state, passwordHashes }` JSON format if present
        if (parsed?.state?.departments?.length) {
          const now = new Date().toISOString();
          const legacyDepts: StoredDepartmentRecord[] = parsed.state.departments.map((d) => ({
            ...d,
            passwordHash:
              parsed.passwordHashes?.[d.id] ||
              hashPasswordScrypt(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
            createdAt: now,
          }));
          const migratedDb: CampusGridDatabase = {
            settings: {
              universityName: parsed.state.universityName || 'CampusGrid University',
              universityShortName: parsed.state.universityShortName || 'CG',
              universityTagline:
                parsed.state.universityTagline || 'University Academic Scheduling ERP',
              logoDataUrl: parsed.state.logoDataUrl || '',
              brandPrimaryColor: parsed.state.brandPrimaryColor || '#0F294A',
              brandAccentColor: parsed.state.brandAccentColor || '#D97706',
              academicTerm: parsed.state.academicTerm || 'Fall 2026',
              semestersCount: parsed.state.semestersCount || SEMESTERS_COUNT,
              stateVersion: 5,
              updatedAt: now,
            },
            departments: legacyDepts,
            classes: Array.isArray(parsed.state.classes) ? parsed.state.classes : [],
            sections: Array.isArray(parsed.state.sections) ? parsed.state.sections : [],
            teachers: Array.isArray(parsed.state.teachers) ? parsed.state.teachers : [],
            rooms: Array.isArray(parsed.state.rooms) ? parsed.state.rooms : [],
            subjects: Array.isArray(parsed.state.subjects) ? parsed.state.subjects : [],
            timetable: Array.isArray(parsed.state.timetable) ? parsed.state.timetable : [],
            absentRecords: Array.isArray(parsed.state.absentRecords)
              ? parsed.state.absentRecords
              : [],
            adminUsers: [],
            adminSessions: [],
            auditLogs: [],
            notificationLogs: [],
            teacherFeedback: [],
          };
          syncAdminAndCohortMigrations(migratedDb);
          loadedDb = migratedDb;
          await persistDatabase(loadedDb);
          return loadedDb;
        }
      } catch (err) {
        console.error('Could not parse existing JSON database, initializing fresh store:', err);
      }
    }

    loadedDb = buildSeedDatabase();
    await persistDatabase(loadedDb);
    return loadedDb;
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

function buildPublicAppState(dbObj: CampusGridDatabase): { version: number; state: AppState } {
  const mappedDepts: Department[] = dbObj.departments.map((d) => ({
    id: d.id,
    code: d.code,
    name: d.name,
    faculty: d.faculty === 'Arts' ? 'Arts' : 'Science',
  }));

  const mappedClasses: AcademicClass[] = [...dbObj.classes].sort(
    (a, b) =>
      a.departmentId.localeCompare(b.departmentId) ||
      a.semester - b.semester ||
      a.shift.localeCompare(b.shift) ||
      a.name.localeCompare(b.name)
  );

  const mappedSections: ClassSection[] = [...dbObj.sections].sort(
    (a, b) => a.classId.localeCompare(b.classId) || a.name.localeCompare(b.name)
  );

  const mappedTeachers: Teacher[] = [...dbObj.teachers]
    .map((t) => ({
      id: t.id,
      employeeCode: t.employeeCode,
      name: t.name,
      email: t.email || undefined,
      qualification: t.qualification || 'MS / MPhil',
      departmentId: t.departmentId,
      shift: normalizeTeacherShift(t.shift),
      maxLecturesPerDay: t.maxLecturesPerDay,
      maxLecturesPerWeek: t.maxLecturesPerWeek ?? (t.shift === 'Both' ? 16 : 12),
      maxCreditHoursPerSemester: t.maxCreditHoursPerSemester,
      unavailableDays: Array.isArray(t.unavailableDays) ? t.unavailableDays : [],
      unavailableSlots: Array.isArray(t.unavailableSlots) ? t.unavailableSlots : [],
      preferredDays: Array.isArray(t.preferredDays) ? t.preferredDays : [],
      preferredSlots: Array.isArray(t.preferredSlots) ? t.preferredSlots : [],
      preferenceNotes: t.preferenceNotes?.trim() || undefined,
      preferredSubjects: Array.isArray(t.preferredSubjects) ? t.preferredSubjects : [],
    }))
    .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode));

  const mappedRooms: Room[] = [...dbObj.rooms]
    .map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      type: (r.type as RoomType) || 'Lecture Hall',
      capacity: r.capacity,
      building: inferDefaultRoomBlock(r),
      floor: inferDefaultRoomFloor(r),
      departmentId: r.departmentId ?? null,
      equipment: Array.isArray(r.equipment) ? r.equipment : [],
      unavailableDays: Array.isArray(r.unavailableDays) ? r.unavailableDays : [],
      isOperational: r.isOperational !== false,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const mappedSubjects: Subject[] = [...dbObj.subjects]
    .map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      departmentId: s.departmentId,
      classId: s.classId || undefined,
      sectionId: s.sectionId || undefined,
      semester: s.semester,
      section: s.section || 'A',
      enrolledStudents: s.enrolledStudents,
      shift: normalizeSubjectShift(s.shift),
      subjectCategory: (s.subjectCategory as SubjectCategory) || 'Core',
      isLab: Boolean(s.isLab),
      labHoursPerWeek: s.isLab ? s.labHoursPerWeek : undefined,
      preferredLabType:
        s.preferredLabType === 'Physics Lab'
          ? ('Physics Lab' as const)
          : s.preferredLabType === 'Computer Lab'
          ? ('Computer Lab' as const)
          : undefined,
      requiredEquipment: s.requiredEquipment || undefined,
      hecCreditFormat: s.hecCreditFormat,
      theoryCredits: s.theoryCredits,
      labCredits: s.labCredits,
      creditHours:
        String(s.code || '').trim().toUpperCase() === 'BREAK' ||
        String(s.name || '').trim().toUpperCase().includes('JUMMAH BREAK')
          ? 0
          : s.creditHours,
      lecturesPerWeek: s.lecturesPerWeek,
      teacherId:
        String(s.code || '').trim().toUpperCase() === 'BREAK' ||
        String(s.name || '').trim().toUpperCase().includes('JUMMAH BREAK')
          ? ''
          : s.teacherId || '',
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const mappedEntries: TimetableEntry[] = dbObj.timetable.map((e) => ({
    id: e.id,
    departmentId: e.departmentId,
    classId: e.classId || undefined,
    sectionId: e.sectionId || undefined,
    semester: e.semester,
    section: e.section || 'A',
    shift: normalizeSubjectShift(e.shift),
    day: e.day as DayOfWeek,
    slotIndex: e.slotIndex,
    subjectId: e.subjectId,
    teacherId: e.teacherId || '',
    roomId: e.roomId,
    sessionType: e.sessionType,
    isSubstitute: Boolean(e.isSubstitute),
    originalTeacherId: e.originalTeacherId || undefined,
  }));

  const shiftConfig = dbObj.settings.shiftConfig || { ...DEFAULT_SHIFT_CONFIG };
  const dynamicTimeSlots = computeDynamicTimeSlots(shiftConfig);

  const verification = verifyTimetable({
    timetable: mappedEntries,
    teachers: mappedTeachers,
    rooms: mappedRooms,
    subjects: mappedSubjects,
    timeSlots: dynamicTimeSlots,
  });

  const publicStudents: StudentAccount[] = (dbObj.students || []).map(
    ({ passwordHash: _ignoredHash, generatedPassword: _ignoredGenPw, ...rest }) => rest
  );

  return {
    version: dbObj.settings.stateVersion || 5,
    state: {
      universityName: dbObj.settings.universityName || 'CampusGrid University',
      universityShortName: dbObj.settings.universityShortName || 'CG',
      universityTagline: dbObj.settings.universityTagline || 'University Academic Scheduling ERP',
      logoDataUrl: dbObj.settings.logoDataUrl || '',
      brandPrimaryColor: dbObj.settings.brandPrimaryColor || '#0F294A',
      brandAccentColor: dbObj.settings.brandAccentColor || '#D97706',
      academicTerm: dbObj.settings.academicTerm || 'Fall 2026',
      shiftConfig,
      dynamicTimeSlots,
      maxSectionCapacity: dbObj.settings.maxSectionCapacity ?? shiftConfig.maxSectionCapacity ?? 40,
      admissionsOpen: dbObj.settings.admissionsOpen !== false,
      admissionPortalUrl: dbObj.settings.admissionPortalUrl || '',
      meritListUrl: dbObj.settings.meritListUrl || '',
      semesterStartDate: dbObj.settings.semesterStartDate || '2026-09-07',
      semesterEndDate: dbObj.settings.semesterEndDate || '2027-01-15',
      campuses: [...(dbObj.campuses || [])],
      saasPlan: dbObj.settings.saasPlan,
      semestersCount: dbObj.settings.semestersCount || 8,
      departments: mappedDepts,
      classes: mappedClasses,
      sections: mappedSections,
      teachers: mappedTeachers,
      rooms: mappedRooms,
      subjects: mappedSubjects,
      timetable: mappedEntries,
      verification,
      absentRecords: [...dbObj.absentRecords],
      feedbackWindow: dbObj.feedbackWindow,
      notices: [...(dbObj.notices || [])],
      students: publicStudents,
      admissions: [...(dbObj.admissions || [])],
      attendanceRecords: [...(dbObj.attendanceRecords || [])],
      courseRegistrations: [...(dbObj.courseRegistrations || [])],
      qrSessions: [...(dbObj.qrSessions || [])],
      examSeatingPlan: [...(dbObj.examSeatingPlan || [])],
      mobileAlerts: [...(dbObj.mobileAlerts || [])],
      timetableMedia: [...(dbObj.timetableMedia || [])],
      examMedia: [...(dbObj.examMedia || [])],
    },
  };
}

function bumpVersion(dbObj: CampusGridDatabase) {
  dbObj.settings.stateVersion = (dbObj.settings.stateVersion || 5) + 1;
  dbObj.settings.updatedAt = new Date().toISOString();
}

function toAdminAccountSummary(user: StoredAdminUser): AdminAccountSummary {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN',
    assignedDepartmentIds: Array.isArray(user.assignedDepartmentIds)
      ? user.assignedDepartmentIds
      : [],
    primaryDepartmentId: user.primaryDepartmentId ?? null,
    permissions: normalizePermissions(user.permissions),
    isActive: user.isActive,
    passwordVersion: user.passwordVersion || 1,
    generatedPassword: user.generatedPassword,
    lastLoginAt: user.lastLoginAt || null,
    createdAt: user.createdAt || null,
  };
}

export async function loadFullState(): Promise<{ version: number; state: AppState }> {
  const dbObj = await getDb();
  return buildPublicAppState(dbObj);
}

export async function findAdminSessionInDb(token: string) {
  const dbObj = await getDb();
  const sessionRow = dbObj.adminSessions.find((s) => s.token === token);
  if (!sessionRow) return null;

  if (sessionRow.adminUserId) {
    const adminRow = dbObj.adminUsers.find((a) => a.id === sessionRow.adminUserId);
    if (!adminRow || !adminRow.isActive) {
      dbObj.adminSessions = dbObj.adminSessions.filter((s) => s.token !== token);
      await persistDatabase(dbObj);
      return null;
    }

    const isSuper = adminRow.role === 'SUPER_ADMIN';
    const allowed = isSuper
      ? ['*']
      : Array.isArray(adminRow.assignedDepartmentIds) && adminRow.assignedDepartmentIds.length > 0
      ? adminRow.assignedDepartmentIds
      : [sessionRow.departmentId];

    const primaryDept = isSuper
      ? 'all'
      : adminRow.primaryDepartmentId && allowed.includes(adminRow.primaryDepartmentId)
      ? adminRow.primaryDepartmentId
      : allowed[0];

    return {
      token: sessionRow.token,
      adminUserId: adminRow.id,
      rbacRole: (isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN') as
        | 'SUPER_ADMIN'
        | 'DEPARTMENT_ADMIN',
      fullName: adminRow.fullName,
      departmentId: primaryDept,
      departmentName: sessionRow.departmentName,
      allowedDepartmentIds: allowed,
      permissions: isSuper
        ? DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS
        : normalizePermissions(adminRow.permissions),
      isRegistrar: isSuper,
      email: adminRow.email,
    };
  }

  const isSuper = sessionRow.isRegistrar || sessionRow.role === 'SUPER_ADMIN';
  return {
    token: sessionRow.token,
    adminUserId: isSuper ? 'adm-super-chancellor' : `adm-${sessionRow.departmentId}`,
    rbacRole: (isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN') as
      | 'SUPER_ADMIN'
      | 'DEPARTMENT_ADMIN',
    fullName: sessionRow.fullName || sessionRow.departmentName,
    departmentId: sessionRow.departmentId,
    departmentName: sessionRow.departmentName,
    allowedDepartmentIds: isSuper
      ? ['*']
      : Array.isArray(sessionRow.allowedDepartmentIds) && sessionRow.allowedDepartmentIds.length > 0
      ? sessionRow.allowedDepartmentIds
      : [sessionRow.departmentId],
    permissions: DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
    isRegistrar: isSuper,
    email: sessionRow.email || undefined,
  };
}

export async function recordAuditLogInDb(entry: {
  actorId: string;
  actorName: string;
  actorEmail?: string | null;
  actorRole: 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN';
  action: string;
  targetType: string;
  targetId?: string | null;
  departmentId?: string | null;
  details: string;
}): Promise<void> {
  try {
    const dbObj = await getDb();
    dbObj.auditLogs.unshift({
      id: `log-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      actorId: entry.actorId,
      actorName: entry.actorName,
      actorEmail: entry.actorEmail || null,
      actorRole: entry.actorRole,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId || null,
      departmentId: entry.departmentId || null,
      details: entry.details,
      createdAt: new Date().toISOString(),
    });
    if (dbObj.auditLogs.length > 1000) {
      dbObj.auditLogs = dbObj.auditLogs.slice(0, 1000);
    }
    await persistDatabase(dbObj);
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export async function queryAuditLogsInDb(options?: {
  departmentIds?: string[];
  actorId?: string;
  limit?: number;
}): Promise<AuditLogEntry[]> {
  const dbObj = await getDb();
  const limit = Math.min(250, options?.limit || 150);
  return dbObj.auditLogs
    .filter((row) => {
      if (options?.actorId && row.actorId !== options.actorId) return false;
      if (options?.departmentIds && options.departmentIds.length > 0) {
        return Boolean(row.departmentId && options.departmentIds.includes(row.departmentId));
      }
      return true;
    })
    .slice(0, limit);
}

export async function getSuperAdminStatusInDb(): Promise<{ configured: boolean }> {
  const dbObj = await getDb();
  if ((process.env.SUPER_ADMIN_PASSWORD || '').trim()) {
    return { configured: true };
  }
  return {
    configured: dbObj.adminUsers.some((a) => a.role === 'SUPER_ADMIN'),
  };
}

export async function bootstrapSuperAdminInDb(payload: {
  fullName: string;
  email: string;
  password: string;
}) {
  const dbObj = await getDb();
  if ((process.env.SUPER_ADMIN_PASSWORD || '').trim()) {
    return {
      ok: false as const,
      status: 409,
      error: 'Super Admin password is already managed by server configuration.',
    };
  }

  if (dbObj.adminUsers.some((a) => a.role === 'SUPER_ADMIN')) {
    return {
      ok: false as const,
      status: 409,
      error: 'Super Admin account is already claimed. Please sign in.',
    };
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  if (dbObj.adminUsers.some((a) => a.email.toLowerCase() === normalizedEmail)) {
    return {
      ok: false as const,
      status: 409,
      error: 'That email is already assigned to another administrator account.',
    };
  }

  const adminId = 'adm-super-chancellor';
  const now = new Date().toISOString();
  dbObj.adminUsers.push({
    id: adminId,
    email: normalizedEmail,
    fullName: payload.fullName.trim(),
    role: 'SUPER_ADMIN',
    passwordHash: hashPasswordScrypt(payload.password),
    assignedDepartmentIds: ['*'],
    primaryDepartmentId: null,
    permissions: DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
    isActive: true,
    lastLoginAt: now,
    createdAt: now,
    createdBy: 'bootstrap',
  });

  const token = crypto.randomBytes(24).toString('hex');
  dbObj.adminSessions.push({
    token,
    adminUserId: adminId,
    role: 'SUPER_ADMIN',
    departmentId: 'all',
    departmentName: 'University Super Admin',
    allowedDepartmentIds: ['*'],
    email: normalizedEmail,
    fullName: payload.fullName.trim(),
    isRegistrar: true,
    createdAt: now,
  });

  await persistDatabase(dbObj);
  await recordAuditLogInDb({
    actorId: adminId,
    actorName: payload.fullName.trim(),
    actorEmail: normalizedEmail,
    actorRole: 'SUPER_ADMIN',
    action: 'BOOTSTRAP_SUPER_ADMIN',
    targetType: 'admin',
    targetId: adminId,
    details: `Initialized central Super Admin account (${normalizedEmail}).`,
  });

  return {
    ok: true as const,
    token,
    adminUserId: adminId,
    rbacRole: 'SUPER_ADMIN' as const,
    fullName: payload.fullName.trim(),
    email: normalizedEmail,
    departmentId: 'all',
    departmentName: 'University Super Admin',
    allowedDepartmentIds: ['*'],
    permissions: DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
    isRegistrar: true,
  };
}

export async function loginAdminInDb(payload: {
  email?: string;
  departmentId?: string;
  password: string;
}) {
  const dbObj = await getDb();
  const deptNameMap = new Map(dbObj.departments.map((d) => [d.id, d.name]));
  const now = new Date().toISOString();

  if (payload.email?.trim()) {
    const normalizedEmail = payload.email.trim().toLowerCase();
    const user = dbObj.adminUsers.find((a) => a.email.toLowerCase() === normalizedEmail);
    if (!user) {
      return { ok: false as const, status: 401, error: 'Invalid administrator email or password.' };
    }
    if (!user.isActive) {
      return {
        ok: false as const,
        status: 403,
        error: 'This administrator account has been deactivated by the Super Admin.',
      };
    }
    if (!verifyPasswordHash(payload.password, user.passwordHash)) {
      return { ok: false as const, status: 401, error: 'Invalid administrator email or password.' };
    }

    if (!user.passwordHash.startsWith('scrypt:')) {
      user.passwordHash = hashPasswordScrypt(payload.password);
    }
    user.lastLoginAt = now;

    const isSuper = user.role === 'SUPER_ADMIN';
    const allowedDepts = isSuper
      ? ['*']
      : (user.assignedDepartmentIds || []).filter((id) => deptNameMap.has(id));
    if (!isSuper && allowedDepts.length === 0) {
      return {
        ok: false as const,
        status: 403,
        error: 'No active departments are assigned to this administrator account.',
      };
    }

    const primaryDeptId = isSuper
      ? 'all'
      : user.primaryDepartmentId && allowedDepts.includes(user.primaryDepartmentId)
      ? user.primaryDepartmentId
      : allowedDepts[0];
    const departmentName = isSuper
      ? 'University Super Admin'
      : allowedDepts.map((id) => deptNameMap.get(id) || id).join(', ');
    const permissions = normalizePermissions(user.permissions);

    const token = crypto.randomBytes(24).toString('hex');
    dbObj.adminSessions.push({
      token,
      adminUserId: user.id,
      role: isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN',
      departmentId: primaryDeptId,
      departmentName,
      allowedDepartmentIds: allowedDepts,
      email: user.email,
      fullName: user.fullName,
      isRegistrar: isSuper,
      createdAt: now,
    });

    await persistDatabase(dbObj);
    await recordAuditLogInDb({
      actorId: user.id,
      actorName: user.fullName,
      actorEmail: user.email,
      actorRole: isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN',
      action: 'ADMIN_LOGIN',
      targetType: 'auth',
      targetId: user.id,
      departmentId: isSuper ? null : primaryDeptId,
      details: `${user.fullName} signed in (${isSuper ? 'Super Admin' : departmentName}).`,
    });

    return {
      ok: true as const,
      token,
      adminUserId: user.id,
      rbacRole: (isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN') as
        | 'SUPER_ADMIN'
        | 'DEPARTMENT_ADMIN',
      fullName: user.fullName,
      email: user.email,
      departmentId: primaryDeptId,
      departmentName,
      allowedDepartmentIds: allowedDepts,
      permissions,
      isRegistrar: isSuper,
    };
  }

  const departmentId = payload.departmentId?.trim() || '';
  if (!departmentId) {
    return { ok: false as const, status: 400, error: 'Email or department selection is required.' };
  }

  const dept = dbObj.departments.find((d) => d.id === departmentId);
  if (!dept) {
    return { ok: false as const, status: 404, error: 'Department not found.' };
  }

  const allDeptAdmins = dbObj.adminUsers.filter(
    (a) =>
      a.role === 'DEPARTMENT_ADMIN' &&
      (a.primaryDepartmentId === dept.id || a.assignedDepartmentIds.includes(dept.id))
  );

  const activeMatchingAdmin = allDeptAdmins.find(
    (a) => a.isActive && verifyPasswordHash(payload.password, a.passwordHash)
  );

  if (!activeMatchingAdmin) {
    const inactiveMatch = allDeptAdmins.find(
      (a) => !a.isActive && verifyPasswordHash(payload.password, a.passwordHash)
    );
    if (inactiveMatch) {
      return {
        ok: false as const,
        status: 403,
        error: 'This department administrator account is currently deactivated.',
      };
    }
    return {
      ok: false as const,
      status: 401,
      error: 'Invalid password for this department admin.',
    };
  }

  if (!activeMatchingAdmin.passwordHash.startsWith('scrypt:')) {
    activeMatchingAdmin.passwordHash = hashPasswordScrypt(payload.password);
  }
  activeMatchingAdmin.lastLoginAt = now;

  const allowedDepts = (activeMatchingAdmin.assignedDepartmentIds || [dept.id]).filter((id) =>
    deptNameMap.has(id)
  );
  const effectiveAllowed = allowedDepts.includes(dept.id) ? allowedDepts : [dept.id];
  const permissions = normalizePermissions(activeMatchingAdmin.permissions);

  const token = crypto.randomBytes(24).toString('hex');
  dbObj.adminSessions.push({
    token,
    adminUserId: activeMatchingAdmin.id,
    role: 'DEPARTMENT_ADMIN',
    departmentId: dept.id,
    departmentName: dept.name,
    allowedDepartmentIds: effectiveAllowed,
    email: activeMatchingAdmin.email,
    fullName: activeMatchingAdmin.fullName,
    isRegistrar: false,
    createdAt: now,
  });

  await persistDatabase(dbObj);
  await recordAuditLogInDb({
    actorId: activeMatchingAdmin.id,
    actorName: activeMatchingAdmin.fullName,
    actorEmail: activeMatchingAdmin.email,
    actorRole: 'DEPARTMENT_ADMIN',
    action: 'ADMIN_LOGIN',
    targetType: 'auth',
    targetId: activeMatchingAdmin.id,
    departmentId: dept.id,
    details: `${activeMatchingAdmin.fullName} signed in for ${dept.name}.`,
  });

  return {
    ok: true as const,
    token,
    adminUserId: activeMatchingAdmin.id,
    rbacRole: 'DEPARTMENT_ADMIN' as const,
    fullName: activeMatchingAdmin.fullName,
    email: activeMatchingAdmin.email,
    departmentId: dept.id,
    departmentName: dept.name,
    allowedDepartmentIds: effectiveAllowed,
    permissions,
    isRegistrar: false,
  };
}

export async function listAdminUsersInDb(): Promise<AdminAccountSummary[]> {
  const dbObj = await getDb();
  return [...dbObj.adminUsers]
    .sort((a, b) => a.role.localeCompare(b.role) || a.fullName.localeCompare(b.fullName))
    .map(toAdminAccountSummary);
}

export async function createDepartmentAdminUserInDb(payload: {
  fullName: string;
  email: string;
  password: string;
  assignedDepartmentIds: string[];
  permissions?: Partial<DepartmentAdminPermissions>;
  createdBy: string;
}) {
  const dbObj = await getDb();
  const normalizedEmail = payload.email.trim().toLowerCase();
  if (dbObj.adminUsers.some((a) => a.email.toLowerCase() === normalizedEmail)) {
    return {
      ok: false as const,
      status: 409,
      error: 'An administrator account with this email already exists.',
    };
  }

  const validDeptSet = new Set(dbObj.departments.map((d) => d.id));
  const cleanedDepts = Array.from(
    new Set(payload.assignedDepartmentIds.filter((id) => validDeptSet.has(id)))
  );
  if (cleanedDepts.length === 0) {
    return {
      ok: false as const,
      status: 400,
      error: 'Assign at least one valid department to the administrator.',
    };
  }

  const newUser: StoredAdminUser = {
    id: `adm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    email: normalizedEmail,
    fullName: payload.fullName.trim(),
    role: 'DEPARTMENT_ADMIN',
    passwordHash: hashPasswordScrypt(payload.password),
    assignedDepartmentIds: cleanedDepts,
    primaryDepartmentId: cleanedDepts[0],
    permissions: normalizePermissions(payload.permissions),
    isActive: true,
    createdAt: new Date().toISOString(),
    createdBy: payload.createdBy,
  };

  dbObj.adminUsers.push(newUser);
  await persistDatabase(dbObj);

  return {
    ok: true as const,
    adminUser: toAdminAccountSummary(newUser),
  };
}

export async function updateDepartmentAdminUserInDb(
  id: string,
  payload: {
    fullName?: string;
    email?: string;
    assignedDepartmentIds?: string[];
    permissions?: Partial<DepartmentAdminPermissions>;
    isActive?: boolean;
  }
) {
  const dbObj = await getDb();
  const existing = dbObj.adminUsers.find((a) => a.id === id);
  if (!existing) {
    return { ok: false as const, status: 404, error: 'Administrator account not found.' };
  }

  if (existing.role === 'SUPER_ADMIN' && payload.isActive === false) {
    return {
      ok: false as const,
      status: 400,
      error: 'The central Super Admin account cannot be deactivated.',
    };
  }

  if (payload.email && payload.email.trim().toLowerCase() !== existing.email.toLowerCase()) {
    const candidate = payload.email.trim().toLowerCase();
    if (dbObj.adminUsers.some((a) => a.id !== id && a.email.toLowerCase() === candidate)) {
      return {
        ok: false as const,
        status: 409,
        error: 'Another administrator already uses this email.',
      };
    }
    existing.email = candidate;
  }

  if (existing.role !== 'SUPER_ADMIN' && Array.isArray(payload.assignedDepartmentIds)) {
    const validSet = new Set(dbObj.departments.map((d) => d.id));
    const cleaned = Array.from(
      new Set(payload.assignedDepartmentIds.filter((dId) => validSet.has(dId)))
    );
    if (cleaned.length === 0) {
      return {
        ok: false as const,
        status: 400,
        error: 'Department Admin must remain assigned to at least one department.',
      };
    }
    existing.assignedDepartmentIds = cleaned;
    existing.primaryDepartmentId = cleaned.includes(existing.primaryDepartmentId || '')
      ? existing.primaryDepartmentId
      : cleaned[0];
  }

  if (payload.permissions) {
    existing.permissions = normalizePermissions({ ...existing.permissions, ...payload.permissions });
  }
  if (typeof payload.isActive === 'boolean') {
    existing.isActive = payload.isActive;
  }
  if (payload.fullName?.trim()) {
    existing.fullName = payload.fullName.trim();
  }

  if (!existing.isActive) {
    dbObj.adminSessions = dbObj.adminSessions.filter((s) => s.adminUserId !== id);
  } else if (existing.role !== 'SUPER_ADMIN') {
    for (const s of dbObj.adminSessions) {
      if (s.adminUserId === id) {
        s.allowedDepartmentIds = existing.assignedDepartmentIds;
        s.departmentId = existing.primaryDepartmentId || existing.assignedDepartmentIds[0] || s.departmentId;
        s.fullName = existing.fullName;
        s.email = existing.email;
      }
    }
  }

  await persistDatabase(dbObj);
  return {
    ok: true as const,
    adminUser: toAdminAccountSummary(existing),
  };
}

export async function resetAdminUserPasswordInDb(id: string, newPassword?: string) {
  const dbObj = await getDb();
  const target = dbObj.adminUsers.find((a) => a.id === id);
  if (!target) {
    return { ok: false as const, status: 404, error: 'Administrator account not found.' };
  }

  const nextVersion = Math.max(1, Number(target.passwordVersion) || 1) + 1;
  const dept = target.primaryDepartmentId
    ? dbObj.departments.find((d) => d.id === target.primaryDepartmentId)
    : undefined;
  const effectivePassword =
    newPassword && newPassword.trim().length >= 4
      ? newPassword.trim()
      : computeAdminGeneratedPassword(target.email || target.id, dept?.code || target.role, nextVersion);
  const newHash = hashPasswordScrypt(effectivePassword);
  target.passwordHash = newHash;
  target.passwordVersion = nextVersion;
  target.generatedPassword = effectivePassword;

  if (target.primaryDepartmentId && target.id === `adm-${target.primaryDepartmentId}`) {
    if (dept) dept.passwordHash = newHash;
  }

  await persistDatabase(dbObj);
  return {
    ok: true as const,
    password: effectivePassword,
    passwordVersion: nextVersion,
    adminUser: toAdminAccountSummary(target),
  };
}

export async function logoutSessionInDb(token: string) {
  const dbObj = await getDb();
  dbObj.adminSessions = dbObj.adminSessions.filter((s) => s.token !== token);
  await persistDatabase(dbObj);
}

export async function changeDepartmentPasswordInDb(
  departmentId: string,
  currentPassword: string,
  newPassword: string,
  bypassCurrentCheck = false,
  adminUserId?: string
) {
  const dbObj = await getDb();

  if (adminUserId) {
    const user = dbObj.adminUsers.find((a) => a.id === adminUserId);
    if (!user) {
      return { ok: false as const, status: 404, error: 'Administrator account not found.' };
    }
    if (!bypassCurrentCheck && !verifyPasswordHash(currentPassword, user.passwordHash)) {
      return { ok: false as const, status: 401, error: 'Current password is incorrect.' };
    }
    const nextHash = hashPasswordScrypt(newPassword);
    user.passwordHash = nextHash;
    if (user.primaryDepartmentId && user.id === `adm-${user.primaryDepartmentId}`) {
      const dept = dbObj.departments.find((d) => d.id === user.primaryDepartmentId);
      if (dept) dept.passwordHash = nextHash;
    }
    await persistDatabase(dbObj);
    return { ok: true as const };
  }

  const dept = dbObj.departments.find((d) => d.id === departmentId);
  if (!dept) {
    return { ok: false as const, status: 404, error: 'Department not found.' };
  }
  if (!bypassCurrentCheck && !verifyPasswordHash(currentPassword, dept.passwordHash)) {
    return { ok: false as const, status: 401, error: 'Current password is incorrect.' };
  }

  const nextHash = hashPasswordScrypt(newPassword);
  dept.passwordHash = nextHash;
  const legacyAdmin = dbObj.adminUsers.find((a) => a.id === `adm-${departmentId}`);
  if (legacyAdmin) {
    legacyAdmin.passwordHash = nextHash;
  }

  await persistDatabase(dbObj);
  return { ok: true as const };
}

export async function updateUniversitySettingsInDb(payload: {
  universityName: string;
  universityShortName: string;
  universityTagline: string;
  logoDataUrl: string;
  brandPrimaryColor: string;
  brandAccentColor: string;
  academicTerm: string;
  semestersCount: number;
  maxSectionCapacity?: number;
  admissionsOpen?: boolean;
  admissionPortalUrl?: string;
  meritListUrl?: string;
  semesterStartDate?: string;
  semesterEndDate?: string;
  saasPlan?: SaasPlanConfig;
}) {
  const dbObj = await getDb();
  dbObj.settings = {
    ...dbObj.settings,
    universityName: payload.universityName,
    universityShortName: payload.universityShortName,
    universityTagline: payload.universityTagline,
    logoDataUrl: payload.logoDataUrl,
    brandPrimaryColor: payload.brandPrimaryColor,
    brandAccentColor: payload.brandAccentColor,
    academicTerm: payload.academicTerm,
    semestersCount: payload.semestersCount,
    maxSectionCapacity:
      payload.maxSectionCapacity !== undefined
        ? Math.max(15, Math.min(150, Math.round(Number(payload.maxSectionCapacity) || 40)))
        : dbObj.settings.maxSectionCapacity ?? 40,
    admissionsOpen:
      payload.admissionsOpen !== undefined
        ? Boolean(payload.admissionsOpen)
        : dbObj.settings.admissionsOpen !== false,
    admissionPortalUrl:
      payload.admissionPortalUrl !== undefined
        ? payload.admissionPortalUrl.trim()
        : dbObj.settings.admissionPortalUrl || '',
    meritListUrl:
      payload.meritListUrl !== undefined
        ? payload.meritListUrl.trim()
        : dbObj.settings.meritListUrl || '',
    semesterStartDate:
      payload.semesterStartDate?.trim() || dbObj.settings.semesterStartDate || '2026-09-07',
    semesterEndDate:
      payload.semesterEndDate?.trim() || dbObj.settings.semesterEndDate || '2027-01-15',
    saasPlan: payload.saasPlan || dbObj.settings.saasPlan,
  };
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function createDepartmentInDb(payload: {
  code: string;
  name: string;
  faculty: 'Science' | 'Arts';
  adminPassword: string;
}) {
  const dbObj = await getDb();
  const duplicate = dbObj.departments.some(
    (d) =>
      d.code.toUpperCase() === payload.code ||
      d.name.trim().toLowerCase() === payload.name.toLowerCase()
  );
  if (duplicate) {
    return {
      ok: false as const,
      status: 409,
      error: 'A department with this name or code already exists.',
    };
  }

  const baseId = `dept-${payload.code.toLowerCase()}`;
  const deptId = dbObj.departments.some((d) => d.id === baseId)
    ? `${baseId}-${Date.now().toString().slice(-4)}`
    : baseId;

  const newDept: Department = {
    id: deptId,
    code: payload.code,
    name: payload.name,
    faculty: payload.faculty,
  };

  const deptHash = hashPasswordScrypt(payload.adminPassword);
  const now = new Date().toISOString();
  dbObj.departments.push({
    ...newDept,
    passwordHash: deptHash,
    createdAt: now,
  });

  if (!dbObj.adminUsers.some((a) => a.id === `adm-${deptId}`)) {
    dbObj.adminUsers.push({
      id: `adm-${deptId}`,
      email: `${payload.code.toLowerCase()}.admin@campusgrid.edu`,
      fullName: `${payload.name} Admin`,
      role: 'DEPARTMENT_ADMIN',
      passwordHash: deptHash,
      assignedDepartmentIds: [deptId],
      primaryDepartmentId: deptId,
      permissions: DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
      isActive: true,
      createdAt: now,
      createdBy: 'system',
    });
  }

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, department: newDept, ...buildPublicAppState(dbObj) };
}

export async function updateDepartmentInDb(
  id: string,
  payload: { name: string; faculty: 'Science' | 'Arts' }
) {
  const dbObj = await getDb();
  const target = dbObj.departments.find((d) => d.id === id);
  if (!target) {
    return { ok: false as const, status: 404, error: 'Department not found.' };
  }
  const duplicateName = dbObj.departments.some(
    (d) => d.id !== id && d.name.trim().toLowerCase() === payload.name.toLowerCase()
  );
  if (duplicateName) {
    return { ok: false as const, status: 409, error: 'Another department already uses this name.' };
  }

  target.name = payload.name;
  target.faculty = payload.faculty;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, ...buildPublicAppState(dbObj) };
}

export async function deleteDepartmentInDb(id: string, activeDeptId: string) {
  const dbObj = await getDb();
  const target = dbObj.departments.find((d) => d.id === id);
  if (!target) {
    return { ok: false as const, status: 404, error: 'Department not found.' };
  }
  if (dbObj.departments.length <= 1) {
    return { ok: false as const, status: 400, error: 'At least one department must remain active.' };
  }
  if (activeDeptId === id) {
    return {
      ok: false as const,
      status: 400,
      error: 'You cannot delete the department you are currently signed into.',
    };
  }
  const hasLinked =
    dbObj.teachers.some((t) => t.departmentId === id) ||
    dbObj.subjects.some((s) => s.departmentId === id);
  if (hasLinked) {
    return {
      ok: false as const,
      status: 400,
      error: `Remove or reassign teachers and subjects in ${target.name} before deleting this department.`,
    };
  }

  dbObj.departments = dbObj.departments.filter((d) => d.id !== id);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, ...buildPublicAppState(dbObj) };
}

export async function createClassInDb(payload: {
  departmentId: string;
  name: string;
  program: string;
  semester: number;
  shift: ShiftType;
  initialSections?: string[];
}) {
  const dbObj = await getDb();
  const dept = dbObj.departments.find((d) => d.id === payload.departmentId);
  if (!dept) {
    return { ok: false as const, status: 404, error: 'Department not found.' };
  }

  const dup = dbObj.classes.some(
    (c) =>
      c.departmentId === payload.departmentId &&
      c.name.trim().toLowerCase() === payload.name.trim().toLowerCase() &&
      normalizeSubjectShift(c.shift) === payload.shift
  );
  if (dup) {
    return {
      ok: false as const,
      status: 409,
      error: `A class named "${payload.name}" in ${payload.shift} shift already exists in ${dept.name}.`,
    };
  }

  const now = new Date().toISOString();
  const classId = `cls-${payload.departmentId}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const newClass: AcademicClass = {
    id: classId,
    departmentId: payload.departmentId,
    name: payload.name.trim(),
    program: payload.program.trim() || `BS ${dept.code}`,
    semester: Math.max(1, Math.min(12, payload.semester)),
    shift: payload.shift,
    createdAt: now,
  };

  const sectionNames = Array.from(
    new Set(
      (payload.initialSections && payload.initialSections.length > 0
        ? payload.initialSections
        : ['A']
      )
        .map((n) => normalizeSectionName(n))
        .filter(Boolean)
    )
  );

  dbObj.classes.push(newClass);
  sectionNames.forEach((secName, idx) => {
    dbObj.sections.push({
      id: `sec-${classId}-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
      classId,
      departmentId: payload.departmentId,
      name: secName,
      enrolledStudents: 45,
      students: [],
      createdAt: now,
    });
  });

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, academicClass: newClass, ...buildPublicAppState(dbObj) };
}

export async function updateClassInDb(
  id: string,
  payload: { name: string; program: string; semester: number; shift: ShiftType }
) {
  const dbObj = await getDb();
  const existing = dbObj.classes.find((c) => c.id === id);
  if (!existing) {
    return { ok: false as const, status: 404, error: 'Class not found.' };
  }

  const dup = dbObj.classes.some(
    (c) =>
      c.departmentId === existing.departmentId &&
      c.id !== id &&
      c.name.trim().toLowerCase() === payload.name.trim().toLowerCase() &&
      normalizeSubjectShift(c.shift) === payload.shift
  );
  if (dup) {
    return {
      ok: false as const,
      status: 409,
      error: `Another class in this department already uses "${payload.name}" (${payload.shift}).`,
    };
  }

  const nextSem = Math.max(1, Math.min(12, payload.semester));
  existing.name = payload.name.trim();
  existing.program = payload.program.trim() || existing.program;
  existing.semester = nextSem;
  existing.shift = payload.shift;

  for (const s of dbObj.subjects) {
    if (s.classId === id) {
      s.semester = nextSem;
      s.shift = payload.shift;
    }
  }
  for (const e of dbObj.timetable) {
    if (e.classId === id) {
      e.semester = nextSem;
      e.shift = payload.shift;
    }
  }

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, ...buildPublicAppState(dbObj) };
}

export async function deleteClassInDb(id: string) {
  const dbObj = await getDb();
  if (!dbObj.classes.some((c) => c.id === id)) {
    return { ok: false as const, status: 404, error: 'Class not found.' };
  }

  dbObj.timetable = dbObj.timetable.filter((e) => e.classId !== id);
  dbObj.subjects = dbObj.subjects.filter((s) => s.classId !== id);
  dbObj.sections = dbObj.sections.filter((sec) => sec.classId !== id);
  dbObj.classes = dbObj.classes.filter((c) => c.id !== id);

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, ...buildPublicAppState(dbObj) };
}

export async function createSectionInDb(payload: {
  classId: string;
  name: string;
  enrolledStudents?: number;
  students?: SectionStudent[];
}) {
  const dbObj = await getDb();
  const parentClass = dbObj.classes.find((c) => c.id === payload.classId);
  if (!parentClass) {
    return { ok: false as const, status: 404, error: 'Parent class not found.' };
  }

  const cleanName = normalizeSectionName(payload.name);
  if (
    dbObj.sections.some(
      (s) => s.classId === payload.classId && s.name.trim().toLowerCase() === cleanName.toLowerCase()
    )
  ) {
    return {
      ok: false as const,
      status: 409,
      error: `Section "${cleanName}" already exists in ${parentClass.name}.`,
    };
  }

  const cleanStudents = Array.isArray(payload.students) ? payload.students : [];
  const enrolled = Math.max(
    5,
    Math.min(250, payload.enrolledStudents ?? (cleanStudents.length > 0 ? cleanStudents.length : 45))
  );
  const newSection: ClassSection = {
    id: `sec-${parentClass.id}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    classId: parentClass.id,
    departmentId: parentClass.departmentId,
    name: cleanName,
    enrolledStudents: enrolled,
    students: cleanStudents,
    createdAt: new Date().toISOString(),
  };

  dbObj.sections.push(newSection);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, section: newSection, ...buildPublicAppState(dbObj) };
}

export async function updateSectionInDb(
  id: string,
  payload: { name?: string; enrolledStudents?: number; students?: SectionStudent[] }
) {
  const dbObj = await getDb();
  const existing = dbObj.sections.find((s) => s.id === id);
  if (!existing) {
    return { ok: false as const, status: 404, error: 'Section not found.' };
  }

  const nextName = payload.name !== undefined ? normalizeSectionName(payload.name) : existing.name;
  if (
    dbObj.sections.some(
      (s) =>
        s.classId === existing.classId &&
        s.id !== id &&
        s.name.trim().toLowerCase() === nextName.toLowerCase()
    )
  ) {
    return {
      ok: false as const,
      status: 409,
      error: `Section "${nextName}" already exists in this class.`,
    };
  }

  const nextStudents = Array.isArray(payload.students)
    ? payload.students
    : Array.isArray(existing.students)
    ? existing.students
    : [];
  const nextEnrolled =
    payload.enrolledStudents !== undefined
      ? Math.max(5, Math.min(250, Number(payload.enrolledStudents) || existing.enrolledStudents))
      : existing.enrolledStudents;

  existing.name = nextName;
  existing.enrolledStudents = nextEnrolled;
  existing.students = nextStudents;

  for (const s of dbObj.subjects) {
    if (s.sectionId === id) {
      s.section = nextName;
      if (payload.enrolledStudents !== undefined) {
        s.enrolledStudents = nextEnrolled;
      }
    }
  }
  for (const e of dbObj.timetable) {
    if (e.sectionId === id) {
      e.section = nextName;
    }
  }

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, ...buildPublicAppState(dbObj) };
}

export async function deleteSectionInDb(id: string) {
  const dbObj = await getDb();
  if (!dbObj.sections.some((s) => s.id === id)) {
    return { ok: false as const, status: 404, error: 'Section not found.' };
  }

  dbObj.timetable = dbObj.timetable.filter((e) => e.sectionId !== id);
  dbObj.subjects = dbObj.subjects.filter((s) => s.sectionId !== id);
  dbObj.sections = dbObj.sections.filter((s) => s.id !== id);

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, ...buildPublicAppState(dbObj) };
}

function resolveSubjectClassSectionLink(
  dbObj: CampusGridDatabase,
  input: {
    departmentId: string;
    semester: number;
    shift: ShiftType;
    section?: string;
    enrolledStudents?: number;
    classId?: string;
    sectionId?: string;
  }
) {
  if (input.sectionId) {
    const secRow = dbObj.sections.find((s) => s.id === input.sectionId);
    if (secRow) {
      const clsRow = dbObj.classes.find((c) => c.id === secRow.classId);
      if (clsRow) {
        return {
          classId: clsRow.id,
          sectionId: secRow.id,
          semester: clsRow.semester,
          shift: normalizeSubjectShift(clsRow.shift),
          section: secRow.name,
        };
      }
    }
  }

  let clsRow = input.classId
    ? dbObj.classes.find((c) => c.id === input.classId)
    : undefined;

  if (!clsRow) {
    clsRow = dbObj.classes.find(
      (c) =>
        c.departmentId === input.departmentId &&
        c.semester === input.semester &&
        c.shift === input.shift
    );
  }

  if (!clsRow) {
    const dept = dbObj.departments.find((d) => d.id === input.departmentId);
    const deptCode = dept?.code || 'GEN';
    const program = `BS ${deptCode}`;
    const ord = formatSemesterOrdinal(input.semester);
    const shiftSuffix = input.shift === 'Evening' ? ' (Evening)' : '';
    clsRow = {
      id: `cls-${input.departmentId}-sem${input.semester}-${input.shift === 'Evening' ? 'e' : 'm'}-${crypto.randomBytes(2).toString('hex')}`,
      departmentId: input.departmentId,
      name: `${program} ${ord} Semester${shiftSuffix}`,
      program,
      semester: input.semester,
      shift: input.shift,
      createdAt: new Date().toISOString(),
    };
    dbObj.classes.push(clsRow);
  }

  const secName = normalizeSectionName(input.section);
  let secRow = dbObj.sections.find(
    (s) => s.classId === clsRow!.id && s.name.trim().toLowerCase() === secName.toLowerCase()
  );

  if (!secRow) {
    secRow = {
      id: `sec-${clsRow.id}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      classId: clsRow.id,
      departmentId: clsRow.departmentId,
      name: secName,
      enrolledStudents: Math.max(5, Math.min(250, input.enrolledStudents ?? 45)),
      students: [],
      createdAt: new Date().toISOString(),
    };
    dbObj.sections.push(secRow);
  }

  return {
    classId: clsRow.id,
    sectionId: secRow.id,
    semester: clsRow.semester,
    shift: normalizeSubjectShift(clsRow.shift),
    section: secRow.name,
  };
}

export async function regenerateTimetableInDb(
  options?: string[] | { departmentIds?: string[]; classId?: string; sectionId?: string }
) {
  const dbObj = await getDb();
  const current = buildPublicAppState(dbObj);

  const targetDepartmentIds = Array.isArray(options) ? options : options?.departmentIds;
  const targetClassId = Array.isArray(options) ? undefined : options?.classId;
  const targetSectionId = Array.isArray(options) ? undefined : options?.sectionId;

  const scopedDepts =
    targetDepartmentIds && targetDepartmentIds.length > 0 && !targetDepartmentIds.includes('*')
      ? current.state.departments.filter((d) => targetDepartmentIds.includes(d.id))
      : current.state.departments;

  const isDeptScoped =
    scopedDepts.length > 0 && scopedDepts.length < current.state.departments.length;

  const isItemInScope = (item: {
    departmentId: string;
    classId?: string;
    sectionId?: string;
  }) => {
    if (targetSectionId) return item.sectionId === targetSectionId;
    if (targetClassId) return item.classId === targetClassId;
    if (isDeptScoped) return scopedDepts.some((d) => d.id === item.departmentId);
    return true;
  };

  const lockedEntries = current.state.timetable.filter((e) => !isItemInScope(e));
  const scopedSubjects = current.state.subjects.filter((s) => isItemInScope(s));

  const dynamicSlots = getEffectiveTimeSlots({ shiftConfig: dbObj.settings.shiftConfig });
  const { timetable } = generateTimetable({
    departments: scopedDepts,
    semestersCount: current.state.semestersCount,
    teachers: current.state.teachers,
    rooms: current.state.rooms,
    subjects: scopedSubjects,
    lockedEntries,
    timeSlots: dynamicSlots,
    seed: Date.now() % 1000000,
  });

  dbObj.timetable = timetable;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

function autoGenerateTimetableInDbObjIfNeeded(dbObj: CampusGridDatabase, force = false) {
  if (dbObj.subjects.length === 0 || dbObj.rooms.length === 0) return;
  if (!force && dbObj.timetable.length > 0) return;
  const dynamicSlots = getEffectiveTimeSlots({ shiftConfig: dbObj.settings.shiftConfig });
  const { timetable } = generateTimetable({
    departments: dbObj.departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      faculty: d.faculty === 'Arts' ? 'Arts' : 'Science',
    })),
    semestersCount: dbObj.settings.semestersCount || SEMESTERS_COUNT,
    teachers: dbObj.teachers,
    rooms: dbObj.rooms,
    subjects: dbObj.subjects,
    timeSlots: dynamicSlots,
    seed: Date.now() % 1000000,
  });
  dbObj.timetable = timetable;
}

export async function createTeacherInDb(newTeacher: Teacher) {
  const dbObj = await getDb();
  dbObj.teachers.push({
    ...newTeacher,
    email: newTeacher.email?.trim().toLowerCase() || undefined,
    qualification: newTeacher.qualification || 'MS / MPhil',
    maxLecturesPerWeek: newTeacher.maxLecturesPerWeek ?? 12,
    unavailableDays: newTeacher.unavailableDays ?? [],
    unavailableSlots: newTeacher.unavailableSlots ?? [],
    preferredDays: newTeacher.preferredDays ?? [],
    preferredSlots: newTeacher.preferredSlots ?? [],
    preferenceNotes: newTeacher.preferenceNotes?.trim() || undefined,
    preferredSubjects: Array.isArray(newTeacher.preferredSubjects)
      ? Array.from(new Set(newTeacher.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
      : [],
  });
  autoGenerateTimetableInDbObjIfNeeded(dbObj, false);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { teacher: newTeacher, ...buildPublicAppState(dbObj) };
}

export async function bulkCreateTeachersInDb(list: Teacher[]) {
  const dbObj = await getDb();
  for (const t of list) {
    dbObj.teachers.push({
      ...t,
      email: t.email?.trim().toLowerCase() || undefined,
      qualification: t.qualification || 'MS / MPhil',
      maxLecturesPerWeek: t.maxLecturesPerWeek ?? 12,
      unavailableDays: t.unavailableDays ?? [],
      unavailableSlots: t.unavailableSlots ?? [],
      preferredDays: t.preferredDays ?? [],
      preferredSlots: t.preferredSlots ?? [],
      preferenceNotes: t.preferenceNotes?.trim() || undefined,
      preferredSubjects: Array.isArray(t.preferredSubjects)
        ? Array.from(new Set(t.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
        : [],
    });
  }
  autoGenerateTimetableInDbObjIfNeeded(dbObj, false);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function updateTeacherInDb(id: string, updated: Teacher) {
  const dbObj = await getDb();
  const idx = dbObj.teachers.findIndex((t) => t.id === id);
  if (idx !== -1) {
    dbObj.teachers[idx] = {
      ...dbObj.teachers[idx],
      employeeCode: updated.employeeCode,
      name: updated.name,
      email: updated.email?.trim().toLowerCase() || undefined,
      qualification: updated.qualification || 'MS / MPhil',
      departmentId: updated.departmentId,
      shift: updated.shift,
      maxLecturesPerDay: updated.maxLecturesPerDay,
      maxLecturesPerWeek: updated.maxLecturesPerWeek ?? 12,
      maxCreditHoursPerSemester: updated.maxCreditHoursPerSemester,
      unavailableDays: updated.unavailableDays ?? [],
      unavailableSlots: updated.unavailableSlots ?? [],
      preferredDays: updated.preferredDays ?? [],
      preferredSlots: updated.preferredSlots ?? [],
      preferenceNotes: updated.preferenceNotes?.trim() || undefined,
      preferredSubjects: Array.isArray(updated.preferredSubjects)
        ? Array.from(new Set(updated.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
        : [],
    };
    bumpVersion(dbObj);
    await persistDatabase(dbObj);
  }
  return buildPublicAppState(dbObj);
}

export async function updateTeacherSelfProfileInDb(
  id: string,
  payload: {
    maxCreditHoursPerSemester?: number;
    unavailableDays?: DayOfWeek[];
    unavailableSlots?: number[];
    preferenceNotes?: string;
  }
): Promise<
  | { ok: true; teacher: Teacher; version: number; state: AppState }
  | { ok: false; status: number; error: string }
> {
  const dbObj = await getDb();
  const idx = dbObj.teachers.findIndex((t) => t.id === id);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Teacher profile not found.' };
  }
  const validDays = new Set<DayOfWeek>(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  const nextDays = Array.isArray(payload.unavailableDays)
    ? Array.from(new Set(payload.unavailableDays.filter((d): d is DayOfWeek => validDays.has(d))))
    : dbObj.teachers[idx].unavailableDays ?? [];
  const nextSlots = Array.isArray(payload.unavailableSlots)
    ? Array.from(
        new Set(
          payload.unavailableSlots
            .map(Number)
            .filter((n) => Number.isInteger(n) && n >= 0 && n <= 20)
        )
      )
    : dbObj.teachers[idx].unavailableSlots ?? [];
  const nextMaxCreditHours =
    payload.maxCreditHoursPerSemester !== undefined
      ? Math.max(3, Math.min(24, Math.round(Number(payload.maxCreditHoursPerSemester) || 12)))
      : dbObj.teachers[idx].maxCreditHoursPerSemester ?? 12;

  const updated: Teacher = {
    ...dbObj.teachers[idx],
    maxCreditHoursPerSemester: nextMaxCreditHours,
    maxLecturesPerWeek: Math.min(
      dbObj.teachers[idx].maxLecturesPerWeek ?? 16,
      nextMaxCreditHours
    ),
    unavailableDays: nextDays,
    unavailableSlots: nextSlots,
    preferenceNotes:
      payload.preferenceNotes !== undefined
        ? payload.preferenceNotes.trim() || undefined
        : dbObj.teachers[idx].preferenceNotes,
  };
  dbObj.teachers[idx] = updated;

  const hasAssignedSubs = dbObj.subjects.some((s) => s.teacherId === updated.id);
  if (hasAssignedSubs && dbObj.rooms.length > 0) {
    const publicState = buildPublicAppState(dbObj);
    const { timetable } = generateTimetable({
      departments: publicState.state.departments,
      semestersCount: publicState.state.semestersCount,
      teachers: publicState.state.teachers,
      rooms: publicState.state.rooms,
      subjects: publicState.state.subjects,
      timeSlots: publicState.state.dynamicTimeSlots,
      seed: Date.now() % 1000000,
    });
    dbObj.timetable = timetable;
  }

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true, teacher: updated, ...buildPublicAppState(dbObj) };
}

export async function deleteTeacherInDb(id: string) {
  const dbObj = await getDb();
  dbObj.teachers = dbObj.teachers.filter((t) => t.id !== id);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function createSubjectInDb(newSubject: Subject) {
  const dbObj = await getDb();
  const link = resolveSubjectClassSectionLink(dbObj, {
    departmentId: newSubject.departmentId,
    semester: newSubject.semester,
    shift: newSubject.shift,
    section: newSubject.section,
    enrolledStudents: newSubject.enrolledStudents,
    classId: newSubject.classId,
    sectionId: newSubject.sectionId,
  });
  const creditInfo = getSubjectCreditBreakdown(newSubject);

  dbObj.subjects.push({
    ...newSubject,
    classId: link.classId,
    sectionId: link.sectionId,
    semester: link.semester,
    section: link.section,
    enrolledStudents: newSubject.enrolledStudents ?? 40,
    shift: link.shift,
    subjectCategory: newSubject.subjectCategory || 'Core',
    labHoursPerWeek: newSubject.isLab ? newSubject.labHoursPerWeek : undefined,
    preferredLabType: newSubject.preferredLabType || undefined,
    requiredEquipment: newSubject.requiredEquipment || undefined,
    hecCreditFormat: creditInfo.hecCreditFormat,
    theoryCredits: creditInfo.theoryCredits,
    labCredits: creditInfo.labCredits,
    creditHours: creditInfo.creditHours,
    teacherId: newSubject.teacherId || '',
  });
  autoGenerateTimetableInDbObjIfNeeded(dbObj, true);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function bulkCreateSubjectsInDb(list: Subject[]) {
  const dbObj = await getDb();
  for (const s of list) {
    const link = resolveSubjectClassSectionLink(dbObj, {
      departmentId: s.departmentId,
      semester: s.semester,
      shift: s.shift,
      section: s.section,
      enrolledStudents: s.enrolledStudents,
      classId: s.classId,
      sectionId: s.sectionId,
    });
    const creditInfo = getSubjectCreditBreakdown(s);
    dbObj.subjects.push({
      ...s,
      classId: link.classId,
      sectionId: link.sectionId,
      semester: link.semester,
      shift: link.shift,
      section: link.section,
      enrolledStudents: s.enrolledStudents ?? 40,
      subjectCategory: s.subjectCategory || 'Core',
      labHoursPerWeek: s.isLab ? s.labHoursPerWeek : undefined,
      preferredLabType: s.preferredLabType || undefined,
      requiredEquipment: s.requiredEquipment || undefined,
      hecCreditFormat: creditInfo.hecCreditFormat,
      theoryCredits: creditInfo.theoryCredits,
      labCredits: creditInfo.labCredits,
      creditHours: creditInfo.creditHours,
      teacherId: s.teacherId || '',
    });
  }
  autoGenerateTimetableInDbObjIfNeeded(dbObj, true);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function updateSubjectInDb(id: string, updated: Subject) {
  const dbObj = await getDb();
  const link = resolveSubjectClassSectionLink(dbObj, {
    departmentId: updated.departmentId,
    semester: updated.semester,
    shift: updated.shift,
    section: updated.section,
    enrolledStudents: updated.enrolledStudents,
    classId: updated.classId,
    sectionId: updated.sectionId,
  });
  const creditInfo = getSubjectCreditBreakdown(updated);

  const idx = dbObj.subjects.findIndex((s) => s.id === id);
  if (idx !== -1) {
    dbObj.subjects[idx] = {
      ...dbObj.subjects[idx],
      code: updated.code,
      name: updated.name,
      departmentId: updated.departmentId,
      classId: link.classId,
      sectionId: link.sectionId,
      semester: link.semester,
      section: link.section,
      enrolledStudents: updated.enrolledStudents ?? 40,
      shift: link.shift,
      subjectCategory: updated.subjectCategory || 'Core',
      isLab: updated.isLab,
      labHoursPerWeek: updated.isLab ? updated.labHoursPerWeek : undefined,
      preferredLabType: updated.preferredLabType || undefined,
      requiredEquipment: updated.requiredEquipment || undefined,
      hecCreditFormat: creditInfo.hecCreditFormat,
      theoryCredits: creditInfo.theoryCredits,
      labCredits: creditInfo.labCredits,
      creditHours: creditInfo.creditHours,
      lecturesPerWeek: updated.lecturesPerWeek,
      teacherId: updated.teacherId || '',
    };
  }

  const targetLabCount = updated.isLab
    ? Math.max(
        0,
        Math.min(
          updated.lecturesPerWeek,
          updated.labHoursPerWeek ?? updated.lecturesPerWeek
        )
      )
    : 0;
  let assignedLabCount = 0;

  for (const e of dbObj.timetable) {
    if (e.subjectId === id) {
      e.teacherId = updated.teacherId || '';
      e.classId = link.classId;
      e.sectionId = link.sectionId;
      e.semester = link.semester;
      e.shift = link.shift;
      e.section = link.section;
      if (!updated.isLab) {
        e.sessionType = 'Theory';
      } else if (assignedLabCount < targetLabCount) {
        e.sessionType = 'Lab';
        assignedLabCount++;
      } else {
        e.sessionType = 'Theory';
      }
    }
  }

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function reassignSubjectTeacherInDb(params: {
  subjectId: string;
  newTeacherId: string;
  autoResolveClashes?: boolean;
}) {
  const dbObj = await getDb();
  const subject = dbObj.subjects.find((s) => s.id === params.subjectId);
  if (!subject) {
    return { ok: false as const, status: 404, error: 'Class / subject not found.' };
  }

  const newTeacher = dbObj.teachers.find((t) => t.id === params.newTeacherId);
  if (!newTeacher) {
    return { ok: false as const, status: 404, error: 'Replacement teacher not found.' };
  }

  if (subject.teacherId === newTeacher.id) {
    return {
      ok: false as const,
      status: 400,
      error: `${newTeacher.name} is already assigned to ${subject.code} (${subject.name}).`,
    };
  }

  const previousTeacher = dbObj.teachers.find((t) => t.id === subject.teacherId);
  const publicSnapshot = buildPublicAppState(dbObj);
  const dynamicSlots = getEffectiveTimeSlots(publicSnapshot.state);
  const slotLabelMap = new Map(dynamicSlots.map((s) => [s.index, s.label]));
  const workingTimetable = dbObj.timetable.map((e) => ({ ...e }));

  const targetEntries = workingTimetable.filter((e) => e.subjectId === subject.id);
  const conflictDetails: string[] = [];
  let rescheduledCount = 0;

  for (const entry of targetEntries) {
    entry.teacherId = newTeacher.id;
    entry.isSubstitute = false;
    entry.originalTeacherId = undefined;

    const shiftVal = normalizeSubjectShift(entry.shift);
    const hasTeacherSlotClash = workingTimetable.some(
      (other) =>
        other.id !== entry.id &&
        other.teacherId === newTeacher.id &&
        other.day === entry.day &&
        other.slotIndex === entry.slotIndex
    );
    const isAvailable = isTeacherAvailableAt(
      newTeacher,
      entry.day as DayOfWeek,
      entry.slotIndex,
      shiftVal
    );

    if (hasTeacherSlotClash || !isAvailable) {
      const timeLabel = slotLabelMap.get(entry.slotIndex) || `Slot ${entry.slotIndex + 1}`;
      if (!params.autoResolveClashes) {
        conflictDetails.push(
          `${entry.day} ${timeLabel} (${hasTeacherSlotClash ? 'already teaching another class' : 'shift/day unavailable'})`
        );
        continue;
      }

      const suggestions = findAlternativeSlotsForEntry({
        entry: {
          ...entry,
          shift: shiftVal,
          day: entry.day as DayOfWeek,
        },
        timetable: workingTimetable.map((w) => ({
          ...w,
          shift: normalizeSubjectShift(w.shift),
          day: w.day as DayOfWeek,
        })),
        teachers: publicSnapshot.state.teachers,
        rooms: publicSnapshot.state.rooms,
        subjects: publicSnapshot.state.subjects,
        timeSlots: dynamicSlots,
        limit: 1,
      });

      if (suggestions.length === 0) {
        return {
          ok: false as const,
          status: 409,
          error: `Could not auto-reschedule ${subject.code} on ${entry.day} (${timeLabel}) for ${newTeacher.name} without exceeding limits. Please choose another teacher or adjust slots manually.`,
        };
      }

      entry.day = suggestions[0].day;
      entry.slotIndex = suggestions[0].slotIndex;
      entry.roomId = suggestions[0].roomId;
      rescheduledCount++;
    }
  }

  if (conflictDetails.length > 0) {
    return {
      ok: false as const,
      status: 409,
      error: `${newTeacher.name} has schedule conflict(s): ${conflictDetails.join('; ')}. Enable auto-reschedule or choose another teacher.`,
    };
  }

  subject.teacherId = newTeacher.id;
  dbObj.timetable = workingTimetable;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);

  return {
    ok: true as const,
    previousTeacher,
    newTeacher,
    subject: { ...subject },
    updatedEntriesCount: targetEntries.length,
    rescheduledCount,
    ...buildPublicAppState(dbObj),
  };
}

export async function deleteSubjectInDb(id: string) {
  const dbObj = await getDb();
  dbObj.subjects = dbObj.subjects.filter((s) => s.id !== id);
  dbObj.timetable = dbObj.timetable.filter((e) => e.subjectId !== id);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function createRoomInDb(newRoom: Room) {
  const dbObj = await getDb();
  dbObj.rooms.push({
    ...newRoom,
    departmentId: newRoom.departmentId || null,
    equipment: newRoom.equipment ?? [],
    unavailableDays: newRoom.unavailableDays ?? [],
    isOperational: newRoom.isOperational !== false,
  });
  autoGenerateTimetableInDbObjIfNeeded(dbObj, false);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function updateRoomInDb(id: string, updated: Room) {
  const dbObj = await getDb();
  const idx = dbObj.rooms.findIndex((r) => r.id === id);
  if (idx !== -1) {
    dbObj.rooms[idx] = {
      ...dbObj.rooms[idx],
      code: updated.code,
      name: updated.name,
      type: updated.type,
      capacity: updated.capacity,
      building: updated.building,
      floor: updated.floor?.trim() || inferDefaultRoomFloor(updated),
      departmentId: updated.departmentId ?? null,
      equipment: updated.equipment ?? [],
      unavailableDays: updated.unavailableDays ?? [],
      isOperational: updated.isOperational !== false,
    };
    bumpVersion(dbObj);
    await persistDatabase(dbObj);
  }
  return buildPublicAppState(dbObj);
}

export async function deleteRoomInDb(id: string) {
  const dbObj = await getDb();
  dbObj.rooms = dbObj.rooms.filter((r) => r.id !== id);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function upsertAbsentRecordInDb(record: AbsentRecord) {
  const dbObj = await getDb();
  const existing = dbObj.absentRecords.find(
    (r) => r.teacherId === record.teacherId && r.date === record.date
  );
  if (existing) {
    existing.day = record.day;
    existing.reason = record.reason;
  } else {
    dbObj.absentRecords.push(record);
  }
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function deleteAbsentRecordInDb(id: string) {
  const dbObj = await getDb();
  dbObj.absentRecords = dbObj.absentRecords.filter((r) => r.id !== id);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function assignSubstituteInDb(
  entryId: string,
  substituteTeacherId: string,
  originalTeacherId: string
) {
  const dbObj = await getDb();
  const entry = dbObj.timetable.find((e) => e.id === entryId);
  if (entry) {
    entry.originalTeacherId = originalTeacherId;
    entry.teacherId = substituteTeacherId;
    entry.isSubstitute = true;
    bumpVersion(dbObj);
    await persistDatabase(dbObj);
  }
  return buildPublicAppState(dbObj);
}

export async function moveTimetableEntryInDb(
  entryId: string,
  day: DayOfWeek,
  slotIndex: number,
  roomId: string,
  actorName = 'Administration'
) {
  const dbObj = await getDb();
  const entry = dbObj.timetable.find((e) => e.id === entryId);
  if (entry) {
    entry.day = day;
    entry.slotIndex = slotIndex;
    entry.roomId = roomId;
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    const room = dbObj.rooms.find((r) => r.id === roomId);
    const msg = `CLASS MOVED: ${sub?.code || 'Lecture'} (Sem ${entry.semester} Sec ${entry.section || 'A'}) rescheduled to ${day} (Slot #${slotIndex + 1}) in ${room?.code || roomId}.`;
    dbObj.mobileAlerts = [
      {
        id: `mba-mov-${Date.now()}`,
        title: `Class Rescheduled · ${sub?.code || 'Timetable'}`,
        message: msg,
        category: 'schedule_change' as const,
        departmentId: entry.departmentId,
        semester: entry.semester,
        section: entry.section || 'A',
        targetRole: 'All' as const,
        whatsappText: msg,
        createdBy: actorName,
        createdAt: new Date().toISOString(),
      },
      ...(dbObj.mobileAlerts || []),
    ].slice(0, 200);
    bumpVersion(dbObj);
    await persistDatabase(dbObj);
  }
  return buildPublicAppState(dbObj);
}

export async function resetSeedInDb() {
  const dbObj = await getDb();
  const fresh = buildSeedDatabase();
  dbObj.settings = {
    ...fresh.settings,
    stateVersion: (dbObj.settings.stateVersion || 5) + 1,
  };
  dbObj.departments = fresh.departments;
  dbObj.classes = [];
  dbObj.sections = [];
  dbObj.teachers = [];
  dbObj.rooms = fresh.rooms;
  dbObj.subjects = [];
  dbObj.timetable = fresh.timetable;
  dbObj.absentRecords = [];
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

// =========================================================================
// Feature 1: Email Notification Directory & Outbox Logs
// =========================================================================

export async function listNotificationRecipientDirectoryInDb(
  allowedDeptIds: string[] | null
): Promise<NotificationDirectoryRecipient[]> {
  const dbObj = await getDb();
  const deptNameMap = new Map(dbObj.departments.map((d) => [d.id, d.name]));
  const recipients: NotificationDirectoryRecipient[] = [];

  for (const admin of dbObj.adminUsers) {
    if (!admin.isActive) continue;
    if (admin.role === 'SUPER_ADMIN') {
      recipients.push({
        role: 'SUPER_ADMIN',
        id: admin.id,
        name: admin.fullName,
        email: admin.email,
        departmentId: 'all',
        departmentName: 'University Super Admin',
      });
    } else {
      const deptId = admin.primaryDepartmentId || admin.assignedDepartmentIds[0] || '';
      if (
        allowedDeptIds &&
        !admin.assignedDepartmentIds.some((dId) => allowedDeptIds.includes(dId))
      ) {
        continue;
      }
      recipients.push({
        role: 'DEPARTMENT_ADMIN',
        id: admin.id,
        name: admin.fullName,
        email: admin.email,
        departmentId: deptId,
        departmentName:
          admin.assignedDepartmentIds.map((dId) => deptNameMap.get(dId) || dId).join(', ') ||
          'Department Admin',
      });
    }
  }

  for (const teacher of dbObj.teachers) {
    if (allowedDeptIds && !allowedDeptIds.includes(teacher.departmentId)) {
      continue;
    }
    recipients.push({
      role: 'TEACHER',
      id: teacher.id,
      name: teacher.name,
      email: teacher.email || null,
      departmentId: teacher.departmentId,
      departmentName: deptNameMap.get(teacher.departmentId) || teacher.departmentId,
    });
  }

  return recipients;
}

export async function recordNotificationLogsInDb(
  entries: NotificationLogEntry[]
): Promise<void> {
  if (entries.length === 0) return;
  const dbObj = await getDb();
  dbObj.notificationLogs = [...entries, ...dbObj.notificationLogs].slice(0, 600);
  await persistDatabase(dbObj);
}

export async function listNotificationLogsInDb(options?: {
  departmentIds?: string[] | null;
  role?: NotificationRecipientRole;
  limit?: number;
}): Promise<NotificationLogEntry[]> {
  const dbObj = await getDb();
  const limit = Math.min(250, options?.limit || 120);
  return dbObj.notificationLogs
    .filter((entry) => {
      if (options?.role && entry.recipientRole !== options.role) return false;
      if (options?.departmentIds && options.departmentIds.length > 0) {
        if (entry.recipientRole === 'SUPER_ADMIN') return true;
        return Boolean(entry.departmentId && options.departmentIds.includes(entry.departmentId));
      }
      return true;
    })
    .slice(0, limit);
}

// =========================================================================
// Feature 2: Backup & Recovery System (Super Admin)
// =========================================================================

interface BackupSnapshotFile {
  format: 'campusgrid-backup-v1';
  meta: BackupSnapshotMeta;
  data: CampusGridDatabase;
}

function resolveBackupFilePath(backupId: string): string | null {
  if (!SAFE_BACKUP_ID_RE.test(backupId)) return null;
  const candidate = path.resolve(BACKUPS_DIR, `${backupId}.json`);
  if (!candidate.startsWith(BACKUPS_DIR + path.sep)) return null;
  return candidate;
}

function buildSnapshotMeta(
  id: string,
  label: string,
  reason: 'manual' | 'pre_restore',
  createdBy: string,
  dbObj: CampusGridDatabase,
  sizeBytes: number
): BackupSnapshotMeta {
  return {
    id,
    label,
    reason,
    createdBy,
    createdAt: new Date().toISOString(),
    sizeBytes,
    counts: {
      departments: dbObj.departments.length,
      classes: dbObj.classes.length,
      sections: dbObj.sections.length,
      teachers: dbObj.teachers.length,
      rooms: dbObj.rooms.length,
      subjects: dbObj.subjects.length,
      timetable: dbObj.timetable.length,
      absentRecords: dbObj.absentRecords.length,
      adminUsers: dbObj.adminUsers.length,
      auditLogs: dbObj.auditLogs.length,
      notificationLogs: dbObj.notificationLogs.length,
      teacherFeedback: dbObj.teacherFeedback.length,
    },
  };
}

export async function createBackupInDb(params: {
  label?: string;
  reason?: 'manual' | 'pre_restore';
  createdBy: string;
}): Promise<BackupSnapshotMeta> {
  const dbObj = await getDb();
  await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });

  const id = `bkp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const cleanLabel =
    (params.label || '').trim().slice(0, 80) ||
    (params.reason === 'pre_restore'
      ? 'Auto Pre-Restore Safety Snapshot'
      : `Manual Snapshot (${new Date().toLocaleDateString()})`);
  const reason = params.reason === 'pre_restore' ? 'pre_restore' : 'manual';

  // Clone database without active ephemeral sessions for clean portable backup
  const portableData: CampusGridDatabase = JSON.parse(
    JSON.stringify({
      ...dbObj,
      adminSessions: [],
    })
  ) as CampusGridDatabase;

  const tempMeta = buildSnapshotMeta(id, cleanLabel, reason, params.createdBy, portableData, 0);
  const fileObj: BackupSnapshotFile = {
    format: 'campusgrid-backup-v1',
    meta: tempMeta,
    data: portableData,
  };

  let serialized = JSON.stringify(fileObj, null, 2);
  fileObj.meta.sizeBytes = Buffer.byteLength(serialized, 'utf8');
  serialized = JSON.stringify(fileObj, null, 2);

  const filePath = resolveBackupFilePath(id)!;
  const tmpPath = `${filePath}.tmp`;
  await fs.promises.writeFile(tmpPath, serialized, 'utf8');
  await fs.promises.rename(tmpPath, filePath);

  return fileObj.meta;
}

export async function listBackupsInDb(): Promise<BackupSnapshotMeta[]> {
  await getDb();
  await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });
  const files = await fs.promises.readdir(BACKUPS_DIR);
  const list: BackupSnapshotMeta[] = [];

  for (const name of files) {
    if (!name.endsWith('.json') || name.endsWith('.tmp')) continue;
    const backupId = name.slice(0, -5);
    const fullPath = resolveBackupFilePath(backupId);
    if (!fullPath) continue;
    try {
      const raw = await fs.promises.readFile(fullPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BackupSnapshotFile>;
      if (parsed?.format === 'campusgrid-backup-v1' && parsed.meta) {
        const stat = await fs.promises.stat(fullPath);
        list.push({
          ...parsed.meta,
          id: backupId,
          sizeBytes: stat.size,
        });
      }
    } catch {
      // Skip malformed files safely
    }
  }

  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getBackupFileInDb(backupId: string): Promise<{
  filename: string;
  content: string;
} | null> {
  const filePath = resolveBackupFilePath(backupId);
  if (!filePath || !fs.existsSync(filePath)) return null;
  const content = await fs.promises.readFile(filePath, 'utf8');
  return {
    filename: `CampusGrid-Backup-${backupId}.json`,
    content,
  };
}

function validateAndNormalizeBackupPayload(rawPayload: unknown): CampusGridDatabase | null {
  if (!rawPayload || typeof rawPayload !== 'object') return null;
  const candidate = rawPayload as Partial<BackupSnapshotFile> & Partial<CampusGridDatabase>;
  const data = (
    candidate.format === 'campusgrid-backup-v1' && candidate.data ? candidate.data : candidate
  ) as Partial<CampusGridDatabase>;

  if (
    !data ||
    !data.settings ||
    !Array.isArray(data.departments) ||
    data.departments.length === 0 ||
    !Array.isArray(data.teachers) ||
    !Array.isArray(data.rooms) ||
    !Array.isArray(data.subjects) ||
    !Array.isArray(data.timetable)
  ) {
    return null;
  }

  const normalized: CampusGridDatabase = {
    settings: {
      universityName: String(data.settings.universityName || 'CampusGrid University'),
      universityShortName: String(data.settings.universityShortName || 'CG'),
      universityTagline: String(
        data.settings.universityTagline || 'University Academic Scheduling ERP'
      ),
      logoDataUrl: String(data.settings.logoDataUrl || ''),
      brandPrimaryColor: String(data.settings.brandPrimaryColor || '#0F294A'),
      brandAccentColor: String(data.settings.brandAccentColor || '#D97706'),
      academicTerm: String(data.settings.academicTerm || 'Fall 2026'),
      semestersCount: Math.max(1, Math.min(12, Number(data.settings.semestersCount) || 8)),
      stateVersion: Number(data.settings.stateVersion) || 5,
      updatedAt: new Date().toISOString(),
    },
    departments: data.departments as StoredDepartmentRecord[],
    classes: Array.isArray(data.classes) ? data.classes : [],
    sections: Array.isArray(data.sections) ? data.sections : [],
    teachers: data.teachers,
    rooms: data.rooms,
    subjects: data.subjects,
    timetable: data.timetable,
    absentRecords: Array.isArray(data.absentRecords) ? data.absentRecords : [],
    adminUsers: Array.isArray(data.adminUsers) ? data.adminUsers : [],
    adminSessions: [],
    auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
    notificationLogs: Array.isArray(data.notificationLogs) ? data.notificationLogs : [],
    teacherFeedback: Array.isArray(data.teacherFeedback) ? data.teacherFeedback : [],
  };

  syncAdminAndCohortMigrations(normalized);
  return normalized;
}

export async function restoreBackupPayloadInDb(rawPayload: unknown, actorName: string) {
  const dbObj = await getDb();
  const validated = validateAndNormalizeBackupPayload(rawPayload);
  if (!validated) {
    return {
      ok: false as const,
      status: 400,
      error: 'Invalid backup JSON structure. Missing departments, rooms, subjects, or timetable data.',
    };
  }

  const preRestoreBackup = await createBackupInDb({
    label: `Auto Safety Backup before restore by ${actorName}`,
    reason: 'pre_restore',
    createdBy: actorName,
  });

  // Preserve current active admin sessions & ensure current Super Admin remains usable
  const activeSessions = [...dbObj.adminSessions];
  const prevSuper = dbObj.adminUsers.find((a) => a.role === 'SUPER_ADMIN');
  if (prevSuper && !validated.adminUsers.some((a) => a.role === 'SUPER_ADMIN')) {
    validated.adminUsers.push(prevSuper);
  }

  dbObj.settings = {
    ...validated.settings,
    stateVersion: (dbObj.settings.stateVersion || 5) + 1,
    updatedAt: new Date().toISOString(),
  };
  dbObj.departments = validated.departments;
  dbObj.classes = validated.classes;
  dbObj.sections = validated.sections;
  dbObj.teachers = validated.teachers;
  dbObj.rooms = validated.rooms;
  dbObj.subjects = validated.subjects;
  dbObj.timetable = validated.timetable;
  dbObj.absentRecords = validated.absentRecords;
  dbObj.adminUsers = validated.adminUsers;
  dbObj.adminSessions = activeSessions;
  dbObj.auditLogs = validated.auditLogs;
  dbObj.notificationLogs = validated.notificationLogs;
  dbObj.teacherFeedback = validated.teacherFeedback;

  await persistDatabase(dbObj);
  return {
    ok: true as const,
    preRestoreBackup,
    ...buildPublicAppState(dbObj),
  };
}

export async function restoreBackupSnapshotInDb(backupId: string, actorName: string) {
  const filePath = resolveBackupFilePath(backupId);
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false as const, status: 404, error: 'Backup snapshot not found.' };
  }
  const raw = await fs.promises.readFile(filePath, 'utf8');
  const parsed = JSON.parse(raw) as unknown;
  return restoreBackupPayloadInDb(parsed, actorName);
}

export async function deleteBackupInDb(backupId: string): Promise<boolean> {
  const filePath = resolveBackupFilePath(backupId);
  if (!filePath || !fs.existsSync(filePath)) return false;
  await fs.promises.unlink(filePath);
  return true;
}

// =========================================================================
// Feature 3: Student Feedback on Teachers
// =========================================================================

export async function listTeacherFeedbackInDb(filters?: {
  departmentId?: string;
  teacherId?: string;
}): Promise<{
  feedback: TeacherFeedbackEntry[];
  summaries: TeacherRatingSummary[];
}> {
  const dbObj = await getDb();
  const filteredFeedback = dbObj.teacherFeedback
    .filter((f) => {
      if (filters?.departmentId && f.departmentId !== filters.departmentId) return false;
      if (filters?.teacherId && f.teacherId !== filters.teacherId) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const targetTeachers = dbObj.teachers.filter((t) => {
    if (filters?.departmentId && t.departmentId !== filters.departmentId) return false;
    if (filters?.teacherId && t.id !== filters.teacherId) return false;
    return true;
  });

  const summaries: TeacherRatingSummary[] = targetTeachers
    .map((teacher) => {
      const reviews = dbObj.teacherFeedback.filter((f) => f.teacherId === teacher.id);
      const count = reviews.length;
      const avgRating =
        count > 0
          ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10
          : 0;
      const clarityReviews = reviews.filter((r) => typeof r.clarityRating === 'number');
      const avgClarity =
        clarityReviews.length > 0
          ? Math.round(
              (clarityReviews.reduce((sum, r) => sum + (r.clarityRating || r.rating), 0) /
                clarityReviews.length) *
                10
            ) / 10
          : avgRating;
      const punctualityReviews = reviews.filter((r) => typeof r.punctualityRating === 'number');
      const avgPunctuality =
        punctualityReviews.length > 0
          ? Math.round(
              (punctualityReviews.reduce((sum, r) => sum + (r.punctualityRating || r.rating), 0) /
                punctualityReviews.length) *
                10
            ) / 10
          : avgRating;

      return {
        teacherId: teacher.id,
        teacherName: teacher.name,
        employeeCode: teacher.employeeCode,
        departmentId: teacher.departmentId,
        reviewCount: count,
        avgRating,
        avgClarity,
        avgPunctuality,
      };
    })
    .sort((a, b) => b.avgRating - a.avgRating || b.reviewCount - a.reviewCount);

  return {
    feedback: filteredFeedback,
    summaries,
  };
}

export async function createTeacherFeedbackInDb(input: {
  teacherId: string;
  subjectId?: string;
  rating: number;
  clarityRating?: number;
  punctualityRating?: number;
  comment: string;
  studentName?: string;
  studentRollNumber?: string;
  submittedByStudentId?: string;
  isAnonymous?: boolean;
  semester?: number;
  section?: string;
  academicTerm?: string;
}): Promise<
  | { ok: true; feedback: TeacherFeedbackEntry }
  | { ok: false; status: number; error: string }
> {
  const dbObj = await getDb();
  const teacher = dbObj.teachers.find((t) => t.id === input.teacherId);
  if (!teacher) {
    return { ok: false, status: 404, error: 'Selected teacher was not found.' };
  }

  const feedbackWindow: FeedbackWindowConfig = dbObj.feedbackWindow || {
    isOpen: true,
    title: 'Faculty Evaluation',
    academicTerm: dbObj.settings.academicTerm || 'Fall 2026',
    startsAt: new Date(Date.now() - 86400000).toISOString(),
    endsAt: new Date(Date.now() + 7 * 86400000).toISOString(),
  };

  const studentIdentity = (
    input.submittedByStudentId ||
    input.studentRollNumber ||
    ''
  ).trim();

  const matchedStudent = (dbObj.students || []).find(
    (s) =>
      s.id.toUpperCase() === studentIdentity.toUpperCase() ||
      s.rollNumber.toUpperCase() === studentIdentity.toUpperCase()
  );
  let allowedTeacherIds: string[] | null = null;
  if (matchedStudent) {
    const reg = (dbObj.courseRegistrations || []).find((r) => r.studentId === matchedStudent.id);
    const regSubIds = new Set((reg?.courses || []).map((c) => c.subjectId));
    const ownSubjects = dbObj.subjects.filter(
      (sub) =>
        regSubIds.has(sub.id) ||
        (sub.departmentId === matchedStudent.departmentId &&
          sub.semester === matchedStudent.semester &&
          ((sub.section || 'A').trim() || 'A') === matchedStudent.section)
    );
    const derivedTeachers = Array.from(
      new Set(ownSubjects.map((s) => s.teacherId).filter(Boolean))
    );
    if (derivedTeachers.length > 0) {
      allowedTeacherIds = derivedTeachers;
    }
  }

  const validation = validateTimeBoundUniqueFeedback({
    feedbackWindow,
    teacherId: teacher.id,
    subjectId: input.subjectId || null,
    semester: input.semester ?? null,
    academicTerm: input.academicTerm || dbObj.settings.academicTerm || 'Fall 2026',
    studentIdentity,
    allowedTeacherIds,
    existingFeedback: dbObj.teacherFeedback,
  });

  if (!validation.ok) {
    return { ok: false, status: validation.status, error: validation.error };
  }

  const subject = input.subjectId
    ? dbObj.subjects.find((s) => s.id === input.subjectId)
    : undefined;

  const isAnonymous = input.isAnonymous !== false && !input.studentName?.trim();
  const entry: TeacherFeedbackEntry = {
    id: `fb-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    teacherId: teacher.id,
    teacherName: teacher.name,
    departmentId: teacher.departmentId,
    subjectId: subject?.id || null,
    subjectCode: subject?.code || null,
    subjectName: subject?.name || null,
    academicTerm: input.academicTerm || feedbackWindow.academicTerm || dbObj.settings.academicTerm || 'Fall 2026',
    submittedByStudentId: studentIdentity,
    rating: Math.max(1, Math.min(5, Math.round(input.rating))),
    clarityRating: input.clarityRating
      ? Math.max(1, Math.min(5, Math.round(input.clarityRating)))
      : undefined,
    punctualityRating: input.punctualityRating
      ? Math.max(1, Math.min(5, Math.round(input.punctualityRating)))
      : undefined,
    comment: input.comment.trim(),
    studentName: isAnonymous ? null : input.studentName?.trim() || null,
    studentRollNumber: isAnonymous ? null : input.studentRollNumber?.trim() || null,
    isAnonymous,
    semester: input.semester ? Math.max(1, Math.min(12, Number(input.semester))) : null,
    section: input.section?.trim() || null,
    createdAt: new Date().toISOString(),
  };

  dbObj.teacherFeedback.unshift(entry);
  if (dbObj.teacherFeedback.length > 1500) {
    dbObj.teacherFeedback = dbObj.teacherFeedback.slice(0, 1500);
  }
  await persistDatabase(dbObj);
  return { ok: true, feedback: entry };
}

export async function deleteTeacherFeedbackInDb(id: string): Promise<{
  ok: boolean;
  entry?: TeacherFeedbackEntry;
}> {
  const dbObj = await getDb();
  const entry = dbObj.teacherFeedback.find((f) => f.id === id);
  if (!entry) return { ok: false };
  dbObj.teacherFeedback = dbObj.teacherFeedback.filter((f) => f.id !== id);
  await persistDatabase(dbObj);
  return { ok: true, entry };
}

// =========================================================================
// Feature 4: University ERP Modules (Dynamic Shifts, Admissions,
// Student Portal, Fees & Paid-Only Exam Notifications, Attendance, Notices)
// =========================================================================

export async function updateShiftSettingsInDb(
  input: Partial<ShiftConfig>,
  regenerate = false
) {
  const dbObj = await getDb();
  const { shiftConfig, dynamicTimeSlots } = normalizeShiftConfig({
    ...(dbObj.settings.shiftConfig || DEFAULT_SHIFT_CONFIG),
    ...input,
  });
  dbObj.settings.shiftConfig = shiftConfig;
  if (input.maxSectionCapacity !== undefined) {
    dbObj.settings.maxSectionCapacity = shiftConfig.maxSectionCapacity ?? 40;
    dbObj.sections = dbObj.sections.map((sec) => ({
      ...sec,
      maxCapacity: shiftConfig.maxSectionCapacity ?? sec.maxCapacity ?? 40,
    }));
  }

  if (regenerate) {
    const current = buildPublicAppState(dbObj);
    const { timetable } = generateTimetable({
      departments: current.state.departments,
      semestersCount: current.state.semestersCount,
      teachers: current.state.teachers,
      rooms: current.state.rooms,
      subjects: current.state.subjects,
      timeSlots: dynamicTimeSlots,
      seed: Date.now() % 1000000,
    });
    dbObj.timetable = timetable;
  }

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return buildPublicAppState(dbObj);
}

export async function updateFeedbackWindowInDb(
  input: Partial<FeedbackWindowConfig>,
  actorName: string
): Promise<{ ok: true; feedbackWindow: FeedbackWindowConfig } | { ok: false; status: number; error: string }> {
  const dbObj = await getDb();
  const prev = dbObj.feedbackWindow || {
    isOpen: true,
    title: 'Faculty Evaluation',
    academicTerm: dbObj.settings.academicTerm || 'Fall 2026',
    startsAt: new Date(Date.now() - 86400000).toISOString(),
    endsAt: new Date(Date.now() + 7 * 86400000).toISOString(),
  };

  const next: FeedbackWindowConfig = {
    isOpen: input.isOpen !== undefined ? Boolean(input.isOpen) : prev.isOpen,
    title: input.title?.trim() || prev.title,
    academicTerm: input.academicTerm?.trim() || prev.academicTerm,
    startsAt: input.startsAt || prev.startsAt,
    endsAt: input.endsAt || prev.endsAt,
    updatedBy: actorName,
    updatedAt: new Date().toISOString(),
  };

  if (Date.parse(next.endsAt) <= Date.parse(next.startsAt)) {
    return { ok: false, status: 400, error: 'Feedback end time must be after start time.' };
  }

  dbObj.feedbackWindow = next;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true, feedbackWindow: next };
}

export async function listAdmissionsInDb(): Promise<AdmissionApplication[]> {
  const dbObj = await getDb();
  return [...(dbObj.admissions || [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function submitAdmissionApplicationInDb(input: {
  fullName: string;
  email: string;
  phone: string;
  cnicOrId: string;
  departmentId: string;
  preferredShift: ShiftType;
  marksObtained: number;
  totalMarks: number;
  documentsSubmitted: { transcript: boolean; idCard: boolean; photo: boolean };
  minRequiredPercentage?: number;
}): Promise<{ ok: true; application: AdmissionApplication } | { ok: false; status: number; error: string }> {
  const dbObj = await getDb();
  if (dbObj.settings.admissionsOpen === false) {
    return { ok: false, status: 403, error: 'Admissions are currently closed by Administration.' };
  }
  if (!dbObj.departments.some((d) => d.id === input.departmentId)) {
    return { ok: false, status: 400, error: 'Selected department does not exist.' };
  }
  const totalMarks = Math.max(100, Math.min(2000, Number(input.totalMarks) || 1100));
  const marksObtained = Math.max(0, Math.min(totalMarks, Number(input.marksObtained) || 0));
  const percentage = Math.round(((marksObtained / totalMarks) * 100) * 100) / 100;
  const nowIso = new Date().toISOString();

  const application: AdmissionApplication = {
    id: `adm-app-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    applicationCode: `ADM-2026-${String((dbObj.admissions?.length || 0) + 101).padStart(4, '0')}`,
    fullName: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    cnicOrId: input.cnicOrId.trim(),
    departmentId: input.departmentId,
    preferredShift: input.preferredShift === 'Evening' ? 'Evening' : 'Morning',
    marksObtained,
    totalMarks,
    percentage,
    minRequiredPercentage: Math.max(35, Math.min(95, Number(input.minRequiredPercentage) || 60)),
    documentsSubmitted: {
      transcript: Boolean(input.documentsSubmitted?.transcript),
      idCard: Boolean(input.documentsSubmitted?.idCard),
      photo: Boolean(input.documentsSubmitted?.photo),
    },
    documentsVerified: false,
    meritRank: null,
    status: 'Pending',
    createdAt: nowIso,
  };

  dbObj.admissions = [application, ...(dbObj.admissions || [])];
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true, application };
}

export async function runMeritSelectionInDb(options?: {
  minRequiredPercentage?: number;
  defaultFeeAmount?: number;
}) {
  const dbObj = await getDb();
  const existingPublicStudents: StudentAccount[] = (dbObj.students || []).map(
    ({ passwordHash: _h, ...rest }) => rest
  );

  const result = runAutomatedMeritSelectionEngine({
    admissions: dbObj.admissions || [],
    departments: dbObj.departments,
    classes: dbObj.classes,
    sections: dbObj.sections,
    existingStudents: existingPublicStudents,
    minRequiredPercentage: options?.minRequiredPercentage,
    defaultFeeAmount: options?.defaultFeeAmount,
    maxSectionCapacity: dbObj.settings.maxSectionCapacity ?? 40,
  });

  const newStoredStudents: StoredStudentRecord[] = result.createdStudents.map((stu) => {
    const ver = Math.max(1, Number(stu.passwordVersion) || 1);
    const genPw = computeStudentRollPassword(stu.rollNumber, ver);
    return {
      ...stu,
      passwordVersion: ver,
      generatedPassword: genPw,
      passwordHash: hashPasswordScrypt(genPw),
    };
  });

  dbObj.admissions = result.admissions;
  dbObj.sections = result.sections;
  dbObj.students = [...(dbObj.students || []), ...newStoredStudents];
  bumpVersion(dbObj);
  await persistDatabase(dbObj);

  return {
    summary: result.summary,
    createdStudents: result.createdStudents,
    admissions: result.admissions,
    ...buildPublicAppState(dbObj),
  };
}

export async function loginStudentInDb(params: {
  identifier: string;
  password: string;
}): Promise<
  | {
      ok: true;
      token: string;
      student: StudentAccount;
      departmentName: string;
    }
  | { ok: false; status: number; error: string }
> {
  const dbObj = await getDb();
  const q = String(params.identifier || '').trim().toLowerCase();
  const found = (dbObj.students || []).find((s) => {
    const rec = s as StudentAccount & { rollNo?: string; roll_number?: string; studentNo?: string };
    return [
      rec.rollNumber,
      rec.rollNo,
      rec.roll_number,
      rec.studentNumber,
      rec.studentNo,
      rec.trackingId,
      rec.email,
    ].some((v) => typeof v === 'string' && v.trim().toLowerCase() === q);
  });
  if (!found) {
    return { ok: false, status: 401, error: 'Student Roll Number or Email not found.' };
  }
  const expectedRollPw = computeStudentRollPassword(found.rollNumber, found.passwordVersion || 1);
  const passwordMatches =
    verifyPasswordHash(params.password, found.passwordHash) ||
    params.password === expectedRollPw;
  if (!passwordMatches) {
    return { ok: false, status: 401, error: 'Invalid student password.' };
  }

  const token = crypto.randomBytes(24).toString('hex');
  dbObj.studentSessions = [
    ...(dbObj.studentSessions || []).slice(-100),
    {
      token,
      studentId: found.id,
      rollNumber: found.rollNumber,
      createdAt: new Date().toISOString(),
    },
  ];
  await persistDatabase(dbObj);

  const { passwordHash: _ignored, generatedPassword: _ignoredGenPw, ...safeStudent } = found;
  const dept = dbObj.departments.find((d) => d.id === found.departmentId);
  return {
    ok: true,
    token,
    student: safeStudent,
    departmentName: dept?.name || found.departmentId,
  };
}

export async function listScopedStudentPasswordsInDb(scope: {
  isSuperAdmin: boolean;
  allowedDepartmentIds: string[];
}): Promise<Record<string, { rollNumber: string; password: string; passwordVersion: number; departmentId: string }>> {
  const dbObj = await getDb();
  const out: Record<string, { rollNumber: string; password: string; passwordVersion: number; departmentId: string }> = {};
  const allowedSet = new Set(scope.allowedDepartmentIds || []);
  for (const s of dbObj.students || []) {
    if (!scope.isSuperAdmin && !allowedSet.has(s.departmentId)) continue;
    const ver = Math.max(1, Number(s.passwordVersion) || 1);
    const pw = s.generatedPassword || computeStudentRollPassword(s.rollNumber, ver);
    out[s.id] = {
      rollNumber: s.rollNumber,
      password: pw,
      passwordVersion: ver,
      departmentId: s.departmentId,
    };
  }
  return out;
}

export async function generateRollPasswordsInDb(params: {
  isSuperAdmin: boolean;
  allowedDepartmentIds: string[];
  departmentId?: string;
  studentIds?: string[];
  forceIncrement?: boolean;
}) {
  const dbObj = await getDb();
  const allowedSet = new Set(params.allowedDepartmentIds || []);
  const targetIdSet = Array.isArray(params.studentIds) && params.studentIds.length > 0
    ? new Set(params.studentIds)
    : null;
  const updated: Array<{ id: string; rollNumber: string; departmentId: string; password: string; passwordVersion: number }> = [];
  for (const s of dbObj.students || []) {
    if (!params.isSuperAdmin && !allowedSet.has(s.departmentId)) continue;
    if (params.departmentId && params.departmentId !== 'all' && s.departmentId !== params.departmentId) continue;
    if (targetIdSet && !targetIdSet.has(s.id)) continue;
    const needsBackfill = !s.generatedPassword || !s.passwordVersion;
    if (!params.forceIncrement && !needsBackfill) {
      updated.push({
        id: s.id,
        rollNumber: s.rollNumber,
        departmentId: s.departmentId,
        password: s.generatedPassword!,
        passwordVersion: s.passwordVersion || 1,
      });
      continue;
    }
    const nextVer = params.forceIncrement
      ? Math.max(1, Number(s.passwordVersion) || 1) + 1
      : Math.max(1, Number(s.passwordVersion) || 1);
    const nextPw = computeStudentRollPassword(s.rollNumber, nextVer);
    s.passwordVersion = nextVer;
    s.generatedPassword = nextPw;
    s.passwordHash = hashPasswordScrypt(nextPw);
    updated.push({
      id: s.id,
      rollNumber: s.rollNumber,
      departmentId: s.departmentId,
      password: nextPw,
      passwordVersion: nextVer,
    });
  }
  if (updated.length > 0) {
    bumpVersion(dbObj);
    await persistDatabase(dbObj);
  }
  return { count: updated.length, credentials: updated };
}

export async function resolveStudentSessionInDb(token: string): Promise<StudentAccount | null> {
  if (!token) return null;
  const dbObj = await getDb();
  const sess = (dbObj.studentSessions || []).find((s) => s.token === token);
  if (!sess) return null;
  const stu = (dbObj.students || []).find((s) => s.id === sess.studentId);
  if (!stu) return null;
  const { passwordHash: _ignored, ...safeStudent } = stu;
  return safeStudent;
}

export async function getStudentPortalDataInDb(studentId: string): Promise<StudentPortalData | null> {
  const dbObj = await getDb();
  const q = String(studentId || '').trim().toLowerCase();
  const stu = (dbObj.students || []).find((s) => {
    if (s.id === studentId) return true;
    const rec = s as StudentAccount & { rollNo?: string; roll_number?: string; studentNo?: string };
    return [
      rec.rollNumber,
      rec.rollNo,
      rec.roll_number,
      rec.studentNumber,
      rec.studentNo,
      rec.trackingId,
      rec.email,
    ].some((v) => typeof v === 'string' && v.trim().toLowerCase() === q);
  });
  if (!stu) return null;
  const { passwordHash: _ignored, ...safeStudent } = stu;
  return buildStudentPortalSnapshot({
    student: safeStudent,
    departments: dbObj.departments,
    classes: dbObj.classes,
    sections: dbObj.sections,
    subjects: dbObj.subjects,
    teachers: dbObj.teachers,
    rooms: dbObj.rooms,
    timetable: dbObj.timetable,
    attendanceRecords: dbObj.attendanceRecords || [],
    examNotifications: dbObj.examNotifications || [],
    notificationLogs: dbObj.notificationLogs,
    notices: dbObj.notices || [],
    academicTerm: dbObj.settings.academicTerm,
    courseRegistrations: dbObj.courseRegistrations || [],
    examSeatingPlan: dbObj.examSeatingPlan || [],
    mobileAlerts: dbObj.mobileAlerts || [],
    semesterStartDate: dbObj.settings.semesterStartDate,
    semesterEndDate: dbObj.settings.semesterEndDate,
    timetableMedia: dbObj.timetableMedia || [],
    examMedia: dbObj.examMedia || [],
  });
}

export async function listStudentsFeesInDb(filters?: { departmentId?: string }): Promise<StudentAccount[]> {
  const dbObj = await getDb();
  return (dbObj.students || [])
    .filter((s) => !filters?.departmentId || s.departmentId === filters.departmentId)
    .map(({ passwordHash: _ignored, ...rest }) => rest)
    .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));
}

export async function updateStudentFeeStatusInDb(
  studentId: string,
  feeStatus: FeeStatus
): Promise<{ ok: true; student: StudentAccount } | { ok: false; status: number; error: string }> {
  const dbObj = await getDb();
  const stu = (dbObj.students || []).find((s) => s.id === studentId);
  if (!stu) {
    return { ok: false, status: 404, error: 'Student account not found.' };
  }
  const nowIso = new Date().toISOString();
  stu.feeStatus = feeStatus;
  stu.feePaidAt = feeStatus === 'Paid' ? nowIso : null;
  if (feeStatus === 'Paid' && !stu.onboardedAt) stu.onboardedAt = nowIso;
  if (stu.admissionApplicationId && Array.isArray(dbObj.admissions)) {
    const app = dbObj.admissions.find((a) => a.id === stu.admissionApplicationId);
    if (app) {
      app.feeVoucher = {
        challanNumber: app.feeVoucher?.challanNumber || stu.challanNumber,
        amount: app.feeVoucher?.amount || stu.feeAmount,
        dueDate: app.feeVoucher?.dueDate || stu.feeDueDate,
        issuedAt: app.feeVoucher?.issuedAt || stu.createdAt,
        status: feeStatus,
        paidAt: feeStatus === 'Paid' ? nowIso : null,
      };
      if (feeStatus === 'Paid') app.onboardedAt = nowIso;
    }
  }
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  const { passwordHash: _ignored, ...safeStudent } = stu;
  return { ok: true, student: safeStudent };
}

export async function sendUnpaidFeeAlertsInDb(actorName: string): Promise<{
  sentCount: number;
  recipients: NotificationDirectoryRecipient[];
}> {
  const dbObj = await getDb();
  const deptMap = new Map(dbObj.departments.map((d) => [d.id, d.name]));
  const unpaid = (dbObj.students || []).filter((s) => s.feeStatus === 'Unpaid');
  const nowIso = new Date().toISOString();
  const recipients: NotificationDirectoryRecipient[] = [];
  const logs: NotificationLogEntry[] = [];

  for (const stu of unpaid) {
    recipients.push({
      role: 'STUDENT',
      id: stu.id,
      name: stu.name,
      email: stu.email,
      departmentId: stu.departmentId,
      departmentName: deptMap.get(stu.departmentId) || stu.departmentId,
    });
    logs.push({
      id: `ntf-fee-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      recipientRole: 'STUDENT',
      recipientId: stu.id,
      recipientName: `${stu.name} (${stu.rollNumber})`,
      recipientEmail: stu.email,
      departmentId: stu.departmentId,
      eventType: 'FEE_ALERT',
      subject: `Fee Alert: Pending Tuition Challan ${stu.challanNumber}`,
      message: `Dear ${stu.name}, your semester fee of PKR ${stu.feeAmount.toLocaleString()} (Challan #${stu.challanNumber}) is Unpaid (due ${stu.feeDueDate}). Exam Date Sheet & Roll Number Slip remain restricted until fee clearance.`,
      deliveryStatus: 'queued_no_smtp',
      deliveryMode: 'outbox',
      errorMessage: null,
      actorName,
      createdAt: nowIso,
    });
  }

  if (logs.length > 0) {
    dbObj.notificationLogs = [...logs, ...dbObj.notificationLogs].slice(0, 600);
    await persistDatabase(dbObj);
  }

  return { sentCount: logs.length, recipients };
}

export async function listExamNotificationsAdminInDb(filters?: { departmentId?: string }): Promise<ExamNotification[]> {
  const dbObj = await getDb();
  return (dbObj.examNotifications || [])
    .filter((ex) => !filters?.departmentId || ex.departmentId === filters.departmentId)
    .sort((a, b) => a.examDate.localeCompare(b.examDate));
}

export async function createExamNotificationInDb(
  input: {
    title: string;
    examType: 'Midterm' | 'Final' | 'Practical';
    departmentId: string;
    semester: number;
    section?: string;
    subjectCode: string;
    subjectName: string;
    examDate: string;
    examTime: string;
    roomOrHall: string;
    instructions?: string;
  },
  actorName: string
): Promise<{
  exam: ExamNotification;
  notifiedPaidCount: number;
  skippedUnpaidCount: number;
}> {
  const dbObj = await getDb();
  const nowIso = new Date().toISOString();
  const normalizedSection = input.section?.trim()
    ? input.section.trim().toLowerCase() === 'all'
      ? 'All'
      : normalizeSectionName(input.section)
    : 'All';

  const exam: ExamNotification = {
    id: `exm-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    title: input.title.trim(),
    examType: input.examType || 'Midterm',
    departmentId: input.departmentId,
    semester: Math.max(1, Math.min(12, Number(input.semester) || 1)),
    section: normalizedSection,
    subjectCode: input.subjectCode.trim().toUpperCase(),
    subjectName: input.subjectName.trim(),
    examDate: input.examDate,
    examTime: input.examTime.trim(),
    roomOrHall: input.roomOrHall.trim(),
    instructions: input.instructions?.trim() || undefined,
    createdBy: actorName,
    createdAt: nowIso,
  };

  dbObj.examNotifications = [exam, ...(dbObj.examNotifications || [])];

  // STRICT BUSINESS RULE: Exam notifications are ONLY sent to Paid students of that class/section
  const cohortStudents = (dbObj.students || []).filter(
    (s) =>
      s.departmentId === exam.departmentId &&
      s.semester === exam.semester &&
      (normalizedSection === 'All' || s.section.toUpperCase() === normalizedSection.toUpperCase())
  );
  const paidStudents = cohortStudents.filter((s) => s.feeStatus === 'Paid');
  const skippedUnpaidCount = cohortStudents.length - paidStudents.length;

  const logs: NotificationLogEntry[] = paidStudents.map((stu) => ({
    id: `ntf-exm-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    recipientRole: 'STUDENT',
    recipientId: stu.id,
    recipientName: `${stu.name} (${stu.rollNumber})`,
    recipientEmail: stu.email,
    departmentId: stu.departmentId,
    eventType: 'EXAM_NOTIFICATION',
    subject: `Exam Notification: ${exam.subjectCode} (${exam.examType}) — ${exam.examDate}`,
    message: `${exam.title}: ${exam.subjectCode} ${exam.subjectName} scheduled on ${exam.examDate} (${exam.examTime}) at ${exam.roomOrHall}. Roll Number Slip unlocked for fee-cleared student ${stu.rollNumber}.`,
    deliveryStatus: 'queued_no_smtp',
    deliveryMode: 'outbox',
    errorMessage: null,
    actorName,
    createdAt: nowIso,
  }));

  if (logs.length > 0) {
    dbObj.notificationLogs = [...logs, ...dbObj.notificationLogs].slice(0, 600);
  }

  const secLabel = normalizedSection === 'All' ? 'All Sections' : `Sec ${normalizedSection}`;
  const examMsg = `EXAM SCHEDULE (${exam.examType}): ${exam.subjectCode} ${exam.subjectName} for Sem ${exam.semester} (${secLabel}) on ${exam.examDate} · ${exam.examTime} at ${exam.roomOrHall}.`;
  dbObj.mobileAlerts = [
    {
      id: `mba-exm-${Date.now()}`,
      title: `Exam Schedule Published · ${exam.subjectCode}`,
      message: examMsg,
      category: 'exam' as const,
      departmentId: exam.departmentId,
      semester: exam.semester,
      section: normalizedSection,
      targetRole: 'Students' as const,
      whatsappText: examMsg,
      createdBy: actorName,
      createdAt: nowIso,
    },
    ...(dbObj.mobileAlerts || []),
  ].slice(0, 200);

  bumpVersion(dbObj);
  await persistDatabase(dbObj);

  return {
    exam,
    notifiedPaidCount: paidStudents.length,
    skippedUnpaidCount,
  };
}

export async function deleteExamNotificationInDb(id: string): Promise<boolean> {
  const dbObj = await getDb();
  const before = (dbObj.examNotifications || []).length;
  dbObj.examNotifications = (dbObj.examNotifications || []).filter((e) => e.id !== id);
  if (dbObj.examNotifications.length === before) return false;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return true;
}

export async function listAttendanceRecordsInDb(filters?: {
  departmentId?: string;
  sectionId?: string;
  subjectId?: string;
}): Promise<AttendanceRecord[]> {
  const dbObj = await getDb();
  return (dbObj.attendanceRecords || [])
    .filter((r) => {
      if (filters?.departmentId && r.departmentId !== filters.departmentId) return false;
      if (filters?.sectionId && r.sectionId !== filters.sectionId) return false;
      if (filters?.subjectId && r.subjectId !== filters.subjectId) return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveAttendanceRecordInDb(
  input: {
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
  },
  actorName: string
): Promise<AttendanceRecord> {
  const dbObj = await getDb();
  const sub = dbObj.subjects.find((s) => s.id === input.subjectId);
  const existingIdx = (dbObj.attendanceRecords || []).findIndex(
    (r) =>
      r.date === input.date &&
      r.sectionId === input.sectionId &&
      r.subjectId === input.subjectId &&
      r.slotIndex === input.slotIndex
  );

  const record: AttendanceRecord = {
    id:
      existingIdx >= 0
        ? dbObj.attendanceRecords![existingIdx].id
        : `att-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    date: input.date,
    departmentId: input.departmentId,
    classId: input.classId,
    sectionId: input.sectionId,
    semester: input.semester,
    section: input.section,
    subjectId: input.subjectId,
    subjectCode: sub?.code,
    subjectName: sub?.name,
    teacherId: input.teacherId,
    slotIndex: input.slotIndex,
    entries: input.entries,
    markedBy: actorName,
    createdAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    dbObj.attendanceRecords![existingIdx] = record;
  } else {
    dbObj.attendanceRecords = [record, ...(dbObj.attendanceRecords || [])];
  }

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return record;
}

export async function listNoticesInDb(filters?: { departmentId?: string }): Promise<NoticeItem[]> {
  const dbObj = await getDb();
  return (dbObj.notices || [])
    .filter((n) => !filters?.departmentId || !n.departmentId || n.departmentId === filters.departmentId)
    .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || b.createdAt.localeCompare(a.createdAt));
}

export async function createNoticeInDb(
  input: {
    title: string;
    body: string;
    category: NoticeCategory;
    audience: NoticeAudience;
    departmentId?: string | null;
    isPinned?: boolean;
  },
  actorName: string
): Promise<NoticeItem> {
  const dbObj = await getDb();
  const notice: NoticeItem = {
    id: `not-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    title: input.title.trim(),
    body: input.body.trim(),
    category: input.category || 'General',
    audience: input.audience || 'All',
    departmentId: input.departmentId || null,
    isPinned: Boolean(input.isPinned),
    postedBy: actorName,
    createdAt: new Date().toISOString(),
  };
  dbObj.notices = [notice, ...(dbObj.notices || [])];
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return notice;
}

export async function deleteNoticeInDb(id: string): Promise<boolean> {
  const dbObj = await getDb();
  const before = (dbObj.notices || []).length;
  dbObj.notices = (dbObj.notices || []).filter((n) => n.id !== id);
  if (dbObj.notices.length === before) return false;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return true;
}

export async function importUniversityDatasetInDb(
  rawInput: unknown,
  options: {
    category?: DatasetEntityCategory;
    mode?: 'replace' | 'merge';
    autoGenerateTimetable?: boolean;
    autoRunMerit?: boolean;
  },
  actorName: string
) {
  const dbObj = await getDb();
  const { bundle } = normalizeDatasetInput(rawInput, options.category || 'auto');

  const applied = applyDatasetBundleToState({
    current: {
      universityName: dbObj.settings.universityName,
      academicTerm: dbObj.settings.academicTerm,
      semestersCount: dbObj.settings.semestersCount,
      shiftConfig: dbObj.settings.shiftConfig,
      feedbackWindow: dbObj.feedbackWindow,
      departments: dbObj.departments.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        faculty: d.faculty,
      })),
      classes: dbObj.classes,
      sections: dbObj.sections,
      teachers: dbObj.teachers,
      rooms: dbObj.rooms,
      subjects: dbObj.subjects,
      timetable: dbObj.timetable,
      admissions: dbObj.admissions || [],
      students: dbObj.students || [],
      examNotifications: dbObj.examNotifications || [],
      notices: dbObj.notices || [],
    },
    bundle,
    mode: options.mode || 'merge',
    autoGenerateTimetable: options.autoGenerateTimetable !== false,
    autoRunMerit: options.autoRunMerit !== false,
    actorName,
    hashPassword: hashPasswordScrypt,
  });

  const nowIso = new Date().toISOString();
  const existingDeptHashMap = new Map(dbObj.departments.map((d) => [d.id, d.passwordHash]));
  const existingDeptCreatedMap = new Map(dbObj.departments.map((d) => [d.id, d.createdAt]));

  dbObj.departments = applied.next.departments.map((d) => ({
    ...d,
    passwordHash:
      existingDeptHashMap.get(d.id) ||
      hashPasswordScrypt(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
    createdAt: existingDeptCreatedMap.get(d.id) || nowIso,
  }));

  dbObj.settings.universityName = applied.next.universityName;
  dbObj.settings.academicTerm = applied.next.academicTerm;
  dbObj.settings.shiftConfig = applied.next.shiftConfig;
  dbObj.settings.isWorkspaceEmptyCleared = true;
  dbObj.classes = applied.next.classes;
  dbObj.sections = applied.next.sections;
  dbObj.teachers = applied.next.teachers;
  dbObj.rooms = applied.next.rooms;
  dbObj.subjects = applied.next.subjects;
  dbObj.timetable = applied.next.timetable;
  dbObj.admissions = applied.next.admissions;
  dbObj.students = applied.next.students as StoredStudentRecord[];
  dbObj.examNotifications = applied.next.examNotifications;
  dbObj.notices = applied.next.notices;
  if (applied.next.feedbackWindow) {
    dbObj.feedbackWindow = applied.next.feedbackWindow;
  }
  if (options.mode === 'replace') {
    dbObj.absentRecords = [];
    dbObj.attendanceRecords = [];
    dbObj.teacherFeedback = [];
    dbObj.studentSessions = [];
    dbObj.courseRegistrations = [];
    dbObj.qrSessions = [];
    dbObj.examSeatingPlan = [];
    dbObj.mobileAlerts = [];
    dbObj.timetableMedia = [];
    dbObj.examMedia = [];
    dbObj.adminUsers = dbObj.adminUsers.filter((a) => a.role === 'SUPER_ADMIN');
    dbObj.adminSessions = dbObj.adminSessions.filter((s) => s.role === 'SUPER_ADMIN');
  }

  syncAdminAndCohortMigrations(dbObj);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);

  return {
    counts: applied.counts,
    ...buildPublicAppState(dbObj),
  };
}

export async function clearUniversityWorkspaceInDb() {
  const dbObj = await getDb();
  dbObj.settings.isWorkspaceEmptyCleared = true;
  dbObj.departments = [];
  dbObj.classes = [];
  dbObj.sections = [];
  dbObj.teachers = [];
  dbObj.rooms = [];
  dbObj.subjects = [];
  dbObj.timetable = [];
  dbObj.absentRecords = [];
  dbObj.admissions = [];
  dbObj.students = [];
  dbObj.studentSessions = [];
  dbObj.examNotifications = [];
  dbObj.attendanceRecords = [];
  dbObj.notices = [];
  dbObj.teacherFeedback = [];
  dbObj.courseRegistrations = [];
  dbObj.qrSessions = [];
  dbObj.examSeatingPlan = [];
  dbObj.mobileAlerts = [];
  dbObj.timetableMedia = [];
  dbObj.examMedia = [];
  dbObj.notificationLogs = [];
  dbObj.adminUsers = dbObj.adminUsers.filter((a) => a.role === 'SUPER_ADMIN');
  dbObj.adminSessions = dbObj.adminSessions.filter((s) => s.role === 'SUPER_ADMIN');

  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true, ...buildPublicAppState(dbObj) };
}

export async function createStudentInDb(payload: {
  rollNumber: string;
  name: string;
  email?: string;
  departmentId: string;
  semester: number;
  section?: string;
  shift?: ShiftType;
  feeStatus?: FeeStatus;
  feeAmount?: number;
  password?: string;
}): Promise<
  | { ok: true; student: StudentAccount; version: number; state: AppState }
  | { ok: false; status: number; error: string }
> {
  const dbObj = await getDb();
  const name = payload.name?.trim();
  const rollNumber = payload.rollNumber?.trim().toUpperCase();
  if (!name || !rollNumber) {
    return { ok: false, status: 400, error: 'Student Name and Roll Number are required.' };
  }
  const deptId = payload.departmentId?.trim();
  if (!deptId || !dbObj.departments.some((d) => d.id === deptId)) {
    return { ok: false, status: 400, error: 'Valid department is required.' };
  }
  if ((dbObj.students || []).some((s) => s.rollNumber.toLowerCase() === rollNumber.toLowerCase())) {
    return { ok: false, status: 409, error: `Student "${rollNumber}" already exists.` };
  }

  const sem = Math.max(1, Math.min(12, Number(payload.semester) || 1));
  const shift: ShiftType = payload.shift === 'Evening' ? 'Evening' : 'Morning';
  const secName = normalizeSectionName(payload.section || 'A');
  const link = resolveSubjectClassSectionLink(dbObj, {
    departmentId: deptId,
    semester: sem,
    shift,
    section: secName,
    enrolledStudents: 1,
  });

  const nowIso = new Date().toISOString();
  const feeStatus: FeeStatus = payload.feeStatus === 'Paid' ? 'Paid' : 'Unpaid';
  const record: StoredStudentRecord = {
    id: `stu-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    rollNumber,
    name,
    email: (payload.email?.trim() || `${rollNumber.toLowerCase()}@student.campusgrid.edu`).toLowerCase(),
    departmentId: deptId,
    classId: link.classId,
    sectionId: link.sectionId,
    semester: sem,
    section: secName,
    shift,
    feeStatus,
    feeAmount: Math.max(0, Number(payload.feeAmount) || 78500),
    feeDueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    feePaidAt: feeStatus === 'Paid' ? nowIso : null,
    challanNumber: `CH-2026-${3100 + (dbObj.students?.length || 0) + 1}`,
    status: 'Active',
    passwordVersion: 1,
    generatedPassword: payload.password?.trim() || computeStudentRollPassword(rollNumber, 1),
    createdAt: nowIso,
    passwordHash: hashPasswordScrypt(payload.password?.trim() || computeStudentRollPassword(rollNumber, 1)),
  };

  dbObj.students = [record, ...(dbObj.students || [])];
  const secIdx = dbObj.sections.findIndex((s) => s.id === link.sectionId);
  if (secIdx >= 0) {
    const existingList = dbObj.sections[secIdx].students || [];
    dbObj.sections[secIdx] = {
      ...dbObj.sections[secIdx],
      enrolledStudents: Math.max(dbObj.sections[secIdx].enrolledStudents, existingList.length + 1),
      students: [
        ...existingList,
        { id: record.id, rollNumber: record.rollNumber, name: record.name },
      ],
    };
  }
  dbObj.settings.isWorkspaceEmptyCleared = false;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);

  const { passwordHash: _ignored, ...publicStudent } = record;
  return { ok: true, student: publicStudent, ...buildPublicAppState(dbObj) };
}

export async function saveCampusInDb(payload: {
  id?: string;
  code: string;
  name: string;
  city: string;
  address?: string;
  isActive?: boolean;
}) {
  const dbObj = await getDb();
  const code = payload.code.trim().toUpperCase();
  const name = payload.name.trim();
  const city = payload.city.trim() || 'Main City';
  const campuses = [...(dbObj.campuses || [])];
  let savedCampus: Campus;
  const idx = payload.id ? campuses.findIndex((c) => c.id === payload.id) : -1;
  if (idx >= 0) {
    savedCampus = {
      ...campuses[idx],
      code,
      name,
      city,
      address: payload.address?.trim() || '',
      isActive: payload.isActive !== false,
    };
    campuses[idx] = savedCampus;
  } else {
    savedCampus = {
      id: `camp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      code,
      name,
      city,
      address: payload.address?.trim() || '',
      isActive: true,
    };
    campuses.push(savedCampus);
  }
  dbObj.campuses = campuses;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { campus: savedCampus, ...buildPublicAppState(dbObj) };
}

export async function deleteCampusInDb(campusId: string) {
  const dbObj = await getDb();
  if ((dbObj.campuses || []).length <= 1) {
    return { ok: false as const, status: 400, error: 'At least one campus must remain active.' };
  }
  dbObj.campuses = (dbObj.campuses || []).filter((c) => c.id !== campusId);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, ...buildPublicAppState(dbObj) };
}

export async function importAdmissionsPayloadInDb(payload: {
  rawTextOrJson: string | unknown;
  url?: string;
  urlKind?: 'admission' | 'merit';
  defaultDepartmentId?: string;
}) {
  const dbObj = await getDb();
  const fallbackDeptId = payload.defaultDepartmentId || dbObj.departments[0]?.id || 'dept-cs';
  const parsedList = parseAdmissionsFromPayload(payload.rawTextOrJson, fallbackDeptId, dbObj.departments);
  if (parsedList.length === 0) {
    return { ok: false as const, status: 400, error: 'No valid admission applicant records found.' };
  }
  const nowIso = new Date().toISOString();
  const existingCount = dbObj.admissions?.length || 0;
  const created: AdmissionApplication[] = parsedList.map((item, idx) => {
    const pct = item.totalMarks > 0 ? Math.round((item.marksObtained / item.totalMarks) * 10000) / 100 : 0;
    const tracking = item.trackingId?.trim() || `TRK-2026-${String(existingCount + idx + 101).padStart(4, '0')}`;
    return {
      id: `adm-url-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`,
      applicationCode: tracking,
      trackingId: tracking,
      fullName: item.fullName,
      fatherName: item.fatherName || undefined,
      email: item.email,
      phone: item.phone,
      cnicOrId: item.cnicOrId,
      departmentId: item.departmentId,
      preferredShift: item.preferredShift,
      marksObtained: item.marksObtained,
      totalMarks: item.totalMarks,
      percentage: pct,
      meritScore: item.meritScore ?? pct,
      minRequiredPercentage: item.minRequiredPercentage ?? 60,
      documentsSubmitted: item.documentsSubmitted,
      documentsVerified: false,
      meritRank: null,
      status: 'Pending',
      createdAt: nowIso,
    };
  });
  if (payload.url) {
    if (payload.urlKind === 'merit') dbObj.settings.meritListUrl = payload.url;
    else dbObj.settings.admissionPortalUrl = payload.url;
  }
  dbObj.admissions = [...created, ...(dbObj.admissions || [])];
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, importedCount: created.length, ...buildPublicAppState(dbObj) };
}

export async function markAdmissionPaidAndOnboardInDb(applicationId: string, actorName: string) {
  const dbObj = await getDb();
  const targetApp = (dbObj.admissions || []).find((a) => a.id === applicationId);
  if (!targetApp) {
    return { ok: false as const, status: 404, error: 'Admission application not found.' };
  }
  const existingPublicStudents: StudentAccount[] = (dbObj.students || []).map(
    ({ passwordHash: _ignored, ...rest }) => rest
  );
  const result = onboardPaidStudentFromApplication({
    application: targetApp,
    departments: dbObj.departments,
    classes: dbObj.classes,
    sections: dbObj.sections,
    existingStudents: existingPublicStudents,
    subjects: dbObj.subjects,
    timetable: dbObj.timetable,
    examNotifications: dbObj.examNotifications || [],
    maxSectionCapacity: dbObj.settings.maxSectionCapacity ?? 40,
    semesterStartDate: dbObj.settings.semesterStartDate,
    semesterEndDate: dbObj.settings.semesterEndDate,
    academicTerm: dbObj.settings.academicTerm,
    actorName,
  });

  dbObj.classes = result.classes;
  dbObj.sections = result.sections;
  dbObj.admissions = (dbObj.admissions || []).map((a) =>
    a.id === result.application.id ? result.application : a
  );
  const genPass = computeStudentRollPassword(result.student.rollNumber, 1);
  const passHash = hashPasswordScrypt(genPass);
  if (result.isNewStudent) {
    dbObj.students = [
      { ...result.student, passwordVersion: 1, generatedPassword: genPass, passwordHash: passHash },
      ...(dbObj.students || []),
    ];
  } else {
    dbObj.students = (dbObj.students || []).map((s) => {
      if (s.id !== result.student.id) return s;
      const ver = Math.max(1, Number(s.passwordVersion) || 1);
      const pw = s.generatedPassword || computeStudentRollPassword(s.rollNumber, ver);
      return {
        ...result.student,
        passwordVersion: ver,
        generatedPassword: pw,
        passwordHash: s.passwordHash || hashPasswordScrypt(pw),
      };
    });
  }
  dbObj.mobileAlerts = [result.mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return {
    ok: true as const,
    application: result.application,
    student: result.student,
    semesterPackage: result.semesterPackage,
    mobileAlert: result.mobileAlert,
    ...buildPublicAppState(dbObj),
  };
}

export async function saveStudentCourseRegistrationInDb(payload: {
  studentId: string;
  selectedCourses: Array<{ subjectId: string; tag: CourseRegistrationTag }>;
  maxCreditHours?: number;
}) {
  const dbObj = await getDb();
  const stu = (dbObj.students || []).find(
    (s) => s.id === payload.studentId || s.rollNumber === payload.studentId
  );
  if (!stu) return { ok: false as const, status: 404, error: 'Student account not found.' };
  const check = validateAndBuildCourseRegistration({
    studentId: stu.id,
    academicTerm: dbObj.settings.academicTerm || 'Fall 2026',
    subjects: dbObj.subjects,
    selectedCourses: payload.selectedCourses,
    maxCreditHours: payload.maxCreditHours ?? 21,
  });
  if (!check.ok) return { ok: false as const, status: 400, error: check.error };
  dbObj.courseRegistrations = [
    check.registration,
    ...(dbObj.courseRegistrations || []).filter((r) => r.studentId !== stu.id),
  ];
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  const portal = await getStudentPortalDataInDb(stu.id);
  return { ok: true as const, registration: check.registration, portal, ...buildPublicAppState(dbObj) };
}

export async function updateStudentAcademicTagInDb(payload: {
  studentId: string;
  academicTag: CourseRegistrationTag;
  retakeSubjectIds?: string[];
}): Promise<
  | { ok: true; student: StudentAccount; version: number; state: AppState }
  | { ok: false; status: number; error: string }
> {
  const dbObj = await getDb();
  const stu = (dbObj.students || []).find(
    (s) => s.id === payload.studentId || s.rollNumber === payload.studentId
  );
  if (!stu) return { ok: false, status: 404, error: 'Student account not found.' };
  const allowedTags: CourseRegistrationTag[] = ['Regular', 'Repeater', 'Improver'];
  const nextTag: CourseRegistrationTag = allowedTags.includes(payload.academicTag)
    ? payload.academicTag
    : 'Regular';
  const validSubSet = new Set(dbObj.subjects.map((s) => s.id));
  const nextRetakes =
    nextTag === 'Regular'
      ? []
      : Array.from(
          new Set((payload.retakeSubjectIds || []).filter((id) => validSubSet.has(id)))
        );

  stu.academicTag = nextTag;
  stu.retakeSubjectIds = nextRetakes;

  const sectionSubs = dbObj.subjects.filter(
    (s) =>
      isSubjectAssignedToDepartment(s, stu.departmentId) &&
      s.semester === stu.semester &&
      (s.section || 'A') === (stu.section || 'A') &&
      s.shift === stu.shift
  );
  const combinedCourses = [
    ...sectionSubs.map((s) => ({ subjectId: s.id, tag: 'Regular' as CourseRegistrationTag })),
    ...nextRetakes
      .filter((id) => !sectionSubs.some((s) => s.id === id))
      .map((id) => ({ subjectId: id, tag: nextTag })),
  ];
  const reg = validateAndBuildCourseRegistration({
    studentId: stu.id,
    academicTerm: dbObj.settings.academicTerm || 'Fall 2026',
    subjects: dbObj.subjects,
    selectedCourses: combinedCourses,
    maxCreditHours: 24,
  });
  if (reg.ok) {
    dbObj.courseRegistrations = [
      reg.registration,
      ...(dbObj.courseRegistrations || []).filter((r) => r.studentId !== stu.id),
    ];
  }
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  const { passwordHash: _ignored, ...safeStudent } = stu;
  return { ok: true, student: safeStudent, ...buildPublicAppState(dbObj) };
}

export async function createQrSessionInDb(payload: {
  teacherId: string;
  subjectId: string;
  departmentId: string;
  classId: string;
  sectionId: string;
  semester: number;
  section: string;
  slotIndex: number;
  day: DayOfWeek;
  date?: string;
  roomId?: string;
  rotationSeconds?: number;
}) {
  const dbObj = await getDb();
  const teacher = dbObj.teachers.find((t) => t.id === payload.teacherId);
  const sub = dbObj.subjects.find((s) => s.id === payload.subjectId);
  if (!sub) return { ok: false as const, status: 400, error: 'Valid subject is required.' };
  const rotationSeconds = Math.max(15, Math.min(60, Math.round(Number(payload.rotationSeconds) || 25)));
  const now = Date.now();
  const token = normalizeQrToken(
    `CG-${sub.code.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
  );
  const qrSession: QrAttendanceSession = {
    id: `qr-${now}-${crypto.randomBytes(2).toString('hex')}`,
    token,
    teacherId: payload.teacherId,
    teacherName: teacher?.name || 'Faculty',
    subjectId: sub.id,
    subjectCode: sub.code,
    subjectName: sub.name,
    departmentId: payload.departmentId || sub.departmentId,
    classId: payload.classId || sub.classId || '',
    sectionId: payload.sectionId || sub.sectionId || '',
    semester: Number(payload.semester) || sub.semester || 1,
    section: payload.section || sub.section || 'A',
    slotIndex: Number(payload.slotIndex) || 0,
    day: payload.day || 'Monday',
    date: payload.date || new Date(now).toISOString().slice(0, 10),
    roomId: payload.roomId || null,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + rotationSeconds * 1000).toISOString(),
    rotationSeconds,
    verifiedStudentIds: [],
  };
  dbObj.qrSessions = [
    qrSession,
    ...(dbObj.qrSessions || []).filter(
      (q) =>
        !(
          q.teacherId === qrSession.teacherId &&
          q.subjectId === qrSession.subjectId &&
          q.section === qrSession.section
        )
    ),
  ].slice(0, 30);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, qrSession, ...buildPublicAppState(dbObj) };
}

export async function scanQrAttendanceInDb(payload: {
  token: string;
  studentId?: string;
  rollNumber?: string;
}) {
  const dbObj = await getDb();
  const rawToken = normalizeQrToken(payload.token);
  const qrSession = (dbObj.qrSessions || []).find(
    (q) => normalizeQrToken(q.token) === rawToken || normalizeQrToken(q.id) === rawToken
  );
  if (!qrSession) return { ok: false as const, status: 404, error: 'Invalid QR attendance code.' };
  const expiresMs = Date.parse(qrSession.expiresAt);
  if (!Number.isFinite(expiresMs) || Date.now() > expiresMs + QR_GRACE_WINDOW_MS) {
    return { ok: false as const, status: 410, error: 'Anti-Proxy Block: QR code has expired.' };
  }
  const stuQuery = String(payload.rollNumber || '').trim().toLowerCase();
  const stu = (dbObj.students || []).find(
    (s) =>
      (payload.studentId && s.id === payload.studentId) ||
      (stuQuery && s.rollNumber.trim().toLowerCase() === stuQuery)
  );
  if (!stu) return { ok: false as const, status: 404, error: 'Student identity not found.' };
  if (!qrSession.verifiedStudentIds.includes(stu.id)) {
    qrSession.verifiedStudentIds = [...qrSession.verifiedStudentIds, stu.id];
  }
  const cohortStudents = (dbObj.students || []).filter(
    (s) =>
      (qrSession.sectionId && s.sectionId === qrSession.sectionId) ||
      (s.departmentId === qrSession.departmentId &&
        s.semester === qrSession.semester &&
        s.section === qrSession.section)
  );
  const existingIdx = (dbObj.attendanceRecords || []).findIndex(
    (r) =>
      r.date === qrSession.date &&
      r.subjectId === qrSession.subjectId &&
      r.slotIndex === qrSession.slotIndex
  );
  let record: AttendanceRecord;
  if (existingIdx >= 0) {
    const existing = dbObj.attendanceRecords![existingIdx];
    const hasStu = existing.entries.some((e) => e.studentId === stu.id || e.rollNumber === stu.rollNumber);
    const updatedEntries: AttendanceEntryItem[] = hasStu
      ? existing.entries.map((e) =>
          e.studentId === stu.id || e.rollNumber === stu.rollNumber ? { ...e, status: 'Present' } : e
        )
      : [...existing.entries, { studentId: stu.id, rollNumber: stu.rollNumber, studentName: stu.name, status: 'Present' }];
    record = { ...existing, entries: updatedEntries };
    dbObj.attendanceRecords![existingIdx] = record;
  } else {
    record = {
      id: `att-qr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      date: qrSession.date,
      departmentId: qrSession.departmentId,
      classId: qrSession.classId,
      sectionId: qrSession.sectionId,
      semester: qrSession.semester,
      section: qrSession.section,
      subjectId: qrSession.subjectId,
      subjectCode: qrSession.subjectCode,
      subjectName: qrSession.subjectName,
      teacherId: qrSession.teacherId,
      slotIndex: qrSession.slotIndex,
      entries:
        cohortStudents.length > 0
          ? cohortStudents.map((s) => ({
              studentId: s.id,
              rollNumber: s.rollNumber,
              studentName: s.name,
              status: s.id === stu.id ? 'Present' : 'Absent',
            }))
          : [{ studentId: stu.id, rollNumber: stu.rollNumber, studentName: stu.name, status: 'Present' }],
      markedBy: `QR Verified (${qrSession.teacherName})`,
      createdAt: new Date().toISOString(),
    };
    dbObj.attendanceRecords = [record, ...(dbObj.attendanceRecords || [])];
  }
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, qrSession, record, ...buildPublicAppState(dbObj) };
}

export async function autoGenerateExamDatesheetInDb(
  payload: {
    examType: 'Midterm' | 'Final' | 'Practical';
    startDate: string;
    departmentId?: string;
    replaceExisting?: boolean;
  },
  actorName: string
) {
  const dbObj = await getDb();
  const publicStudents: StudentAccount[] = (dbObj.students || []).map(
    ({ passwordHash: _ignored, ...rest }) => rest
  );
  const generated = generateClashFreeExamDatesheetAndSeating({
    examType: payload.examType || 'Final',
    startDate: payload.startDate || '2026-12-14',
    departments: dbObj.departments,
    subjects: dbObj.subjects,
    rooms: dbObj.rooms,
    students: publicStudents,
    actorName,
    departmentId: payload.departmentId,
  });
  dbObj.examNotifications = generated.exams;
  dbObj.examSeatingPlan = generated.seatingPlan;
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return {
    exams: generated.exams,
    seatingPlan: generated.seatingPlan,
    ...buildPublicAppState(dbObj),
  };
}

export async function performEmergencyActionInDb(
  payload:
    | { action: 'cancel_class'; entryId: string; reason?: string }
    | { action: 'change_room'; entryId: string; newRoomId: string; reason?: string }
    | { action: 'assign_substitute'; entryId: string; substituteTeacherId: string; reason?: string }
    | {
        action: 'reschedule_class';
        entryId: string;
        newDay: DayOfWeek;
        newSlotIndex: number;
        newRoomId?: string;
        reason?: string;
      }
    | {
        action: 'extra_class';
        departmentId: string;
        subjectId: string;
        teacherId: string;
        roomId: string;
        day: DayOfWeek;
        slotIndex: number;
        shift: ShiftType;
        semester: number;
        section: string;
        reason?: string;
      },
  actorName: string
) {
  const dbObj = await getDb();
  const nowIso = new Date().toISOString();
  const slots = getEffectiveTimeSlots({ shiftConfig: dbObj.settings.shiftConfig });
  const slotLabel = (idx: number) => slots.find((s) => s.index === idx)?.label || `Slot #${idx + 1}`;
  let alert: MobilePushAlert;

  if (payload.action === 'cancel_class') {
    const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
    if (!entry) return { ok: false as const, status: 404, error: 'Class not found.' };
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    dbObj.timetable = dbObj.timetable.filter((e) => e.id !== payload.entryId);
    const msg = `CLASS CANCELED: ${sub?.code || 'Class'} (Sem ${entry.semester} Sec ${entry.section || 'A'}) on ${entry.day} (${slotLabel(entry.slotIndex)}).`;
    alert = {
      id: `mba-can-${Date.now()}`,
      title: `Class Canceled · ${sub?.code || 'Lecture'}`,
      message: msg,
      category: 'cancel',
      departmentId: entry.departmentId,
      semester: entry.semester,
      section: entry.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: actorName,
      createdAt: nowIso,
    };
  } else if (payload.action === 'change_room') {
    const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
    if (!entry) return { ok: false as const, status: 404, error: 'Class not found.' };
    const newRoom = dbObj.rooms.find((r) => r.id === payload.newRoomId);
    if (!newRoom) return { ok: false as const, status: 404, error: 'Room not found.' };
    entry.roomId = newRoom.id;
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    const msg = `ROOM CHANGED: ${sub?.code || 'Class'} on ${entry.day} (${slotLabel(entry.slotIndex)}) moved to ${newRoom.code}.`;
    alert = {
      id: `mba-rm-${Date.now()}`,
      title: `Room Changed · ${newRoom.code}`,
      message: msg,
      category: 'room_change',
      departmentId: entry.departmentId,
      semester: entry.semester,
      section: entry.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: actorName,
      createdAt: nowIso,
    };
  } else if (payload.action === 'assign_substitute') {
    const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
    if (!entry) return { ok: false as const, status: 404, error: 'Class not found.' };
    const t = dbObj.teachers.find((x) => x.id === payload.substituteTeacherId);
    if (!t) return { ok: false as const, status: 404, error: 'Substitute teacher not found.' };
    entry.originalTeacherId = entry.originalTeacherId || entry.teacherId;
    entry.teacherId = t.id;
    entry.isSubstitute = true;
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    const msg = `SUBSTITUTE ASSIGNED: ${t.name} for ${sub?.code || 'Class'} on ${entry.day} (${slotLabel(entry.slotIndex)}).`;
    alert = {
      id: `mba-sub-${Date.now()}`,
      title: `Substitute · ${t.name}`,
      message: msg,
      category: 'schedule_change',
      departmentId: entry.departmentId,
      semester: entry.semester,
      section: entry.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: actorName,
      createdAt: nowIso,
    };
  } else if (payload.action === 'reschedule_class') {
    const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
    if (!entry) return { ok: false as const, status: 404, error: 'Class not found.' };
    const targetDay = payload.newDay;
    const targetSlot = Number(payload.newSlotIndex);
    const targetRoomId = payload.newRoomId?.trim() || entry.roomId;
    const room = dbObj.rooms.find((r) => r.id === targetRoomId);
    if (!room) return { ok: false as const, status: 404, error: 'Target room not found.' };
    const roomClash = dbObj.timetable.find(
      (e) => e.id !== entry.id && e.day === targetDay && e.slotIndex === targetSlot && e.roomId === targetRoomId
    );
    if (roomClash) {
      return { ok: false as const, status: 409, error: `Room clash: ${room.code} is already booked on ${targetDay} ${slotLabel(targetSlot)}.` };
    }
    if (entry.teacherId) {
      const teacherClash = dbObj.timetable.find(
        (e) => e.id !== entry.id && e.day === targetDay && e.slotIndex === targetSlot && e.teacherId === entry.teacherId
      );
      if (teacherClash) {
        return { ok: false as const, status: 409, error: `Teacher clash on ${targetDay} ${slotLabel(targetSlot)}.` };
      }
    }
    const oldDay = entry.day;
    const oldSlot = entry.slotIndex;
    entry.day = targetDay;
    entry.slotIndex = targetSlot;
    entry.roomId = targetRoomId;
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    const msg = `CLASS RESCHEDULED: ${sub?.code || 'Class'} (Sem ${entry.semester} Sec ${entry.section || 'A'}) moved from ${oldDay} ${slotLabel(oldSlot)} to ${targetDay} (${slotLabel(targetSlot)}) in ${room.code}.`;
    alert = {
      id: `mba-rsc-${Date.now()}`,
      title: `Rescheduled · ${sub?.code || 'Class'} -> ${targetDay}`,
      message: msg,
      category: 'schedule_change',
      departmentId: entry.departmentId,
      semester: entry.semester,
      section: entry.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: actorName,
      createdAt: nowIso,
    };
  } else {
    const sub = dbObj.subjects.find((s) => s.id === payload.subjectId);
    const t = dbObj.teachers.find((x) => x.id === payload.teacherId);
    const r = dbObj.rooms.find((x) => x.id === payload.roomId);
    if (!sub || !t || !r) return { ok: false as const, status: 400, error: 'Subject, teacher, and room required.' };
    dbObj.timetable = [
      ...dbObj.timetable,
      {
        id: `tt-extra-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        departmentId: payload.departmentId || sub.departmentId,
        semester: Number(payload.semester) || sub.semester,
        section: payload.section || sub.section || 'A',
        shift: payload.shift || sub.shift,
        day: payload.day,
        slotIndex: Number(payload.slotIndex),
        subjectId: sub.id,
        teacherId: t.id,
        roomId: r.id,
        sessionType: sub.isLab ? 'Lab' : 'Theory',
      },
    ];
    const msg = `EXTRA CLASS: ${sub.code} by ${t.name} in ${r.code} on ${payload.day} (${slotLabel(payload.slotIndex)}).`;
    alert = {
      id: `mba-ext-${Date.now()}`,
      title: `Extra Class · ${sub.code}`,
      message: msg,
      category: 'extra_class',
      departmentId: payload.departmentId || sub.departmentId,
      semester: Number(payload.semester) || sub.semester,
      section: payload.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: actorName,
      createdAt: nowIso,
    };
  }

  dbObj.mobileAlerts = [alert, ...(dbObj.mobileAlerts || [])].slice(0, 200);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, mobileAlert: alert, ...buildPublicAppState(dbObj) };
}

export async function bulkOnboardContinuingStudentsInDb(
  payload: {
    departmentId: string;
    semester: number;
    section: string;
    shift: ShiftType;
    defaultFeeStatus?: FeeStatus;
    defaultFeeAmount?: number;
    defaultAcademicTag?: CourseRegistrationTag;
    students: Array<{
      rollNumber: string;
      name: string;
      fatherName?: string;
      email?: string;
      section?: string;
      feeStatus?: FeeStatus;
      feeAmount?: number;
      academicTag?: CourseRegistrationTag;
    }>;
  },
  actorName: string
) {
  const dbObj = await getDb();
  const dept = dbObj.departments.find((d) => d.id === payload.departmentId);
  if (!dept) return { ok: false as const, status: 400, error: 'Valid target department is required.' };
  const sem = Math.max(1, Math.min(12, Number(payload.semester) || 1));
  const shift: ShiftType = payload.shift === 'Evening' ? 'Evening' : 'Morning';
  const defaultSec = normalizeSectionName(payload.section || 'A');
  const defaultFeeStatus: FeeStatus = payload.defaultFeeStatus === 'Unpaid' ? 'Unpaid' : 'Paid';
  const defaultFeeAmount = Math.max(0, Number(payload.defaultFeeAmount) || 78500);
  const defaultTag: CourseRegistrationTag = payload.defaultAcademicTag || 'Regular';
  const defaultPassHash = hashPasswordScrypt(DEFAULT_STUDENT_PASSWORD_HINT);
  const nowIso = new Date().toISOString();
  const term = dbObj.settings.academicTerm || 'Fall 2026';

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const studentsList = [...(dbObj.students || [])];
  const existingRegs = [...(dbObj.courseRegistrations || [])];

  const ensureCohortSection = (secName: string) => {
    let clsRow = dbObj.classes.find(
      (c) => c.departmentId === dept.id && c.semester === sem && c.shift === shift
    );
    if (!clsRow) {
      clsRow = {
        id: `cls-${dept.id}-sem${sem}-${shift === 'Evening' ? 'e' : 'm'}-${crypto.randomBytes(2).toString('hex')}`,
        departmentId: dept.id,
        name: `BS ${dept.code} ${formatSemesterOrdinal(sem)} Semester${shift === 'Evening' ? ' (Evening)' : ''}`,
        program: `BS ${dept.code}`,
        semester: sem,
        shift,
        createdAt: nowIso,
      };
      dbObj.classes.push(clsRow);
    }
    let secRow = dbObj.sections.find(
      (s) => s.classId === clsRow!.id && s.name.trim().toLowerCase() === secName.toLowerCase()
    );
    if (!secRow) {
      secRow = {
        id: `sec-${clsRow.id}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        classId: clsRow.id,
        departmentId: dept.id,
        name: secName,
        enrolledStudents: 0,
        maxCapacity: dbObj.settings.maxSectionCapacity ?? 40,
        students: [],
        createdAt: nowIso,
      };
      dbObj.sections.push(secRow);
    }
    return { classId: clsRow.id, sectionId: secRow.id };
  };

  for (const row of payload.students || []) {
    const roll = (row.rollNumber || '').trim().toUpperCase();
    const name = (row.name || '').trim();
    if (!roll || !name) {
      skippedCount += 1;
      continue;
    }
    const secName = normalizeSectionName(row.section || defaultSec);
    const feeStatus: FeeStatus = row.feeStatus === 'Unpaid' ? 'Unpaid' : row.feeStatus === 'Paid' ? 'Paid' : defaultFeeStatus;
    const feeAmount = Math.max(0, Number(row.feeAmount) || defaultFeeAmount);
    const academicTag: CourseRegistrationTag = row.academicTag || defaultTag;
    const link = ensureCohortSection(secName);

    const existingIdx = studentsList.findIndex(
      (s) => s.rollNumber.toLowerCase() === roll.toLowerCase()
    );
    let studentId = '';
    if (existingIdx >= 0) {
      const prev = studentsList[existingIdx];
      studentId = prev.id;
      studentsList[existingIdx] = {
        ...prev,
        name,
        fatherName: row.fatherName?.trim() || prev.fatherName,
        email: row.email?.trim().toLowerCase() || prev.email,
        departmentId: dept.id,
        classId: link.classId,
        sectionId: link.sectionId,
        semester: sem,
        section: secName,
        shift,
        feeStatus,
        feeAmount,
        feePaidAt: feeStatus === 'Paid' ? prev.feePaidAt || nowIso : null,
        academicTag,
        onboardedAt: prev.onboardedAt || nowIso,
      };
      updatedCount += 1;
    } else {
      studentId = `stu-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      studentsList.unshift({
        id: studentId,
        rollNumber: roll,
        name,
        fatherName: row.fatherName?.trim() || undefined,
        email: (
          row.email?.trim() || `${roll.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.campusgrid.edu`
        ).toLowerCase(),
        departmentId: dept.id,
        classId: link.classId,
        sectionId: link.sectionId,
        semester: sem,
        section: secName,
        shift,
        feeStatus,
        feeAmount,
        feeDueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        feePaidAt: feeStatus === 'Paid' ? nowIso : null,
        challanNumber: `CH-${new Date().getFullYear()}-${3500 + studentsList.length + 1}`,
        onboardedAt: nowIso,
        academicTag,
        status: 'Active',
        createdAt: nowIso,
        passwordHash: defaultPassHash,
      });
      addedCount += 1;
    }

    const secIdx = dbObj.sections.findIndex((s) => s.id === link.sectionId);
    if (secIdx >= 0) {
      const roster = dbObj.sections[secIdx].students || [];
      if (!roster.some((x) => x.id === studentId || x.rollNumber.toLowerCase() === roll.toLowerCase())) {
        const nextRoster = [...roster, { id: studentId, rollNumber: roll, name }];
        dbObj.sections[secIdx] = {
          ...dbObj.sections[secIdx],
          students: nextRoster,
          enrolledStudents: Math.max(dbObj.sections[secIdx].enrolledStudents, nextRoster.length),
        };
      }
    }

    if (!existingRegs.some((r) => r.studentId === studentId)) {
      const cohortSubs = dbObj.subjects.filter(
        (s) => s.departmentId === dept.id && s.semester === sem
      );
      if (cohortSubs.length > 0) {
        const courses = cohortSubs.map((s) => ({
          subjectId: s.id,
          code: s.code,
          name: s.name,
          creditHours: getSubjectCreditBreakdown(s).creditHours,
          tag: academicTag,
          semester: s.semester,
        }));
        existingRegs.push({
          studentId,
          academicTerm: term,
          maxCreditHours: 21,
          totalCredits: courses.reduce((acc, c) => acc + c.creditHours, 0),
          courses,
          updatedAt: nowIso,
        });
      }
    }
  }

  dbObj.students = studentsList;
  dbObj.courseRegistrations = existingRegs;
  const alertText = `CONTINUING STUDENTS ONBOARDED (${dept.code} Sem ${sem} Sec ${defaultSec}): ${addedCount} added, ${updatedCount} updated.`;
  const mobileAlert: MobilePushAlert = {
    id: `mba-cont-${Date.now()}`,
    title: `Bulk Cohort Enrolled · ${dept.code} Sem ${sem} Sec ${defaultSec}`,
    message: alertText,
    category: 'onboarding',
    departmentId: dept.id,
    semester: sem,
    section: defaultSec,
    targetRole: 'Students',
    whatsappText: alertText,
    createdBy: actorName,
    createdAt: nowIso,
  };
  dbObj.mobileAlerts = [mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return {
    ok: true as const,
    addedCount,
    updatedCount,
    skippedCount,
    mobileAlert,
    ...buildPublicAppState(dbObj),
  };
}

export async function saveClassMediaDocumentInDb(
  payload: Omit<ClassMediaDocument, 'id' | 'uploadedBy' | 'createdAt'>,
  actorName: string
) {
  const dbObj = await getDb();
  const nowIso = new Date().toISOString();
  const normalizedSec =
    !payload.section || payload.section.trim().toLowerCase() === 'all'
      ? 'All'
      : normalizeSectionName(payload.section);
  const media: ClassMediaDocument = {
    id: `cmd-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    ...payload,
    section: normalizedSec,
    uploadedBy: actorName,
    createdAt: nowIso,
  };
  if (payload.kind === 'timetable') {
    dbObj.timetableMedia = [media, ...(dbObj.timetableMedia || [])].slice(0, 60);
  } else {
    dbObj.examMedia = [media, ...(dbObj.examMedia || [])].slice(0, 60);
  }
  const deptCode = dbObj.departments.find((d) => d.id === media.departmentId)?.code || media.departmentId;
  const secLabel = normalizedSec === 'All' ? 'All Sections' : `Sec ${normalizedSec}`;
  const msg =
    media.kind === 'timetable'
      ? `TIMETABLE ${media.fileType.toUpperCase()} SHARED (${deptCode} Sem ${media.semester} ${secLabel}): "${media.title}".`
      : `EXAM DATE SHEET ${media.fileType.toUpperCase()} SHARED (${deptCode} Sem ${media.semester} ${secLabel}): "${media.title}" (Fee-Paid students only).`;
  const mobileAlert: MobilePushAlert = {
    id: `mba-med-${Date.now()}`,
    title:
      media.kind === 'timetable'
        ? `Timetable Uploaded · ${deptCode} S${media.semester} ${secLabel}`
        : `Exam Date Sheet Uploaded · ${deptCode} S${media.semester} ${secLabel}`,
    message: msg,
    category: media.kind === 'timetable' ? 'schedule_change' : 'exam',
    departmentId: media.departmentId,
    semester: media.semester,
    section: normalizedSec,
    targetRole: media.kind === 'exam_datesheet' ? 'Students' : 'All',
    whatsappText: msg,
    createdBy: actorName,
    createdAt: nowIso,
  };
  dbObj.mobileAlerts = [mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, media, mobileAlert, ...buildPublicAppState(dbObj) };
}

export async function deleteClassMediaDocumentInDb(
  mediaId: string,
  kind: 'timetable' | 'exam_datesheet'
) {
  const dbObj = await getDb();
  if (kind === 'timetable') {
    dbObj.timetableMedia = (dbObj.timetableMedia || []).filter((m) => m.id !== mediaId);
  } else {
    dbObj.examMedia = (dbObj.examMedia || []).filter((m) => m.id !== mediaId);
  }
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, ...buildPublicAppState(dbObj) };
}

export async function importTimetableEntriesInDb(
  payload: {
    entries: TimetableEntry[];
    replaceMode: 'all' | 'scope';
    departmentId?: string;
    semester?: number;
    section?: string;
    sourceLabel?: string;
  },
  actorName: string
) {
  const dbObj = await getDb();
  const scopedKeySet = new Set(
    (payload.entries || []).map(
      (e) => `${e.departmentId}|${e.semester}|${(e.section || 'A').toUpperCase()}|${e.shift}`
    )
  );
  const retained =
    payload.replaceMode === 'all'
      ? []
      : dbObj.timetable.filter((existing) => {
          if (payload.departmentId && payload.semester) {
            return !(
              existing.departmentId === payload.departmentId &&
              existing.semester === payload.semester &&
              (!payload.section ||
                payload.section === 'All' ||
                (existing.section || 'A').toUpperCase() === payload.section.toUpperCase())
            );
          }
          const k = `${existing.departmentId}|${existing.semester}|${(existing.section || 'A').toUpperCase()}|${existing.shift}`;
          return !scopedKeySet.has(k);
        });
  const merged = [...retained, ...(payload.entries || [])];
  const slots = getEffectiveTimeSlots({ shiftConfig: dbObj.settings.shiftConfig });
  const check = verifyTimetable({
    timetable: merged,
    teachers: dbObj.teachers,
    rooms: dbObj.rooms,
    subjects: dbObj.subjects,
    timeSlots: slots,
  });
  if (check.teacherClashes > 0 || check.roomClashes > 0 || check.studentClashes > 0) {
    return {
      ok: false as const,
      status: 409,
      error: `Imported schedule has clashes (Teacher: ${check.teacherClashes}, Room: ${check.roomClashes}, Section: ${check.studentClashes}).`,
    };
  }
  dbObj.timetable = merged;
  const msg = `TIMETABLE IMPORTED: ${payload.entries.length} clash-free sessions imported by ${actorName}.`;
  const mobileAlert: MobilePushAlert = {
    id: `mba-ttimp-${Date.now()}`,
    title: 'Timetable Imported',
    message: msg,
    category: 'schedule_change',
    departmentId: payload.departmentId || null,
    semester: payload.semester ?? null,
    section: payload.section ?? null,
    targetRole: 'All',
    whatsappText: msg,
    createdBy: actorName,
    createdAt: new Date().toISOString(),
  };
  dbObj.mobileAlerts = [mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);
  bumpVersion(dbObj);
  await persistDatabase(dbObj);
  return { ok: true as const, importedCount: payload.entries.length, mobileAlert, ...buildPublicAppState(dbObj) };
}



