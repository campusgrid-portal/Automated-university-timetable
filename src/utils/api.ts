import {
  DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
  DEFAULT_SHIFT_CONFIG,
  getEffectiveTimeSlots,
  type AbsentRecord,
  type AcademicClass,
  type AdminAccountSummary,
  type AdmissionApplication,
  type AppState,
  type AttendanceEntryItem,
  type AttendanceRecord,
  type AuditLogEntry,
  type AuthSession,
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
  type FeeStatus,
  type FeedbackWindowConfig,
  type MobilePushAlert,
  type NoticeAudience,
  type NoticeCategory,
  type NoticeItem,
  type NotificationDirectoryRecipient,
  type NotificationLogEntry,
  type NotificationRecipientRole,
  type QrAttendanceSession,
  type RbacRole,
  type Room,
  type RoomType,
  type SaasPlanConfig,
  type SectionStudent,
  type SelectiveDeleteOptions,
  type SemesterPackageSummary,
  type ShiftConfig,
  type ShiftType,
  type SmtpStatusSummary,
  type StudentAccount,
  type StudentCourseRegistration,
  type StudentPortalData,
  type Subject,
  type SubjectCategory,
  type Teacher,
  type TeacherFeedbackEntry,
  type TeacherRatingSummary,
  type TeacherShift,
  type TimetableEntry,
  type UnscheduledSubjectWarning,
} from '../types/timetable';
import { MOBILE_ADMIN_RESTRICTION_MESSAGE, isMobileInterface } from './device';
import {
  QR_GRACE_WINDOW_MS,
  computeAdminGeneratedPassword,
  computeStudentRollPassword,
  inferDefaultRoomBlock,
  inferDefaultRoomFloor,
  loadActiveQrSessionsFromStorage,
  mergeActiveQrSessions,
  normalizeQrToken,
  saveActiveQrSessionsToStorage,
} from './credentials';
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
} from './erpEngine';
import {
  findAlternativeSlotsForEntry,
  generateTimetable,
  isSubjectAssignedToDepartment,
  isTeacherAvailableAt,
  verifyTimetable,
} from './scheduler';

import {
  applyDatasetBundleToState,
  normalizeDatasetInput,
  type DatasetEntityCategory,
} from './datasetImporter';
import {
  DEFAULT_DEPARTMENTS,
  DEFAULT_PASSWORDS,
  DEFAULT_ROOMS,
  buildErpSeedData,
  getRichUniversitySeed,
} from './seedData';
import { BSIT5E_STUDENTS, injectBsit5eIntoDatabase } from './bsit5eData';
import { createInitialDemoState } from './storage';

export const LOCAL_DB_STORAGE_KEY = 'campusgrid_local_db_v5';
export const LOCAL_BACKUPS_STORAGE_KEY = 'campusgrid_local_backups_v1';
export const LOCAL_SESSION_STORAGE_KEY = 'campusgrid_auth_session_v1';
export const LOCAL_DB_UPDATED_EVENT = 'campusgrid-db-updated';
export const CLOUD_SYNC_UPDATED_EVENT = 'campusgrid-cloud-sync-updated';
export const GITHUB_TOKEN_STORAGE_KEY = 'cg_gh_token';

const CACHE_KEY = 'campusgrid_cached_state_v10';
const SEMESTERS_COUNT = 8;

const GITHUB_REPO_OWNER = 'campusgrid-portal';
const GITHUB_REPO_NAME = 'Automated-university-timetable';
const GITHUB_LIVE_DB_PATH = 'live-db.json';
const GITHUB_BRANCH = 'main';
const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
const GITHUB_CONTENTS_URL = `${GITHUB_API_BASE}/contents/${GITHUB_LIVE_DB_PATH}`;

const DEFAULT_SUPER_ADMIN_EMAIL = 'superadmin@campusgrid.edu';
const DEFAULT_SUPER_ADMIN_PASSWORD = [65, 100, 109, 105, 110, 64, 49, 50, 51]
  .map((c) => String.fromCharCode(c))
  .join('');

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
  unscheduledSubjects?: UnscheduledSubjectWarning[];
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

interface BackupSnapshotFile {
  format: 'campusgrid-backup-v1';
  meta: BackupSnapshotMeta;
  data: CampusGridDatabase;
}

interface AdminContext {
  token: string;
  adminUserId: string;
  rbacRole: 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN';
  fullName: string;
  departmentId: string;
  departmentName: string;
  allowedDepartmentIds: string[];
  permissions: DepartmentAdminPermissions;
  isRegistrar: boolean;
  email?: string;
}

// =========================================================================
// Pure-JS Browser Helpers (Zero Node / Network Dependencies)
// =========================================================================

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function utf8ToBytes(str: string): number[] {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(str));
  }
  const encoded = unescape(encodeURIComponent(str));
  const out: number[] = [];
  for (let i = 0; i < encoded.length; i++) {
    out.push(encoded.charCodeAt(i));
  }
  return out;
}

function sha256Hex(input: string): string {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  const msg = utf8ToBytes(input);
  const bitLen = msg.length * 8;
  msg.push(0x80);
  while ((msg.length % 64) !== 56) msg.push(0);

  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  msg.push((highBits >>> 24) & 0xff, (highBits >>> 16) & 0xff, (highBits >>> 8) & 0xff, highBits & 0xff);
  msg.push((lowBits >>> 24) & 0xff, (lowBits >>> 16) & 0xff, (lowBits >>> 8) & 0xff, lowBits & 0xff);

  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const w = new Array<number>(64);

  for (let offset = 0; offset < msg.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] =
        (msg[offset + i * 4] << 24) |
        (msg[offset + i * 4 + 1] << 16) |
        (msg[offset + i * 4 + 2] << 8) |
        msg[offset + i * 4 + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
  }

  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

function hashPasswordLocal(password: string): string {
  const salt = randomHex(16);
  const digest = sha256Hex(`${salt}:${password}`);
  return `local:${salt}:${digest}`;
}

function verifyPasswordLocal(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  if (storedHash.startsWith('local:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, salt, expected] = parts;
    return sha256Hex(`${salt}:${password}`) === expected;
  }
  if (/^[a-f0-9]{64}$/i.test(storedHash)) {
    return sha256Hex(`campusgrid-salt:${password}`) === storedHash.toLowerCase();
  }
  return storedHash === password;
}

function normalizeTeacherShift(value: unknown): TeacherShift {
  if (value === 'Morning' || value === 'Evening' || value === 'Both') return value;
  return 'Both';
}

function normalizeSubjectShift(value: unknown): ShiftType {
  return value === 'Evening' ? 'Evening' : 'Morning';
}

function normalizeSubjectCategory(value: unknown): SubjectCategory {
  if (typeof value !== 'string') return 'Core';
  const v = value.trim().toLowerCase();
  if (v === 'general education' || v === 'gen ed' || v === 'gened') return 'General Education';
  if (v === 'arts & humanities' || v === 'arts' || v === 'humanities') return 'Arts & Humanities';
  if (
    v === 'math & science' ||
    v === 'math' ||
    v === 'mathematics' ||
    v === 'science' ||
    v === 'quantitative'
  ) {
    return 'Math & Science';
  }
  if (v === 'interdisciplinary' || v === 'elective' || v === 'cross-department') {
    return 'Interdisciplinary';
  }
  return 'Core';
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

function sanitizeSectionStudents(raw: unknown): SectionStudent[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: SectionStudent[] = [];
  for (let i = 0; i < Math.min(250, raw.length); i++) {
    const item = raw[i] as Partial<SectionStudent> | null;
    if (!item || typeof item !== 'object') continue;
    const rollNumber =
      typeof item.rollNumber === 'string' ? item.rollNumber.trim().slice(0, 40) : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 80) : '';
    if (!name && !rollNumber) continue;
    cleaned.push({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `stu-${Date.now()}-${i}`,
      rollNumber: rollNumber || `ROLL-${String(i + 1).padStart(3, '0')}`,
      name: name || rollNumber,
    });
  }
  return cleaned;
}

// =========================================================================
// LocalStorage Session Persistence
// =========================================================================

let memoryAuthToken: string | null = null;
let memoryAuthSession: AuthSession | null = null;

function readSessionFromStorage(): AuthSession | null {
  if (memoryAuthSession) return memoryAuthSession;
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession | null;
    if (!parsed || !parsed.role) return null;
    memoryAuthSession = parsed;
    memoryAuthToken = parsed.token ?? null;
    return parsed;
  } catch {
    return null;
  }
}

export function loadSavedSession(): AuthSession | null {
  return readSessionFromStorage();
}

export function saveAuthSession(session: AuthSession | null): void {
  memoryAuthSession = session;
  memoryAuthToken = session?.token ?? null;
  if (typeof localStorage === 'undefined') return;
  try {
    if (session) {
      localStorage.setItem(LOCAL_SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(LOCAL_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function resolveBearerToken(session: AuthSession | null): Promise<string | null> {
  if (!session || session.role !== 'admin') return null;
  return memoryAuthToken || session.token || null;
}

export function loadCachedState(): AppState | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppState;
  } catch {
    return null;
  }
}

export function saveCachedState(state: AppState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    // Avoid duplicating huge 7,000+ student payloads in CACHE_KEY (LOCAL_DB_STORAGE_KEY holds full DB)
    const compactState =
      Array.isArray(state.students) && state.students.length > 500
        ? { ...state, students: [] }
        : state;
    localStorage.setItem(CACHE_KEY, JSON.stringify(compactState));
  } catch {
    // Ignore storage quota errors
  }
}

// =========================================================================
// LocalStorage Database Engine
// =========================================================================

let memoryFallbackDb: CampusGridDatabase | null = null;

function emitLocalDbUpdated(kind: 'state' | 'notifications' | 'feedback'): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(LOCAL_DB_UPDATED_EVENT, { detail: { kind } }));
  } catch {
    // Ignore dispatch failure
  }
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

  if (!Array.isArray(dbObj.departments)) {
    dbObj.departments = [];
    dirty = true;
  }
  if (dbObj.departments.length === 0 && !dbObj.settings.isWorkspaceEmptyCleared) {
    const now = new Date().toISOString();
    dbObj.departments = DEFAULT_DEPARTMENTS.map((d) => ({
      ...d,
      passwordHash: hashPasswordLocal(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
      createdAt: now,
    }));
    dirty = true;
  }

  if (!Array.isArray(dbObj.rooms)) {
    dbObj.rooms = DEFAULT_ROOMS.map((r) => ({ ...r }));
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
  if (!Array.isArray(dbObj.teachers)) {
    dbObj.teachers = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.subjects)) {
    dbObj.subjects = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.timetable)) {
    dbObj.timetable = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.absentRecords)) {
    dbObj.absentRecords = [];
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

  // 1. Pre-seed Central Super Admin (superadmin@campusgrid.edu / Admin@123) on first load
  const existingSuper = dbObj.adminUsers.find((a) => a.role === 'SUPER_ADMIN');
  if (!existingSuper) {
    dbObj.adminUsers.push({
      id: 'adm-super-chancellor',
      email: DEFAULT_SUPER_ADMIN_EMAIL,
      fullName: 'University Super Admin',
      role: 'SUPER_ADMIN',
      passwordHash: hashPasswordLocal(DEFAULT_SUPER_ADMIN_PASSWORD),
      assignedDepartmentIds: ['*'],
      primaryDepartmentId: null,
      permissions: { ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS },
      isActive: true,
      createdAt: new Date().toISOString(),
      createdBy: 'system',
    });
    dirty = true;
  } else if (existingSuper.passwordHash.startsWith('scrypt:')) {
    // Migrate unverified server scrypt hash if restored onto static browser
    existingSuper.passwordHash = hashPasswordLocal(DEFAULT_SUPER_ADMIN_PASSWORD);
    existingSuper.isActive = true;
    dirty = true;
  }

  // 2. Ensure every department has an adminUsers row & valid browser passwordHash
  const usedEmails = new Set(dbObj.adminUsers.map((a) => a.email.toLowerCase()));
  for (const dept of dbObj.departments) {
    const defaultDeptPw = DEFAULT_PASSWORDS[dept.id] || DEFAULT_SUPER_ADMIN_PASSWORD;
    if (!dept.passwordHash || dept.passwordHash.startsWith('scrypt:')) {
      dept.passwordHash = hashPasswordLocal(defaultDeptPw);
      dirty = true;
    }

    const mappedUser = dbObj.adminUsers.find(
      (a) =>
        a.role === 'DEPARTMENT_ADMIN' &&
        (a.primaryDepartmentId === dept.id || a.assignedDepartmentIds.includes(dept.id))
    );

    if (!mappedUser) {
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
        passwordHash: dept.passwordHash,
        assignedDepartmentIds: [dept.id],
        primaryDepartmentId: dept.id,
        permissions: { ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS },
        isActive: true,
        createdAt: new Date().toISOString(),
        createdBy: 'system',
      });
      dirty = true;
    } else if (mappedUser.passwordHash.startsWith('scrypt:')) {
      mappedUser.passwordHash = dept.passwordHash;
      dirty = true;
    }
  }

  // 3. Upgrade any legacy seeded Lab rooms whose capacity was < 50 seats
  // so multiple subjects with labs (45-55 students) distribute cleanly across labs
  const defaultLabCapMap = new Map(
    DEFAULT_ROOMS.filter((r) => r.type === 'Lab' || r.id.startsWith('rm-lab-')).map((r) => [
      r.id,
      r.capacity,
    ])
  );
  for (const room of dbObj.rooms) {
    const targetCap = defaultLabCapMap.get(room.id);
    if (targetCap && room.capacity < targetCap) {
      room.capacity = targetCap;
      dirty = true;
    }
  }

  // 4. Migrate / Hydrate ERP collections (Dynamic ShiftConfig, Students, Admissions, Exams, FeedbackWindow, Attendance, Notices)
  if (!dbObj.settings.shiftConfig) {
    dbObj.settings.shiftConfig = normalizeShiftConfig().shiftConfig;
    dirty = true;
  }

  if (!Array.isArray(dbObj.studentSessions)) {
    dbObj.studentSessions = [];
    dirty = true;
  }

  if (!dbObj.settings.isWorkspaceEmptyCleared && (!Array.isArray(dbObj.students) || dbObj.students.length === 0)) {
    const erpSeed = buildErpSeedData({
      departments: dbObj.departments,
      classes: dbObj.classes,
      sections: dbObj.sections,
      subjects: dbObj.subjects,
      teachers: dbObj.teachers,
    });
    const defaultStudentHash = hashPasswordLocal(DEFAULT_STUDENT_PASSWORD_HINT);
    dbObj.students = erpSeed.students.map((stu) => ({
      ...stu,
      passwordHash: defaultStudentHash,
    }));
    if (!Array.isArray(dbObj.admissions) || dbObj.admissions.length === 0) {
      dbObj.admissions = erpSeed.admissions;
    }
    if (!Array.isArray(dbObj.examNotifications) || dbObj.examNotifications.length === 0) {
      dbObj.examNotifications = erpSeed.examNotifications;
    }
    if (!dbObj.feedbackWindow) {
      dbObj.feedbackWindow = erpSeed.feedbackWindow;
    }
    if (!Array.isArray(dbObj.attendanceRecords) || dbObj.attendanceRecords.length === 0) {
      dbObj.attendanceRecords = erpSeed.attendanceRecords;
    }
    if (!Array.isArray(dbObj.notices) || dbObj.notices.length === 0) {
      dbObj.notices = erpSeed.notices;
    }
    dirty = true;
  } else {
    if (!Array.isArray(dbObj.students)) {
      dbObj.students = [];
      dirty = true;
    }
    const defaultStudentHash = hashPasswordLocal(DEFAULT_STUDENT_PASSWORD_HINT);
    for (const stu of dbObj.students) {
      if (!stu.passwordHash || stu.passwordHash.startsWith('scrypt:')) {
        stu.passwordHash = defaultStudentHash;
        dirty = true;
      }
    }
    if (!Array.isArray(dbObj.admissions)) {
      dbObj.admissions = [];
      dirty = true;
    }
    if (!Array.isArray(dbObj.examNotifications)) {
      dbObj.examNotifications = [];
      dirty = true;
    }
    if (!dbObj.feedbackWindow) {
      const erpSeed = buildErpSeedData({
        departments: dbObj.departments,
        classes: dbObj.classes,
        sections: dbObj.sections,
        subjects: dbObj.subjects,
        teachers: dbObj.teachers,
      });
      dbObj.feedbackWindow = erpSeed.feedbackWindow;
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
  if (!Array.isArray(dbObj.timetableMedia)) {
    dbObj.timetableMedia = [];
    dirty = true;
  }
  if (!Array.isArray(dbObj.examMedia)) {
    dbObj.examMedia = [];
    dirty = true;
  }

  // One-time non-destructive injection of BSIT-5E real class timetable, rooms/CLab-04,
  // 7 instructors, 21 real students (17 Paid, 4 Unpaid), 200 teachers, 2+ sections/class,
  // and 40+ demo students in other sections alongside existing university demo data.
  if (!dbObj.settings.isWorkspaceEmptyCleared && !dbObj.settings.bsit5eSeeded) {
    const sc = dbObj.settings.shiftConfig;
    if (sc && sc.morningStart === '08:30' && sc.morningEnd === '12:00') {
      sc.morningEnd = '13:30';
      if (sc.eveningStart === '13:00') sc.eveningStart = '13:30';
      if (sc.eveningEnd === '16:30') sc.eveningEnd = '17:40';
    }
    const defaultStudentHash = hashPasswordLocal(DEFAULT_STUDENT_PASSWORD_HINT);
    dbObj.students = Array.isArray(dbObj.students) ? dbObj.students : [];
    const bsitResult = injectBsit5eIntoDatabase({
      departments: dbObj.departments,
      classes: dbObj.classes,
      sections: dbObj.sections,
      teachers: dbObj.teachers,
      rooms: dbObj.rooms,
      subjects: dbObj.subjects,
      timetable: dbObj.timetable,
      students: dbObj.students,
      defaultStudentPasswordHash: defaultStudentHash,
    });
    dbObj.settings.bsit5eSeeded = true;
    if (bsitResult.changed) {
      dirty = true;
    } else {
      dirty = true;
    }
  }

  return dirty;
}

function buildSeedDatabase(): CampusGridDatabase {
  const now = new Date().toISOString();
  const cachedState = loadCachedState();
  const richSeed = getRichUniversitySeed();

  const hasRichCachedData = Boolean(
    cachedState &&
      Array.isArray(cachedState.teachers) &&
      cachedState.teachers.length > 0 &&
      Array.isArray(cachedState.subjects) &&
      cachedState.subjects.length > 0
  );

  const seedDepartments =
    hasRichCachedData && cachedState?.departments && cachedState.departments.length > 0
      ? cachedState.departments
      : richSeed.departments;

  const seedRooms =
    hasRichCachedData && cachedState?.rooms && cachedState.rooms.length > 0
      ? cachedState.rooms
      : richSeed.rooms;

  const depts: StoredDepartmentRecord[] = seedDepartments.map((d) => ({
    ...d,
    passwordHash: hashPasswordLocal(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
    createdAt: now,
  }));

  const seedTeachers =
    hasRichCachedData && cachedState?.teachers ? cachedState.teachers : richSeed.teachers;
  const seedClasses =
    hasRichCachedData && Array.isArray(cachedState?.classes)
      ? cachedState.classes
      : richSeed.classes;
  const seedSections =
    hasRichCachedData && Array.isArray(cachedState?.sections)
      ? cachedState.sections
      : richSeed.sections;
  const seedSubjects =
    hasRichCachedData && cachedState?.subjects ? cachedState.subjects : richSeed.subjects;
  const seedTimetable =
    hasRichCachedData && cachedState?.timetable && cachedState.timetable.length > 0
      ? cachedState.timetable
      : richSeed.timetable;

  const dbObj: CampusGridDatabase = {
    settings: {
      universityName: cachedState?.universityName || 'CampusGrid University',
      universityShortName: cachedState?.universityShortName || 'CG',
      universityTagline: cachedState?.universityTagline || 'University Academic Scheduling ERP',
      logoDataUrl: cachedState?.logoDataUrl || '',
      brandPrimaryColor: cachedState?.brandPrimaryColor || '#0F294A',
      brandAccentColor: cachedState?.brandAccentColor || '#D97706',
      academicTerm: cachedState?.academicTerm || 'Fall 2026',
      semestersCount: cachedState?.semestersCount || SEMESTERS_COUNT,
      shiftConfig: cachedState?.shiftConfig || richSeed.erp.shiftConfig,
      stateVersion: 5,
      updatedAt: now,
    },
    departments: depts,
    classes: seedClasses,
    sections: seedSections,
    teachers: seedTeachers,
    rooms: seedRooms.map((r) => ({ ...r })),
    subjects: seedSubjects,
    timetable: seedTimetable,
    absentRecords: Array.isArray(cachedState?.absentRecords) ? cachedState.absentRecords : [],
    adminUsers: [],
    adminSessions: [],
    auditLogs: [],
    notificationLogs: [],
    teacherFeedback: [],
    students: [],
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

function getLocalDb(): CampusGridDatabase {
  if (typeof localStorage === 'undefined') {
    if (!memoryFallbackDb) {
      memoryFallbackDb = buildSeedDatabase();
    }
    return memoryFallbackDb;
  }

  try {
    const raw = localStorage.getItem(LOCAL_DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CampusGridDatabase>;
      if (parsed && parsed.settings && Array.isArray(parsed.departments)) {
        const dbObj: CampusGridDatabase = {
          settings: parsed.settings,
          departments: parsed.departments as StoredDepartmentRecord[],
          classes: Array.isArray(parsed.classes) ? parsed.classes : [],
          sections: Array.isArray(parsed.sections) ? parsed.sections : [],
          teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
          rooms: Array.isArray(parsed.rooms) ? parsed.rooms : DEFAULT_ROOMS.map((r) => ({ ...r })),
          subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
          timetable: Array.isArray(parsed.timetable) ? parsed.timetable : [],
          absentRecords: Array.isArray(parsed.absentRecords) ? parsed.absentRecords : [],
          adminUsers: Array.isArray(parsed.adminUsers) ? parsed.adminUsers : [],
          adminSessions: Array.isArray(parsed.adminSessions) ? parsed.adminSessions : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          notificationLogs: Array.isArray(parsed.notificationLogs) ? parsed.notificationLogs : [],
          teacherFeedback: Array.isArray(parsed.teacherFeedback) ? parsed.teacherFeedback : [],
          unscheduledSubjects: Array.isArray(parsed.unscheduledSubjects) ? parsed.unscheduledSubjects : [],
          students: Array.isArray(parsed.students) ? (parsed.students as StoredStudentRecord[]) : undefined,
          studentSessions: Array.isArray(parsed.studentSessions) ? parsed.studentSessions : [],
          admissions: Array.isArray(parsed.admissions) ? parsed.admissions : undefined,
          examNotifications: Array.isArray(parsed.examNotifications) ? parsed.examNotifications : undefined,
          feedbackWindow: parsed.feedbackWindow,
          attendanceRecords: Array.isArray(parsed.attendanceRecords) ? parsed.attendanceRecords : undefined,
          notices: Array.isArray(parsed.notices) ? parsed.notices : undefined,
          campuses: Array.isArray(parsed.campuses) ? parsed.campuses : undefined,
          courseRegistrations: Array.isArray(parsed.courseRegistrations) ? parsed.courseRegistrations : [],
          qrSessions: Array.isArray(parsed.qrSessions) ? parsed.qrSessions : [],
          examSeatingPlan: Array.isArray(parsed.examSeatingPlan) ? parsed.examSeatingPlan : [],
          mobileAlerts: Array.isArray(parsed.mobileAlerts) ? parsed.mobileAlerts : [],
          timetableMedia: Array.isArray(parsed.timetableMedia) ? parsed.timetableMedia : [],
          examMedia: Array.isArray(parsed.examMedia) ? parsed.examMedia : [],
        };
        const migrated = syncAdminAndCohortMigrations(dbObj);
        if (migrated) {
          saveLocalDb(dbObj, false, { skipCloudPush: true });
        }
        return dbObj;
      }
    }
  } catch {
    // Re-seed below if corrupted
  }

  const fresh = buildSeedDatabase();
  saveLocalDb(fresh, false, { skipCloudPush: true });
  return fresh;
}

function saveLocalDb(
  dbObj: CampusGridDatabase,
  emitKind: 'state' | 'notifications' | 'feedback' | false = 'state',
  options?: { skipCloudPush?: boolean; pushCloud?: boolean }
): void {
  memoryFallbackDb = dbObj;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(dbObj));
    } catch {
      // Trim logs & retry once if approaching the browser's 5 MB localStorage quota
      try {
        dbObj.auditLogs = dbObj.auditLogs.slice(0, 120);
        dbObj.notificationLogs = dbObj.notificationLogs.slice(0, 120);
        dbObj.mobileAlerts = (dbObj.mobileAlerts || []).slice(0, 60);
        dbObj.notices = (dbObj.notices || []).slice(0, 40);
        localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(dbObj));
      } catch {
        // Keep full state live in memoryFallbackDb without blocking UI actions
      }
    }
  }
  const publicSnapshot = buildPublicAppState(dbObj);
  saveCachedState(publicSnapshot.state);
  if (emitKind) {
    emitLocalDbUpdated(emitKind);
  }
  const shouldPushCloud =
    !options?.skipCloudPush && (Boolean(emitKind) || Boolean(options?.pushCloud));
  if (shouldPushCloud) {
    void pushLocalDbToCloud(dbObj);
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
      preferredSubjects: Array.isArray(t.preferredSubjects)
        ? Array.from(new Set(t.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
        : [],
      preferredSubjectChoices: Array.isArray(t.preferredSubjectChoices)
        ? Array.from(new Set(t.preferredSubjectChoices.map((s) => String(s).trim()).filter(Boolean)))
        : Array.isArray(t.preferredSubjects)
        ? Array.from(new Set(t.preferredSubjects.map((s) => String(s).trim()).filter(Boolean))).slice(0, 3)
        : [],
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
      parentDepartmentId: s.parentDepartmentId || s.departmentId,
      assignedDepartmentIds:
        Array.isArray(s.assignedDepartmentIds) && s.assignedDepartmentIds.length > 0
          ? Array.from(new Set([s.departmentId, ...s.assignedDepartmentIds]))
          : [s.departmentId],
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
          : s.preferredLabType === 'Lab'
          ? ('Lab' as const)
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
    parentDepartmentId: e.parentDepartmentId || undefined,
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

  const storedUnscheduled = Array.isArray(dbObj.unscheduledSubjects)
    ? dbObj.unscheduledSubjects
    : [];
  const storedUnscheduledSessions = storedUnscheduled.reduce(
    (sum, item) => sum + Math.max(0, (item.expectedSessions || 0) - (item.scheduledSessions || 0)),
    0
  );

  const { shiftConfig, dynamicTimeSlots } = normalizeShiftConfig(dbObj.settings.shiftConfig);

  const verification = verifyTimetable({
    timetable: mappedEntries,
    teachers: mappedTeachers,
    rooms: mappedRooms,
    subjects: mappedSubjects,
    timeSlots: dynamicTimeSlots,
    unscheduledSessions: storedUnscheduledSessions,
    unscheduledSubjects: storedUnscheduled,
  });

  // Never expose password hashes or raw examNotifications in public state
  const publicStudents: StudentAccount[] = (dbObj.students || []).map(
    ({ passwordHash: _ignored, generatedPassword: _ignoredGenPw, ...rest }) => rest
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
      semestersCount: dbObj.settings.semestersCount || 8,
      shiftConfig,
      dynamicTimeSlots,
      maxSectionCapacity: dbObj.settings.maxSectionCapacity ?? shiftConfig.maxSectionCapacity ?? 40,
      admissionsOpen: dbObj.settings.admissionsOpen !== false,
      admissionPortalUrl: dbObj.settings.admissionPortalUrl || '',
      meritListUrl: dbObj.settings.meritListUrl || '',
      semesterStartDate: dbObj.settings.semesterStartDate || '2026-09-07',
      semesterEndDate: dbObj.settings.semesterEndDate || '2027-01-15',
      campuses: Array.isArray(dbObj.campuses) ? [...dbObj.campuses] : [],
      saasPlan: dbObj.settings.saasPlan,
      feedbackWindow: dbObj.feedbackWindow,
      notices: Array.isArray(dbObj.notices) ? [...dbObj.notices] : [],
      students: publicStudents,
      admissions: Array.isArray(dbObj.admissions) ? [...dbObj.admissions] : [],
      attendanceRecords: Array.isArray(dbObj.attendanceRecords) ? [...dbObj.attendanceRecords] : [],
      courseRegistrations: Array.isArray(dbObj.courseRegistrations) ? [...dbObj.courseRegistrations] : [],
      qrSessions: mergeActiveQrSessions(
        Array.isArray(dbObj.qrSessions) ? dbObj.qrSessions : [],
        loadActiveQrSessionsFromStorage()
      ),
      examSeatingPlan: Array.isArray(dbObj.examSeatingPlan) ? [...dbObj.examSeatingPlan] : [],
      mobileAlerts: Array.isArray(dbObj.mobileAlerts) ? [...dbObj.mobileAlerts] : [],
      timetableMedia: Array.isArray(dbObj.timetableMedia) ? [...dbObj.timetableMedia] : [],
      examMedia: Array.isArray(dbObj.examMedia) ? [...dbObj.examMedia] : [],
      departments: mappedDepts,
      classes: mappedClasses,
      sections: mappedSections,
      teachers: mappedTeachers,
      rooms: mappedRooms,
      subjects: mappedSubjects,
      timetable: mappedEntries,
      verification,
      absentRecords: [...dbObj.absentRecords],
    },
  };
}

function bumpVersion(dbObj: CampusGridDatabase): void {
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

function resolveSessionContext(dbObj: CampusGridDatabase, token: string): AdminContext | null {
  if (!token) return null;
  const sessionRow = dbObj.adminSessions.find((s) => s.token === token);
  if (!sessionRow) return null;

  if (sessionRow.adminUserId) {
    const adminRow = dbObj.adminUsers.find((a) => a.id === sessionRow.adminUserId);
    if (!adminRow || !adminRow.isActive) {
      dbObj.adminSessions = dbObj.adminSessions.filter((s) => s.token !== token);
      saveLocalDb(dbObj, false, { skipCloudPush: true });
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
      rbacRole: isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN',
      fullName: adminRow.fullName,
      departmentId: primaryDept,
      departmentName: sessionRow.departmentName,
      allowedDepartmentIds: allowed,
      permissions: isSuper
        ? { ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS }
        : normalizePermissions(adminRow.permissions),
      isRegistrar: isSuper,
      email: adminRow.email,
    };
  }

  const isSuper = sessionRow.isRegistrar || sessionRow.role === 'SUPER_ADMIN';
  return {
    token: sessionRow.token,
    adminUserId: isSuper ? 'adm-super-chancellor' : `adm-${sessionRow.departmentId}`,
    rbacRole: isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN',
    fullName: sessionRow.fullName || sessionRow.departmentName,
    departmentId: sessionRow.departmentId,
    departmentName: sessionRow.departmentName,
    allowedDepartmentIds: isSuper
      ? ['*']
      : Array.isArray(sessionRow.allowedDepartmentIds) &&
        sessionRow.allowedDepartmentIds.length > 0
      ? sessionRow.allowedDepartmentIds
      : [sessionRow.departmentId],
    permissions: { ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS },
    isRegistrar: isSuper,
    email: sessionRow.email || undefined,
  };
}

function assertDesktopAdmin(): void {
  if (isMobileInterface()) {
    throw new Error(MOBILE_ADMIN_RESTRICTION_MESSAGE);
  }
}

function requireAdminCtx(dbObj: CampusGridDatabase, token: string): AdminContext {
  assertDesktopAdmin();
  const ctx = resolveSessionContext(dbObj, token);
  if (!ctx) {
    throw new Error('Unauthorized. Please sign in as an administrator.');
  }
  return ctx;
}

function requireAdminOrMobileEmergencyCtx(dbObj: CampusGridDatabase, token: string): AdminContext {
  const ctx = resolveSessionContext(dbObj, token);
  if (!ctx) {
    throw new Error('Unauthorized. Please sign in as an administrator.');
  }
  return ctx;
}

function requireSuperAdminCtx(dbObj: CampusGridDatabase, token: string): AdminContext {
  const ctx = requireAdminCtx(dbObj, token);
  if (ctx.rbacRole !== 'SUPER_ADMIN' && !ctx.isRegistrar) {
    throw new Error('Forbidden: Super Admin access is required.');
  }
  return ctx;
}

function requirePermissionCtx(
  dbObj: CampusGridDatabase,
  token: string,
  perm: keyof DepartmentAdminPermissions
): AdminContext {
  const ctx = requireAdminCtx(dbObj, token);
  if (ctx.rbacRole === 'SUPER_ADMIN' || ctx.isRegistrar) return ctx;
  if (!ctx.permissions[perm]) {
    throw new Error(`Your administrator role does not have permission: ${perm}.`);
  }
  return ctx;
}

function canAccessDepartment(ctx: AdminContext, departmentId: string): boolean {
  if (ctx.rbacRole === 'SUPER_ADMIN' || ctx.isRegistrar) return true;
  if (!departmentId || departmentId === 'all') return false;
  return ctx.allowedDepartmentIds.includes('*') || ctx.allowedDepartmentIds.includes(departmentId);
}

function getAuthorizedDepartmentIds(ctx: AdminContext): string[] | null {
  if (ctx.rbacRole === 'SUPER_ADMIN' || ctx.isRegistrar) return null;
  return ctx.allowedDepartmentIds;
}

function appendAuditLog(
  dbObj: CampusGridDatabase,
  admin: AdminContext,
  action: string,
  targetType: string,
  details: string,
  targetId?: string | null,
  departmentId?: string | null
): void {
  dbObj.auditLogs.unshift({
    id: `log-${Date.now()}-${randomHex(4)}`,
    actorId: admin.adminUserId,
    actorName: admin.fullName,
    actorEmail: admin.email || null,
    actorRole: admin.rbacRole,
    action,
    targetType,
    targetId: targetId || null,
    departmentId: departmentId || null,
    details,
    createdAt: new Date().toISOString(),
  });
  if (dbObj.auditLogs.length > 1000) {
    dbObj.auditLogs = dbObj.auditLogs.slice(0, 1000);
  }
}

function buildNotificationDirectory(
  dbObj: CampusGridDatabase,
  allowedDeptIds: string[] | null
): NotificationDirectoryRecipient[] {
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

function recordOutboxAlerts(
  dbObj: CampusGridDatabase,
  params: {
    roles: NotificationRecipientRole[];
    departmentId?: string | null;
    teacherId?: string | null;
    extraTeacherIds?: string[];
    eventType: string;
    subject: string;
    message: string;
    actorName?: string;
    explicitRecipients?: NotificationDirectoryRecipient[];
  }
): NotificationLogEntry[] {
  const recipients =
    params.explicitRecipients ??
    buildNotificationDirectory(dbObj, null).filter((r) => {
      if (!params.roles.includes(r.role)) return false;
      if (r.role === 'SUPER_ADMIN') return true;
      if (r.role === 'DEPARTMENT_ADMIN') {
        if (!params.departmentId || params.departmentId === 'all') return true;
        return r.departmentId === params.departmentId;
      }
      if (r.role === 'TEACHER') {
        if (params.teacherId || (params.extraTeacherIds && params.extraTeacherIds.length > 0)) {
          return (
            r.id === params.teacherId || Boolean(params.extraTeacherIds?.includes(r.id))
          );
        }
        if (!params.departmentId || params.departmentId === 'all') return true;
        return r.departmentId === params.departmentId;
      }
      return false;
    });

  if (recipients.length === 0) return [];
  const now = new Date().toISOString();
  const created: NotificationLogEntry[] = recipients.map((recipient) => ({
    id: `ntf-${Date.now()}-${randomHex(3)}`,
    recipientRole: recipient.role,
    recipientId: recipient.id,
    recipientName: recipient.name,
    recipientEmail: recipient.email || null,
    departmentId:
      recipient.departmentId && recipient.departmentId !== 'all'
        ? recipient.departmentId
        : null,
    eventType: params.eventType,
    subject: params.subject,
    message: params.message,
    deliveryStatus: 'queued_no_smtp',
    deliveryMode: 'outbox',
    errorMessage: null,
    actorName: params.actorName || null,
    createdAt: now,
  }));

  dbObj.notificationLogs = [...created, ...dbObj.notificationLogs].slice(0, 600);
  return created;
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
      id: `cls-${input.departmentId}-sem${input.semester}-${input.shift === 'Evening' ? 'e' : 'm'}-${randomHex(2)}`,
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
      id: `sec-${clsRow.id}-${Date.now()}-${randomHex(2)}`,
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

// =========================================================================
// Backup Storage Helpers (100% LocalStorage)
// =========================================================================

function readBackupsFromStorage(): BackupSnapshotFile[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_BACKUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BackupSnapshotFile[]) : [];
  } catch {
    return [];
  }
}

function writeBackupsToStorage(list: BackupSnapshotFile[]): void {
  if (typeof localStorage === 'undefined') return;
  const capped = list.slice(0, 15);
  try {
    localStorage.setItem(LOCAL_BACKUPS_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    // Retry with fewer snapshots if quota is tight
    for (let limit = Math.min(8, capped.length); limit >= 1; limit--) {
      try {
        localStorage.setItem(LOCAL_BACKUPS_STORAGE_KEY, JSON.stringify(capped.slice(0, limit)));
        return;
      } catch {
        // Continue reducing
      }
    }
  }
}

function createLocalBackupSnapshot(
  dbObj: CampusGridDatabase,
  params: { label?: string; reason?: 'manual' | 'pre_restore'; createdBy: string }
): BackupSnapshotMeta {
  const id = `bkp-${Date.now()}-${randomHex(3)}`;
  const cleanLabel =
    (params.label || '').trim().slice(0, 80) ||
    (params.reason === 'pre_restore'
      ? 'Auto Pre-Restore Safety Snapshot'
      : `Manual Snapshot (${new Date().toLocaleDateString()})`);
  const reason = params.reason === 'pre_restore' ? 'pre_restore' : 'manual';

  // Avoid freezing the browser or blowing localStorage quota on 5 MB+ datasets (7,000+ students)
  const studentCount = Array.isArray(dbObj.students) ? dbObj.students.length : 0;
  if (studentCount > 1500) {
    throw new Error('Dataset exceeds browser localStorage backup limit (use JSON export for full backup).');
  }

  const portableData: CampusGridDatabase = JSON.parse(
    JSON.stringify({
      ...dbObj,
      adminSessions: [],
    })
  ) as CampusGridDatabase;

  const meta: BackupSnapshotMeta = {
    id,
    label: cleanLabel,
    reason,
    createdBy: params.createdBy,
    createdAt: new Date().toISOString(),
    sizeBytes: 0,
    counts: {
      departments: portableData.departments.length,
      classes: portableData.classes.length,
      sections: portableData.sections.length,
      teachers: portableData.teachers.length,
      rooms: portableData.rooms.length,
      subjects: portableData.subjects.length,
      timetable: portableData.timetable.length,
      absentRecords: portableData.absentRecords.length,
      adminUsers: portableData.adminUsers.length,
      auditLogs: portableData.auditLogs.length,
      notificationLogs: portableData.notificationLogs.length,
      teacherFeedback: portableData.teacherFeedback.length,
    },
  };

  const fileObj: BackupSnapshotFile = {
    format: 'campusgrid-backup-v1',
    meta,
    data: portableData,
  };
  fileObj.meta.sizeBytes = JSON.stringify(fileObj).length;

  const existing = readBackupsFromStorage();
  writeBackupsToStorage([fileObj, ...existing]);
  return fileObj.meta;
}

function validateAndNormalizeBackupPayload(rawPayload: unknown): CampusGridDatabase | null {
  if (!rawPayload || typeof rawPayload !== 'object') return null;
  const candidate = rawPayload as Partial<BackupSnapshotFile> &
    Partial<CampusGridDatabase> & { state?: Partial<AppState> };

  // Support backup-v1, raw CampusGridDatabase, or exported AppState
  let data: Partial<CampusGridDatabase>;
  if (candidate.format === 'campusgrid-backup-v1' && candidate.data) {
    data = candidate.data;
  } else if (candidate.state && typeof candidate.state === 'object') {
    data = {
      settings: {
        universityName: candidate.state.universityName || 'CampusGrid University',
        universityShortName: candidate.state.universityShortName || 'CG',
        universityTagline:
          candidate.state.universityTagline || 'University Academic Scheduling ERP',
        logoDataUrl: candidate.state.logoDataUrl || '',
        brandPrimaryColor: candidate.state.brandPrimaryColor || '#0F294A',
        brandAccentColor: candidate.state.brandAccentColor || '#D97706',
        academicTerm: candidate.state.academicTerm || 'Fall 2026',
        semestersCount: candidate.state.semestersCount || 8,
        stateVersion: 5,
        updatedAt: new Date().toISOString(),
      },
      departments: (candidate.state.departments || []) as StoredDepartmentRecord[],
      classes: candidate.state.classes || [],
      sections: candidate.state.sections || [],
      teachers: candidate.state.teachers || [],
      rooms: candidate.state.rooms || [],
      subjects: candidate.state.subjects || [],
      timetable: candidate.state.timetable || [],
      absentRecords: candidate.state.absentRecords || [],
    };
  } else {
    data = candidate;
  }

  if (
    !data ||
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
      universityName: String(data.settings?.universityName || 'CampusGrid University'),
      universityShortName: String(data.settings?.universityShortName || 'CG'),
      universityTagline: String(
        data.settings?.universityTagline || 'University Academic Scheduling ERP'
      ),
      logoDataUrl: String(data.settings?.logoDataUrl || ''),
      brandPrimaryColor: String(data.settings?.brandPrimaryColor || '#0F294A'),
      brandAccentColor: String(data.settings?.brandAccentColor || '#D97706'),
      academicTerm: String(data.settings?.academicTerm || 'Fall 2026'),
      semestersCount: Math.max(1, Math.min(12, Number(data.settings?.semestersCount) || 8)),
      shiftConfig: data.settings?.shiftConfig,
      stateVersion: Number(data.settings?.stateVersion) || 5,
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
    students: Array.isArray(data.students) ? (data.students as StoredStudentRecord[]) : undefined,
    studentSessions: [],
    admissions: Array.isArray(data.admissions) ? data.admissions : undefined,
    examNotifications: Array.isArray(data.examNotifications) ? data.examNotifications : undefined,
    feedbackWindow: data.feedbackWindow,
    attendanceRecords: Array.isArray(data.attendanceRecords) ? data.attendanceRecords : undefined,
    notices: Array.isArray(data.notices) ? data.notices : undefined,
  };

  syncAdminAndCohortMigrations(normalized);
  return normalized;
}

// =========================================================================
// Cross-Device Cloud Sync (GitHub Contents API -> live-db.json, User Token)
// =========================================================================

let resolvedGithubToken: string | null = null;
let pendingForceCloudAdopt = false;
let lastGithubSyncError: string | null = null;
let latestGithubFileSha: string | null = null;
let initializeGithubFilePromise: Promise<{ ok: boolean; error?: string }> | null = null;
let pendingCloudSnapshot: CampusGridDatabase | null = null;
let activeCloudPushPromise: Promise<void> | null = null;
let lastLocalMutationAt = 0;

function notifyCloudSyncUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(CLOUD_SYNC_UPDATED_EVENT));
  } catch {
    // Ignore custom event dispatch errors
  }
}

function readTokenFromUrl(): string | null {
  if (typeof window === 'undefined' || !window.location) return null;
  try {
    const searchParams = new URLSearchParams(window.location.search || '');
    const fromSearch = searchParams.get('token')?.trim();
    if (fromSearch) return fromSearch;

    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
      const fromHash = hashParams.get('token')?.trim();
      if (fromHash) return fromHash;
    }
  } catch {
    // Ignore malformed URLs
  }
  return null;
}

function getStoredGithubToken(): string | null {
  let storedInLocal: string | null = null;
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(GITHUB_TOKEN_STORAGE_KEY)?.trim();
      if (raw) storedInLocal = raw;
    } catch {
      // Ignore storage read errors
    }
  }

  const urlToken = readTokenFromUrl();
  if (urlToken) {
    const prevKnown = resolvedGithubToken || storedInLocal;
    if (prevKnown !== urlToken) {
      pendingForceCloudAdopt = true;
      latestGithubFileSha = null;
      lastGithubSyncError = null;
    }
    resolvedGithubToken = urlToken;
    if (typeof localStorage !== 'undefined') {
      try {
        if (storedInLocal !== urlToken) {
          localStorage.setItem(GITHUB_TOKEN_STORAGE_KEY, urlToken);
          notifyCloudSyncUpdated();
        }
      } catch {
        // Ignore storage quota errors
      }
    }
    return urlToken;
  }

  if (storedInLocal) {
    resolvedGithubToken = storedInLocal;
    return storedInLocal;
  }
  return resolvedGithubToken;
}

export function setGithubSyncToken(token: string): string {
  const clean = token.trim();
  resolvedGithubToken = clean || null;
  latestGithubFileSha = null;
  lastGithubSyncError = null;
  if (typeof localStorage !== 'undefined') {
    try {
      if (clean) {
        localStorage.setItem(GITHUB_TOKEN_STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(GITHUB_TOKEN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }
  notifyCloudSyncUpdated();
  return clean;
}

export function clearGithubSyncToken(): void {
  resolvedGithubToken = null;
  pendingForceCloudAdopt = false;
  latestGithubFileSha = null;
  lastGithubSyncError = null;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(GITHUB_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  notifyCloudSyncUpdated();
}

export interface GithubSyncStatus {
  connected: boolean;
  token: string | null;
  shareUrl: string | null;
  lastError: string | null;
}

export function getGithubSyncStatus(): GithubSyncStatus {
  const token = getStoredGithubToken();
  const shareUrl =
    token && typeof window !== 'undefined' && window.location
      ? `${window.location.origin}${window.location.pathname}?token=${encodeURIComponent(token)}`
      : null;
  return {
    connected: Boolean(token),
    token,
    shareUrl,
    lastError: lastGithubSyncError,
  };
}

function getGithubHeaders(token: string, withJsonBody = false): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
  };
  if (withJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function encodeUtf8ToBase64(text: string): string {
  if (typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }
  return btoa(unescape(encodeURIComponent(text)));
}

function decodeBase64ToUtf8(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  if (typeof TextDecoder !== 'undefined') {
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  }
  return decodeURIComponent(escape(binary));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  if (typeof fetch !== 'function') {
    throw new Error('fetch is unavailable');
  }
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeDbForCloud(dbObj: CampusGridDatabase): CampusGridDatabase {
  const clone = JSON.parse(JSON.stringify(dbObj)) as CampusGridDatabase;
  // Never sync active login session tokens across devices
  clone.adminSessions = [];
  clone.studentSessions = [];
  if (Array.isArray(clone.auditLogs) && clone.auditLogs.length > 300) {
    clone.auditLogs = clone.auditLogs.slice(0, 300);
  }
  if (Array.isArray(clone.notificationLogs) && clone.notificationLogs.length > 200) {
    clone.notificationLogs = clone.notificationLogs.slice(0, 200);
  }
  if (Array.isArray(clone.teacherFeedback) && clone.teacherFeedback.length > 500) {
    clone.teacherFeedback = clone.teacherFeedback.slice(0, 500);
  }
  return clone;
}

function isValidCloudDbPayload(raw: unknown): raw is Partial<CampusGridDatabase> & Partial<AppState> {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<CampusGridDatabase> & Partial<AppState>;
  const hasSettingsOrIdentity = Boolean(
    (candidate.settings && typeof candidate.settings === 'object') ||
      typeof candidate.universityName === 'string'
  );
  return Boolean(
    hasSettingsOrIdentity &&
      Array.isArray(candidate.departments) &&
      candidate.departments.length > 0 &&
      Array.isArray(candidate.teachers) &&
      Array.isArray(candidate.rooms) &&
      Array.isArray(candidate.subjects) &&
      Array.isArray(candidate.timetable)
  );
}

function normalizeCloudDbRecord(
  raw: Partial<CampusGridDatabase> & Partial<AppState>
): CampusGridDatabase {
  const now = new Date().toISOString();
  const rawSettings = raw.settings;
  const normalizedSettings: StoredUniversitySettings =
    rawSettings && typeof rawSettings === 'object'
      ? {
          universityName: rawSettings.universityName || 'CampusGrid University',
          universityShortName: rawSettings.universityShortName || 'CG',
          universityTagline: rawSettings.universityTagline || 'University Academic Scheduling ERP',
          logoDataUrl: rawSettings.logoDataUrl || '',
          brandPrimaryColor: rawSettings.brandPrimaryColor || '#0F294A',
          brandAccentColor: rawSettings.brandAccentColor || '#D97706',
          academicTerm: rawSettings.academicTerm || 'Fall 2026',
          semestersCount: Number(rawSettings.semestersCount) || SEMESTERS_COUNT,
          stateVersion: Number(rawSettings.stateVersion) || 1,
          updatedAt: rawSettings.updatedAt || now,
        }
      : {
          universityName: raw.universityName || 'CampusGrid University',
          universityShortName: raw.universityShortName || 'CG',
          universityTagline: raw.universityTagline || 'University Academic Scheduling ERP',
          logoDataUrl: raw.logoDataUrl || '',
          brandPrimaryColor: raw.brandPrimaryColor || '#0F294A',
          brandAccentColor: raw.brandAccentColor || '#D97706',
          academicTerm: raw.academicTerm || 'Fall 2026',
          semestersCount: Number(raw.semestersCount) || SEMESTERS_COUNT,
          stateVersion: 5,
          updatedAt: now,
        };

  const normalizedDepts: StoredDepartmentRecord[] = (raw.departments || []).map((d) => {
    const rec = d as Partial<StoredDepartmentRecord>;
    return {
      ...d,
      passwordHash:
        rec.passwordHash ||
        hashPasswordLocal(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
      createdAt: rec.createdAt || now,
    };
  });

  const normalized: CampusGridDatabase = {
    settings: {
      ...normalizedSettings,
      shiftConfig: rawSettings?.shiftConfig || raw.shiftConfig,
    },
    departments: normalizedDepts,
    classes: Array.isArray(raw.classes) ? raw.classes : [],
    sections: Array.isArray(raw.sections) ? raw.sections : [],
    teachers: Array.isArray(raw.teachers) ? raw.teachers : [],
    rooms: Array.isArray(raw.rooms) ? raw.rooms : DEFAULT_ROOMS.map((r) => ({ ...r })),
    subjects: Array.isArray(raw.subjects) ? raw.subjects : [],
    timetable: Array.isArray(raw.timetable) ? raw.timetable : [],
    absentRecords: Array.isArray(raw.absentRecords) ? raw.absentRecords : [],
    adminUsers: Array.isArray(raw.adminUsers) ? raw.adminUsers : [],
    adminSessions: [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    notificationLogs: Array.isArray(raw.notificationLogs) ? raw.notificationLogs : [],
    teacherFeedback: Array.isArray(raw.teacherFeedback) ? raw.teacherFeedback : [],
    unscheduledSubjects: Array.isArray(raw.unscheduledSubjects) ? raw.unscheduledSubjects : [],
    students: Array.isArray(raw.students) ? (raw.students as StoredStudentRecord[]) : undefined,
    studentSessions: [],
    admissions: Array.isArray(raw.admissions) ? raw.admissions : undefined,
    examNotifications: Array.isArray(raw.examNotifications) ? raw.examNotifications : undefined,
    feedbackWindow: raw.feedbackWindow,
    attendanceRecords: Array.isArray(raw.attendanceRecords) ? raw.attendanceRecords : undefined,
    notices: Array.isArray(raw.notices) ? raw.notices : undefined,
  };
  syncAdminAndCohortMigrations(normalized);
  return normalized;
}

type GithubLiveDbReadResult =
  | { status: 'ok'; sha: string; payload: unknown }
  | { status: 'missing' }
  | { status: 'no_token' }
  | { status: 'unauthorized'; httpStatus: number }
  | { status: 'error' };

async function fetchGithubLiveDbFile(
  timeoutMs = 5000,
  explicitToken?: string
): Promise<GithubLiveDbReadResult> {
  const token = (explicitToken ?? getStoredGithubToken())?.trim();
  if (!token) {
    return { status: 'no_token' };
  }

  try {
    const url = `${GITHUB_CONTENTS_URL}?ref=${encodeURIComponent(GITHUB_BRANCH)}&_=${Date.now()}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        headers: getGithubHeaders(token, false),
      },
      timeoutMs
    );

    if (res.status === 401 || res.status === 403) {
      lastGithubSyncError = `GitHub rejected token (${res.status} Unauthorized).`;
      notifyCloudSyncUpdated();
      return { status: 'unauthorized', httpStatus: res.status };
    }

    if (res.status === 404) {
      latestGithubFileSha = null;
      lastGithubSyncError = null;
      return { status: 'missing' };
    }

    if (!res.ok) {
      return { status: 'error' };
    }

    const fileMeta = (await res.json()) as {
      sha?: string;
      content?: string;
      encoding?: string;
    };

    const sha = typeof fileMeta?.sha === 'string' ? fileMeta.sha : '';
    if (sha) {
      latestGithubFileSha = sha;
    }

    let base64Content = typeof fileMeta?.content === 'string' ? fileMeta.content : '';
    // Fallback for >1MB files where Contents API omits inline content
    if (!base64Content && sha) {
      const blobRes = await fetchWithTimeout(
        `${GITHUB_API_BASE}/git/blobs/${sha}?_=${Date.now()}`,
        {
          method: 'GET',
          mode: 'cors',
          cache: 'no-store',
          headers: getGithubHeaders(token, false),
        },
        timeoutMs
      );
      if (blobRes.ok) {
        const blobData = (await blobRes.json()) as { content?: string };
        base64Content = typeof blobData?.content === 'string' ? blobData.content : '';
      }
    }

    lastGithubSyncError = null;
    if (!base64Content) {
      return { status: 'ok', sha, payload: null };
    }

    const decodedJson = decodeBase64ToUtf8(base64Content);
    const parsed = JSON.parse(decodedJson) as unknown;
    return { status: 'ok', sha, payload: parsed };
  } catch {
    return { status: 'error' };
  }
}

async function putGithubLiveDbPayload(
  payloadObj: unknown,
  options?: {
    token?: string;
    sha?: string | null;
    commitMessage?: string;
    allowRetryOnConflict?: boolean;
  }
): Promise<{ ok: boolean; unauthorized?: boolean }> {
  const token = (options?.token ?? getStoredGithubToken())?.trim();
  if (!token) {
    return { ok: false };
  }

  const encodedContent = encodeUtf8ToBase64(JSON.stringify(payloadObj));

  const sendPut = async (shaToUse: string | null): Promise<Response> => {
    const body: Record<string, string> = {
      message: options?.commitMessage || 'Sync live-db.json from CampusGrid',
      branch: GITHUB_BRANCH,
      content: encodedContent,
    };
    if (shaToUse) {
      body.sha = shaToUse;
    }

    return fetchWithTimeout(
      GITHUB_CONTENTS_URL,
      {
        method: 'PUT',
        mode: 'cors',
        cache: 'no-store',
        headers: getGithubHeaders(token, true),
        body: JSON.stringify(body),
      },
      7500
    );
  };

  try {
    const res = await sendPut(options?.sha ?? null);
    if (res.status === 401 || res.status === 403) {
      lastGithubSyncError = `GitHub rejected token (${res.status}). Check repo Contents write permission.`;
      notifyCloudSyncUpdated();
      return { ok: false, unauthorized: true };
    }

    if (res.ok) {
      const putData = (await res.json()) as { content?: { sha?: string } };
      if (putData?.content?.sha) {
        latestGithubFileSha = putData.content.sha;
      }
      lastGithubSyncError = null;
      return { ok: true };
    }

    if ((res.status === 409 || res.status === 422) && options?.allowRetryOnConflict !== false) {
      const latest = await fetchGithubLiveDbFile(5000, token);
      if (latest.status === 'ok' && latest.sha) {
        const retryRes = await sendPut(latest.sha);
        if (retryRes.ok) {
          const retryData = (await retryRes.json()) as { content?: { sha?: string } };
          if (retryData?.content?.sha) {
            latestGithubFileSha = retryData.content.sha;
          }
          lastGithubSyncError = null;
          return { ok: true };
        }
      }
    }

    return { ok: false };
  } catch {
    return { ok: false };
  }
}

async function initializeGithubLiveDbFile(
  seedDb?: CampusGridDatabase,
  explicitToken?: string
): Promise<{ ok: boolean; error?: string }> {
  if (initializeGithubFilePromise) return initializeGithubFilePromise;

  initializeGithubFilePromise = (async () => {
    const token = (explicitToken ?? getStoredGithubToken())?.trim();
    if (!token) {
      return { ok: false, error: 'GitHub token is missing.' };
    }

    const hasLocalEdits = Boolean(
      seedDb &&
        ((Number(seedDb.settings?.stateVersion) || 5) > 5 ||
          seedDb.auditLogs.length > 0 ||
          seedDb.teacherFeedback.length > 0 ||
          seedDb.notificationLogs.length > 0)
    );
    const initialPayload =
      hasLocalEdits && seedDb ? sanitizeDbForCloud(seedDb) : createInitialDemoState();

    const created = await putGithubLiveDbPayload(initialPayload, {
      token,
      sha: null,
      commitMessage: 'Initialize live-db.json with CampusGrid university state',
      allowRetryOnConflict: false,
    });
    if (created.ok) return { ok: true };
    if (created.unauthorized) {
      return {
        ok: false,
        error: 'GitHub rejected this token (401/403). Ensure Contents Read & Write permission.',
      };
    }

    // If another client created live-db.json simultaneously (409/422), refresh sha
    const existing = await fetchGithubLiveDbFile(4500, token);
    if (existing.status === 'ok') return { ok: true };
    if (existing.status === 'unauthorized') {
      return {
        ok: false,
        error: 'GitHub rejected this token (401/403).',
      };
    }
    return { ok: false, error: 'Failed to create live-db.json in GitHub repository.' };
  })().finally(() => {
    initializeGithubFilePromise = null;
  });

  return initializeGithubFilePromise;
}

async function executeCloudPut(dbSnapshot: CampusGridDatabase): Promise<void> {
  const token = getStoredGithubToken();
  if (!token) return;

  const payload = sanitizeDbForCloud(dbSnapshot);

  // Always fetch latest file sha first so there are never 409 conflict errors
  const current = await fetchGithubLiveDbFile(5000, token);
  if (current.status === 'no_token' || current.status === 'unauthorized') {
    return;
  }
  if (current.status === 'error') {
    // Offline or network unreachable; fallback cleanly if we have cached sha
    if (latestGithubFileSha) {
      await putGithubLiveDbPayload(payload, {
        token,
        sha: latestGithubFileSha,
        commitMessage: `Update live-db.json (v${payload.settings.stateVersion})`,
        allowRetryOnConflict: true,
      });
    }
    return;
  }

  const sha = current.status === 'ok' ? current.sha : null;
  await putGithubLiveDbPayload(payload, {
    token,
    sha,
    commitMessage: `Update live-db.json (v${payload.settings.stateVersion})`,
    allowRetryOnConflict: true,
  });
}

async function pushLocalDbToCloud(dbObj: CampusGridDatabase): Promise<void> {
  if (!getStoredGithubToken()) return;
  lastLocalMutationAt = Date.now();
  pendingCloudSnapshot = sanitizeDbForCloud(dbObj);
  if (activeCloudPushPromise) return activeCloudPushPromise;

  activeCloudPushPromise = (async () => {
    while (pendingCloudSnapshot) {
      const next = pendingCloudSnapshot;
      pendingCloudSnapshot = null;
      await executeCloudPut(next);
    }
  })().finally(() => {
    activeCloudPushPromise = null;
  });

  return activeCloudPushPromise;
}

function shouldAdoptRemoteDb(
  localDb: CampusGridDatabase,
  remoteDb: CampusGridDatabase,
  hadExistingLocalStorage: boolean
): boolean {
  if (!hadExistingLocalStorage) return true;
  const localVer = Number(localDb.settings?.stateVersion) || 0;
  const remoteVer = Number(remoteDb.settings?.stateVersion) || 0;
  if (remoteVer > localVer) return true;
  if (remoteVer < localVer) return false;

  const localTs = Date.parse(localDb.settings?.updatedAt || '') || 0;
  const remoteTs = Date.parse(remoteDb.settings?.updatedAt || '') || 0;
  if (remoteTs > localTs + 1000) {
    const localDigest = `${localDb.subjects.length}:${localDb.timetable.length}:${localDb.teachers.length}:${localDb.rooms.length}:${localDb.classes.length}:${localDb.teacherFeedback.length}`;
    const remoteDigest = `${remoteDb.subjects.length}:${remoteDb.timetable.length}:${remoteDb.teachers.length}:${remoteDb.rooms.length}:${remoteDb.classes.length}:${remoteDb.teacherFeedback.length}`;
    if (localDigest !== remoteDigest) return true;
  }
  return false;
}

async function pullCloudDbSnapshot(options?: {
  timeoutMs?: number;
  allowInitializeIfMissing?: boolean;
  forceAdoptRemote?: boolean;
}): Promise<{ adopted: boolean; db: CampusGridDatabase; authError?: string }> {
  const hadExistingLocal =
    typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(LOCAL_DB_STORAGE_KEY));
  const localDb = getLocalDb();

  if (!getStoredGithubToken()) {
    return { adopted: false, db: localDb };
  }

  // Never let a background pull clobber an in-flight local mutation
  if (pendingCloudSnapshot || activeCloudPushPromise || Date.now() - lastLocalMutationAt < 1800) {
    return { adopted: false, db: localDb };
  }

  const timeoutMs = options?.timeoutMs ?? 5000;

  try {
    const fileRes = await fetchGithubLiveDbFile(timeoutMs);

    if (fileRes.status === 'no_token') {
      return { adopted: false, db: localDb };
    }

    if (fileRes.status === 'unauthorized') {
      return {
        adopted: false,
        db: localDb,
        authError: `GitHub returned ${fileRes.httpStatus} Unauthorized. Please check your token permissions.`,
      };
    }

    if (fileRes.status === 'missing') {
      if (options?.allowInitializeIfMissing !== false) {
        const initRes = await initializeGithubLiveDbFile(localDb);
        if (!initRes.ok) {
          return { adopted: false, db: localDb, authError: initRes.error };
        }
      }
      return { adopted: false, db: localDb };
    }

    if (fileRes.status === 'error') {
      return { adopted: false, db: localDb };
    }

    if (!isValidCloudDbPayload(fileRes.payload)) {
      if (options?.allowInitializeIfMissing !== false) {
        await pushLocalDbToCloud(localDb);
      }
      return { adopted: false, db: localDb };
    }

    const remoteDb = normalizeCloudDbRecord(fileRes.payload);

    // Re-check guard after network await
    if (pendingCloudSnapshot || activeCloudPushPromise || Date.now() - lastLocalMutationAt < 1800) {
      return { adopted: false, db: getLocalDb() };
    }

    const forceAdopt = Boolean(options?.forceAdoptRemote || pendingForceCloudAdopt);
    if (pendingForceCloudAdopt) {
      pendingForceCloudAdopt = false;
    }

    if (forceAdopt || shouldAdoptRemoteDb(localDb, remoteDb, hadExistingLocal)) {
      // Always preserve this device's active login sessions
      remoteDb.adminSessions = Array.isArray(localDb.adminSessions) ? localDb.adminSessions : [];
      saveLocalDb(remoteDb, false, { skipCloudPush: true });
      return { adopted: true, db: remoteDb };
    }

    // If local state is genuinely ahead of remote, push local up so other devices catch up
    const localVer = Number(localDb.settings?.stateVersion) || 0;
    const remoteVer = Number(remoteDb.settings?.stateVersion) || 0;
    if (localVer > remoteVer) {
      void pushLocalDbToCloud(localDb);
    }

    return { adopted: false, db: localDb };
  } catch {
    return { adopted: false, db: localDb };
  }
}

export async function connectAndSyncGithubToken(tokenInput: string): Promise<{
  ok: boolean;
  error?: string;
  updated: boolean;
  version: number;
  state: AppState;
}> {
  const clean = tokenInput.trim();
  if (!clean) {
    return {
      ok: false,
      error: 'Please paste a valid GitHub Personal Access Token.',
      updated: false,
      ...buildPublicAppState(getLocalDb()),
    };
  }

  const prevToken = getStoredGithubToken();
  setGithubSyncToken(clean);
  lastLocalMutationAt = 0;

  const fileRes = await fetchGithubLiveDbFile(6000, clean);
  if (fileRes.status === 'unauthorized') {
    if (prevToken) {
      setGithubSyncToken(prevToken);
    } else {
      clearGithubSyncToken();
    }
    return {
      ok: false,
      error: `GitHub rejected token (${fileRes.httpStatus}). Make sure it is active and has Contents/repo access.`,
      updated: false,
      ...buildPublicAppState(getLocalDb()),
    };
  }

  if (fileRes.status === 'error') {
    return {
      ok: false,
      error: 'Could not reach GitHub API. Check your internet connection and try again.',
      updated: false,
      ...buildPublicAppState(getLocalDb()),
    };
  }

  if (fileRes.status === 'missing') {
    const localDb = getLocalDb();
    const initRes = await initializeGithubLiveDbFile(localDb, clean);
    if (!initRes.ok) {
      return {
        ok: false,
        error: initRes.error || 'Could not create live-db.json in GitHub repository.',
        updated: false,
        ...buildPublicAppState(localDb),
      };
    }
    const pub = buildPublicAppState(localDb);
    saveCachedState(pub.state);
    notifyCloudSyncUpdated();
    return { ok: true, updated: false, ...pub };
  }

  const pulled = await pullCloudDbSnapshot({
    timeoutMs: 6000,
    allowInitializeIfMissing: true,
  });
  if (pulled.authError) {
    return {
      ok: false,
      error: pulled.authError,
      updated: false,
      ...buildPublicAppState(pulled.db),
    };
  }
  const pub = buildPublicAppState(pulled.db);
  if (pulled.adopted) {
    saveCachedState(pub.state);
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(
          new CustomEvent(LOCAL_DB_UPDATED_EVENT, { detail: { kind: 'state' } })
        );
      } catch {
        // Ignore custom event errors
      }
    }
  }
  notifyCloudSyncUpdated();
  return {
    ok: true,
    updated: pulled.adopted,
    ...pub,
  };
}

// =========================================================================
// Public Client API Functions (GitHub Cloud Sync + LocalStorage Fallback)
// =========================================================================

export async function fetchServerState(options?: {
  skipCloud?: boolean;
}): Promise<{ version: number; state: AppState }> {
  if (!options?.skipCloud) {
    const pulled = await pullCloudDbSnapshot({ timeoutMs: 5000, allowInitializeIfMissing: true });
    const result = buildPublicAppState(pulled.db);
    saveCachedState(result.state);
    return result;
  }

  const dbObj = getLocalDb();
  const result = buildPublicAppState(dbObj);
  saveCachedState(result.state);
  return result;
}

export async function syncCloudStateApi(): Promise<{
  updated: boolean;
  version: number;
  state: AppState;
}> {
  const pulled = await pullCloudDbSnapshot({
    timeoutMs: 4500,
    allowInitializeIfMissing: true,
  });
  const result = buildPublicAppState(pulled.db);
  if (pulled.adopted) {
    saveCachedState(result.state);
  }
  return {
    updated: pulled.adopted,
    ...result,
  };
}

export interface AdminLoginResponse {
  token: string;
  adminUserId: string;
  rbacRole: Extract<RbacRole, 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN'>;
  fullName: string;
  userEmail: string;
  departmentId: string;
  departmentName: string;
  allowedDepartmentIds: string[];
  permissions: DepartmentAdminPermissions;
  isRegistrar: boolean;
}

export async function fetchSuperAdminStatusApi(): Promise<{ configured: boolean }> {
  const dbObj = getLocalDb();
  return {
    configured: dbObj.adminUsers.some((a) => a.role === 'SUPER_ADMIN'),
  };
}

export async function bootstrapSuperAdminApi(payload: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AdminLoginResponse> {
  assertDesktopAdmin();
  const dbObj = getLocalDb();
  if (dbObj.adminUsers.some((a) => a.role === 'SUPER_ADMIN')) {
    throw new Error('Super Admin account is already configured. Please sign in.');
  }

  const cleanName = payload.fullName?.trim() || '';
  const cleanEmail = payload.email?.trim().toLowerCase() || '';
  if (cleanName.length < 2 || cleanName.length > 80) {
    throw new Error('Full name must be 2–80 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Enter a valid administrator email address.');
  }
  if (!payload.password || payload.password.length < 6) {
    throw new Error('Super Admin password must be at least 6 characters.');
  }
  if (dbObj.adminUsers.some((a) => a.email.toLowerCase() === cleanEmail)) {
    throw new Error('That email is already assigned to another administrator account.');
  }

  const adminId = 'adm-super-chancellor';
  const now = new Date().toISOString();
  dbObj.adminUsers.push({
    id: adminId,
    email: cleanEmail,
    fullName: cleanName,
    role: 'SUPER_ADMIN',
    passwordHash: hashPasswordLocal(payload.password),
    assignedDepartmentIds: ['*'],
    primaryDepartmentId: null,
    permissions: { ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS },
    isActive: true,
    lastLoginAt: now,
    createdAt: now,
    createdBy: 'bootstrap',
  });

  const token = randomHex(24);
  dbObj.adminSessions.push({
    token,
    adminUserId: adminId,
    role: 'SUPER_ADMIN',
    departmentId: 'all',
    departmentName: 'University Super Admin',
    allowedDepartmentIds: ['*'],
    email: cleanEmail,
    fullName: cleanName,
    isRegistrar: true,
    createdAt: now,
  });

  dbObj.auditLogs.unshift({
    id: `log-${Date.now()}-${randomHex(4)}`,
    actorId: adminId,
    actorName: cleanName,
    actorEmail: cleanEmail,
    actorRole: 'SUPER_ADMIN',
    action: 'BOOTSTRAP_SUPER_ADMIN',
    targetType: 'admin',
    targetId: adminId,
    departmentId: null,
    details: `Initialized central Super Admin account (${cleanEmail}).`,
    createdAt: now,
  });

  bumpVersion(dbObj);
  saveLocalDb(dbObj, false, { pushCloud: true });

  return {
    token,
    adminUserId: adminId,
    rbacRole: 'SUPER_ADMIN',
    fullName: cleanName,
    userEmail: cleanEmail,
    departmentId: 'all',
    departmentName: 'University Super Admin',
    allowedDepartmentIds: ['*'],
    permissions: { ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS },
    isRegistrar: true,
  };
}

export async function verifyAdminSession(token: string): Promise<{
  authenticated: boolean;
  adminUserId?: string;
  rbacRole?: Extract<RbacRole, 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN'>;
  fullName?: string;
  departmentId?: string;
  departmentName?: string;
  allowedDepartmentIds?: string[];
  permissions?: DepartmentAdminPermissions;
  isRegistrar?: boolean;
  userEmail?: string;
}> {
  if (isMobileInterface()) {
    return { authenticated: false };
  }
  const dbObj = getLocalDb();
  const ctx = resolveSessionContext(dbObj, token);
  if (!ctx) {
    return { authenticated: false };
  }
  return {
    authenticated: true,
    adminUserId: ctx.adminUserId,
    rbacRole: ctx.rbacRole,
    fullName: ctx.fullName,
    departmentId: ctx.departmentId,
    departmentName: ctx.departmentName,
    allowedDepartmentIds: ctx.allowedDepartmentIds,
    permissions: ctx.permissions,
    isRegistrar: ctx.isRegistrar,
    userEmail: ctx.email,
  };
}

export async function loginAdminCredentials(payload: {
  email?: string;
  departmentId?: string;
  password: string;
}): Promise<AdminLoginResponse> {
  assertDesktopAdmin();
  if ((!payload.email?.trim() && !payload.departmentId?.trim()) || !payload.password) {
    throw new Error('Administrator credentials and password are required.');
  }

  const dbObj = getLocalDb();
  const deptNameMap = new Map(dbObj.departments.map((d) => [d.id, d.name]));
  const now = new Date().toISOString();

  if (payload.email?.trim()) {
    const normalizedEmail = payload.email.trim().toLowerCase();
    const user =
      dbObj.adminUsers.find((a) => a.email.toLowerCase() === normalizedEmail) ||
      (normalizedEmail === 'admin@campusgrid.edu'
        ? dbObj.adminUsers.find((a) => a.role === 'SUPER_ADMIN')
        : undefined);
    if (!user) {
      throw new Error('Invalid administrator email or password.');
    }
    if (!user.isActive) {
      throw new Error('This administrator account has been deactivated by the Super Admin.');
    }
    if (!verifyPasswordLocal(payload.password, user.passwordHash)) {
      throw new Error('Invalid administrator email or password.');
    }

    user.lastLoginAt = now;
    const isSuper = user.role === 'SUPER_ADMIN';
    const allowedDepts = isSuper
      ? ['*']
      : (user.assignedDepartmentIds || []).filter((id) => deptNameMap.has(id));
    if (!isSuper && allowedDepts.length === 0) {
      throw new Error('No active departments are assigned to this administrator account.');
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

    const token = randomHex(24);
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

    dbObj.auditLogs.unshift({
      id: `log-${Date.now()}-${randomHex(4)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorEmail: user.email,
      actorRole: isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN',
      action: 'ADMIN_LOGIN',
      targetType: 'auth',
      targetId: user.id,
      departmentId: isSuper ? null : primaryDeptId,
      details: `${user.fullName} signed in (${isSuper ? 'Super Admin' : departmentName}).`,
      createdAt: now,
    });

    saveLocalDb(dbObj, false, { skipCloudPush: true });

    return {
      token,
      adminUserId: user.id,
      rbacRole: isSuper ? 'SUPER_ADMIN' : 'DEPARTMENT_ADMIN',
      fullName: user.fullName,
      userEmail: user.email,
      departmentId: primaryDeptId,
      departmentName,
      allowedDepartmentIds: allowedDepts,
      permissions,
      isRegistrar: isSuper,
    };
  }

  const departmentId = payload.departmentId?.trim() || '';
  if (!departmentId) {
    throw new Error('Email or department selection is required.');
  }

  const dept = dbObj.departments.find((d) => d.id === departmentId);
  if (!dept) {
    throw new Error('Department not found.');
  }

  const allDeptAdmins = dbObj.adminUsers.filter(
    (a) =>
      a.role === 'DEPARTMENT_ADMIN' &&
      (a.primaryDepartmentId === dept.id || a.assignedDepartmentIds.includes(dept.id))
  );

  const activeMatchingAdmin = allDeptAdmins.find(
    (a) => a.isActive && verifyPasswordLocal(payload.password, a.passwordHash)
  );

  if (!activeMatchingAdmin) {
    const inactiveMatch = allDeptAdmins.find(
      (a) => !a.isActive && verifyPasswordLocal(payload.password, a.passwordHash)
    );
    if (inactiveMatch) {
      throw new Error('This department administrator account is currently deactivated.');
    }
    throw new Error('Invalid password for this department admin.');
  }

  activeMatchingAdmin.lastLoginAt = now;
  const allowedDepts = (activeMatchingAdmin.assignedDepartmentIds || [dept.id]).filter((id) =>
    deptNameMap.has(id)
  );
  const effectiveAllowed = allowedDepts.includes(dept.id) ? allowedDepts : [dept.id];
  const permissions = normalizePermissions(activeMatchingAdmin.permissions);

  const token = randomHex(24);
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

  dbObj.auditLogs.unshift({
    id: `log-${Date.now()}-${randomHex(4)}`,
    actorId: activeMatchingAdmin.id,
    actorName: activeMatchingAdmin.fullName,
    actorEmail: activeMatchingAdmin.email,
    actorRole: 'DEPARTMENT_ADMIN',
    action: 'ADMIN_LOGIN',
    targetType: 'auth',
    targetId: activeMatchingAdmin.id,
    departmentId: dept.id,
    details: `${activeMatchingAdmin.fullName} signed in for ${dept.name}.`,
    createdAt: now,
  });

  saveLocalDb(dbObj, false, { skipCloudPush: true });

  return {
    token,
    adminUserId: activeMatchingAdmin.id,
    rbacRole: 'DEPARTMENT_ADMIN',
    fullName: activeMatchingAdmin.fullName,
    userEmail: activeMatchingAdmin.email,
    departmentId: dept.id,
    departmentName: dept.name,
    allowedDepartmentIds: effectiveAllowed,
    permissions,
    isRegistrar: false,
  };
}

export async function loginDepartmentAdmin(
  departmentId: string,
  password: string
): Promise<AdminLoginResponse> {
  return loginAdminCredentials({ departmentId, password });
}

export async function logoutDepartmentAdmin(token?: string | null): Promise<void> {
  if (token) {
    const dbObj = getLocalDb();
    dbObj.adminSessions = dbObj.adminSessions.filter((s) => s.token !== token);
    saveLocalDb(dbObj, false, { skipCloudPush: true });
  }
  saveAuthSession(null);
}

export async function changeAdminPasswordApi(
  token: string,
  currentPassword: string,
  newPassword: string,
  targetDepartmentId?: string
): Promise<{ ok: boolean }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);

  if (!newPassword || newPassword.length < 4) {
    throw new Error('New password must be at least 4 characters.');
  }

  const isSuper = admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar;
  if (isSuper && targetDepartmentId) {
    const dept = dbObj.departments.find((d) => d.id === targetDepartmentId);
    if (!dept) {
      throw new Error('Department not found.');
    }
    const nextHash = hashPasswordLocal(newPassword);
    dept.passwordHash = nextHash;
    const legacyAdmin = dbObj.adminUsers.find((a) => a.id === `adm-${targetDepartmentId}`);
    if (legacyAdmin) {
      legacyAdmin.passwordHash = nextHash;
    }
    appendAuditLog(
      dbObj,
      admin,
      'RESET_DEPT_PASSWORD',
      'department',
      `Reset default coordinator password for ${targetDepartmentId}.`,
      targetDepartmentId,
      targetDepartmentId
    );
    bumpVersion(dbObj);
    saveLocalDb(dbObj, false, { pushCloud: true });
    return { ok: true };
  }

  if (!currentPassword) {
    throw new Error('Current password is required.');
  }

  const user = dbObj.adminUsers.find((a) => a.id === admin.adminUserId);
  if (!user) {
    throw new Error('Administrator account not found.');
  }
  if (!verifyPasswordLocal(currentPassword, user.passwordHash)) {
    throw new Error('Current password is incorrect.');
  }
  const nextHash = hashPasswordLocal(newPassword);
  user.passwordHash = nextHash;
  if (user.primaryDepartmentId && user.id === `adm-${user.primaryDepartmentId}`) {
    const dept = dbObj.departments.find((d) => d.id === user.primaryDepartmentId);
    if (dept) dept.passwordHash = nextHash;
  }

  appendAuditLog(
    dbObj,
    admin,
    'CHANGE_PASSWORD',
    'admin',
    `${admin.fullName} updated their account password.`,
    admin.adminUserId,
    isSuper ? null : admin.departmentId
  );
  bumpVersion(dbObj);
  saveLocalDb(dbObj, false, { pushCloud: true });
  return { ok: true };
}

export async function fetchAdminUsersApi(
  token: string
): Promise<{ users: AdminAccountSummary[] }> {
  const dbObj = getLocalDb();
  requireSuperAdminCtx(dbObj, token);
  const users = [...dbObj.adminUsers]
    .sort((a, b) => a.role.localeCompare(b.role) || a.fullName.localeCompare(b.fullName))
    .map(toAdminAccountSummary);
  return { users };
}

export async function createAdminUserApi(
  token: string,
  payload: {
    fullName: string;
    email: string;
    password: string;
    assignedDepartmentIds: string[];
    permissions: DepartmentAdminPermissions;
  }
): Promise<{ adminUser: AdminAccountSummary }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const fullName = payload.fullName?.trim() || '';
  const normalizedEmail = payload.email?.trim().toLowerCase() || '';
  const password = payload.password || '';

  if (fullName.length < 2 || fullName.length > 80) {
    throw new Error('Administrator full name must be 2–80 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Valid administrator email address is required.');
  }
  if (password.length < 4) {
    throw new Error('Initial password must be at least 4 characters.');
  }
  if (dbObj.adminUsers.some((a) => a.email.toLowerCase() === normalizedEmail)) {
    throw new Error('An administrator account with this email already exists.');
  }

  const validDeptSet = new Set(dbObj.departments.map((d) => d.id));
  const cleanedDepts = Array.from(
    new Set((payload.assignedDepartmentIds || []).filter((id) => validDeptSet.has(id)))
  );
  if (cleanedDepts.length === 0) {
    throw new Error('Assign at least one valid department to the administrator.');
  }

  const newUser: StoredAdminUser = {
    id: `adm-${Date.now()}-${randomHex(3)}`,
    email: normalizedEmail,
    fullName,
    role: 'DEPARTMENT_ADMIN',
    passwordHash: hashPasswordLocal(password),
    assignedDepartmentIds: cleanedDepts,
    primaryDepartmentId: cleanedDepts[0],
    permissions: normalizePermissions(payload.permissions),
    isActive: true,
    createdAt: new Date().toISOString(),
    createdBy: admin.adminUserId,
  };

  dbObj.adminUsers.push(newUser);
  const summary = toAdminAccountSummary(newUser);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_DEPARTMENT_ADMIN',
    'admin',
    `Created Department Admin "${fullName}" (${normalizedEmail}) assigned to [${cleanedDepts.join(', ')}].`,
    summary.id,
    summary.primaryDepartmentId
  );
  bumpVersion(dbObj);
  saveLocalDb(dbObj, false, { pushCloud: true });
  return { adminUser: summary };
}

export async function updateAdminUserApi(
  token: string,
  id: string,
  payload: {
    fullName?: string;
    email?: string;
    assignedDepartmentIds?: string[];
    permissions?: Partial<DepartmentAdminPermissions>;
    isActive?: boolean;
  }
): Promise<{ adminUser: AdminAccountSummary }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const existing = dbObj.adminUsers.find((a) => a.id === id);
  if (!existing) {
    throw new Error('Administrator account not found.');
  }
  if (existing.role === 'SUPER_ADMIN' && payload.isActive === false) {
    throw new Error('The central Super Admin account cannot be deactivated.');
  }

  if (payload.email && payload.email.trim().toLowerCase() !== existing.email.toLowerCase()) {
    const candidate = payload.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) {
      throw new Error('Enter a valid administrator email address.');
    }
    if (dbObj.adminUsers.some((a) => a.id !== id && a.email.toLowerCase() === candidate)) {
      throw new Error('Another administrator already uses this email.');
    }
    existing.email = candidate;
  }

  if (existing.role !== 'SUPER_ADMIN' && Array.isArray(payload.assignedDepartmentIds)) {
    const validSet = new Set(dbObj.departments.map((d) => d.id));
    const cleaned = Array.from(
      new Set(payload.assignedDepartmentIds.filter((dId) => validSet.has(dId)))
    );
    if (cleaned.length === 0) {
      throw new Error('Department Admin must remain assigned to at least one department.');
    }
    existing.assignedDepartmentIds = cleaned;
    existing.primaryDepartmentId = cleaned.includes(existing.primaryDepartmentId || '')
      ? existing.primaryDepartmentId
      : cleaned[0];
  }

  if (payload.permissions) {
    existing.permissions = normalizePermissions({
      ...existing.permissions,
      ...payload.permissions,
    });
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
        s.departmentId =
          existing.primaryDepartmentId || existing.assignedDepartmentIds[0] || s.departmentId;
        s.fullName = existing.fullName;
        s.email = existing.email;
      }
    }
  }

  const summary = toAdminAccountSummary(existing);
  const actionName =
    typeof payload.isActive === 'boolean' && Object.keys(payload).length === 1
      ? payload.isActive
        ? 'ACTIVATE_ADMIN'
        : 'DEACTIVATE_ADMIN'
      : 'UPDATE_DEPARTMENT_ADMIN';

  appendAuditLog(
    dbObj,
    admin,
    actionName,
    'admin',
    `Updated administrator "${summary.fullName}" (${summary.email}) — Active: ${summary.isActive}, Departments: [${summary.assignedDepartmentIds.join(', ')}].`,
    summary.id,
    summary.primaryDepartmentId
  );

  bumpVersion(dbObj);
  saveLocalDb(dbObj, false, { pushCloud: true });
  return { adminUser: summary };
}

export async function resetAdminUserPasswordApi(
  token: string,
  id: string,
  newPassword?: string,
  autoGenerate?: boolean
): Promise<{
  ok: boolean;
  password: string;
  passwordVersion: number;
  adminUser: AdminAccountSummary;
}> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const target = dbObj.adminUsers.find((a) => a.id === id);
  if (!target) {
    throw new Error('Administrator account not found.');
  }

  const nextVersion = Math.max(1, Number(target.passwordVersion) || 1) + 1;
  const dept = target.primaryDepartmentId
    ? dbObj.departments.find((d) => d.id === target.primaryDepartmentId)
    : undefined;
  const effectivePassword =
    !autoGenerate && newPassword && newPassword.trim().length >= 4
      ? newPassword.trim()
      : computeAdminGeneratedPassword(target.email || target.id, dept?.code || target.role, nextVersion);

  const nextHash = hashPasswordLocal(effectivePassword);
  target.passwordHash = nextHash;
  target.passwordVersion = nextVersion;
  target.generatedPassword = effectivePassword;
  if (target.primaryDepartmentId && target.id === `adm-${target.primaryDepartmentId}`) {
    if (dept) dept.passwordHash = nextHash;
  }

  appendAuditLog(
    dbObj,
    admin,
    'RESET_ADMIN_PASSWORD',
    'admin',
    `Reset login credential (v${nextVersion}) for administrator "${target.fullName}" (${target.email}).`,
    target.id,
    target.primaryDepartmentId
  );

  bumpVersion(dbObj);
  saveLocalDb(dbObj, false, { pushCloud: true });
  return {
    ok: true,
    password: effectivePassword,
    passwordVersion: nextVersion,
    adminUser: toAdminAccountSummary(target),
  };
}

export async function fetchScopedStudentPasswordsApi(
  token: string,
  sessionFallback?: { isSuperAdmin: boolean; allowedDepartmentIds: string[] }
): Promise<Record<string, { rollNumber: string; password: string; passwordVersion: number; departmentId: string }>> {
  const dbObj = getLocalDb();
  let isSuperAdmin = Boolean(sessionFallback?.isSuperAdmin);
  let allowedDepartmentIds = sessionFallback?.allowedDepartmentIds || [];
  try {
    const admin = requireAdminCtx(dbObj, token);
    isSuperAdmin = admin.rbacRole === 'SUPER_ADMIN' || Boolean(admin.isRegistrar);
    allowedDepartmentIds = admin.allowedDepartmentIds || [admin.departmentId];
  } catch {
    if (!sessionFallback) {
      throw new Error('Administrator sign-in is required to view student credentials.');
    }
  }
  const allowedSet = new Set(allowedDepartmentIds);
  const out: Record<string, { rollNumber: string; password: string; passwordVersion: number; departmentId: string }> = {};
  for (const s of dbObj.students || []) {
    if (!isSuperAdmin && !allowedSet.has(s.departmentId)) continue;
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

export async function generateStudentRollPasswordsApi(
  token: string,
  payload: {
    departmentId?: string;
    studentIds?: string[];
    forceIncrement?: boolean;
  } = {}
): Promise<{
  ok: boolean;
  count: number;
  credentials: Record<string, { rollNumber: string; password: string; passwordVersion: number; departmentId: string }>;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const isSuper = admin.rbacRole === 'SUPER_ADMIN' || Boolean(admin.isRegistrar);
  const allowedSet = new Set(admin.allowedDepartmentIds || [admin.departmentId]);
  if (!isSuper && payload.departmentId && payload.departmentId !== 'all' && !allowedSet.has(payload.departmentId)) {
    throw new Error('Department Admins can only generate roll-number passwords for their own department.');
  }
  const targetIdSet = Array.isArray(payload.studentIds) && payload.studentIds.length > 0
    ? new Set(payload.studentIds)
    : null;
  const credentials: Record<string, { rollNumber: string; password: string; passwordVersion: number; departmentId: string }> = {};
  let count = 0;
  for (const s of dbObj.students || []) {
    if (!isSuper && !allowedSet.has(s.departmentId)) continue;
    if (payload.departmentId && payload.departmentId !== 'all' && s.departmentId !== payload.departmentId) continue;
    if (targetIdSet && !targetIdSet.has(s.id)) continue;
    const needsBackfill = !s.generatedPassword || !s.passwordVersion;
    const nextVer = payload.forceIncrement
      ? Math.max(1, Number(s.passwordVersion) || 1) + 1
      : Math.max(1, Number(s.passwordVersion) || 1);
    const nextPw =
      !payload.forceIncrement && !needsBackfill && s.generatedPassword
        ? s.generatedPassword
        : computeStudentRollPassword(s.rollNumber, nextVer);
    if (payload.forceIncrement || needsBackfill) {
      s.passwordVersion = nextVer;
      s.generatedPassword = nextPw;
      s.passwordHash = hashPasswordLocal(nextPw);
      count++;
    }
    credentials[s.id] = {
      rollNumber: s.rollNumber,
      password: nextPw,
      passwordVersion: nextVer,
      departmentId: s.departmentId,
    };
  }
  appendAuditLog(
    dbObj,
    admin,
    payload.forceIncrement ? 'RESET_STUDENT_PASSWORDS' : 'GENERATE_STUDENT_PASSWORDS',
    'student',
    `${payload.forceIncrement ? 'Reset' : 'Generated/verified'} roll-number passwords for ${count || Object.keys(credentials).length} student(s).`,
    payload.studentIds?.[0] || payload.departmentId || admin.departmentId,
    payload.departmentId && payload.departmentId !== 'all' ? payload.departmentId : admin.departmentId
  );
  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');
  return { ok: true, count: count || Object.keys(credentials).length, credentials };
}

export async function fetchAuditLogsApi(
  token: string,
  filters?: { departmentId?: string; actorId?: string; limit?: number }
): Promise<{ logs: AuditLogEntry[] }> {
  const dbObj = getLocalDb();
  requireSuperAdminCtx(dbObj, token);
  const limit = Math.min(250, filters?.limit || 150);
  const deptId = filters?.departmentId && filters.departmentId !== 'all' ? filters.departmentId : '';
  const logs = dbObj.auditLogs
    .filter((row) => {
      if (filters?.actorId && row.actorId !== filters.actorId) return false;
      if (deptId && row.departmentId !== deptId) return false;
      return true;
    })
    .slice(0, limit);
  return { logs };
}

export async function fetchDepartmentLogsApi(
  token: string,
  departmentId?: string
): Promise<{ logs: AuditLogEntry[] }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const requestedDept = departmentId?.trim() || '';

  if (admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar) {
    const deptFilter = requestedDept && requestedDept !== 'all' ? requestedDept : '';
    const logs = dbObj.auditLogs
      .filter((row) => (!deptFilter ? true : row.departmentId === deptFilter))
      .slice(0, 60);
    return { logs };
  }

  if (requestedDept && !canAccessDepartment(admin, requestedDept)) {
    throw new Error('You are not authorized to inspect activity logs for another department.');
  }

  const allowedDepts = requestedDept ? [requestedDept] : admin.allowedDepartmentIds;
  const logs = dbObj.auditLogs
    .filter((row) => Boolean(row.departmentId && allowedDepts.includes(row.departmentId)))
    .slice(0, 50);
  return { logs };
}

export async function updateUniversitySettingsApi(
  token: string,
  payload: {
    universityName: string;
    universityShortName?: string;
    universityTagline?: string;
    logoDataUrl?: string;
    brandPrimaryColor?: string;
    brandAccentColor?: string;
    academicTerm: string;
    semestersCount: number;
    maxSectionCapacity?: number;
    admissionsOpen?: boolean;
    admissionPortalUrl?: string;
    meritListUrl?: string;
    semesterStartDate?: string;
    semesterEndDate?: string;
    saasPlan?: SaasPlanConfig;
  }
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const validateSafeHttpUrl = (raw?: string): string | undefined => {
    if (raw === undefined) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        throw new Error('Only http:// or https:// URLs are allowed.');
      }
      return trimmed;
    } catch {
      throw new Error('Invalid external portal or merit list URL (must start with http:// or https://).');
    }
  };

  const validatedAdmissionUrl = validateSafeHttpUrl(payload.admissionPortalUrl);
  const validatedMeritUrl = validateSafeHttpUrl(payload.meritListUrl);

  const universityName = payload.universityName?.trim() || '';
  const rawShort = (payload.universityShortName ?? '').trim();
  const derivedShort = universityName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 8);
  const universityShortName = (rawShort || derivedShort || 'CG').slice(0, 8);
  const universityTagline =
    typeof payload.universityTagline === 'string'
      ? payload.universityTagline.trim().slice(0, 100)
      : 'University Academic Scheduling ERP';
  const logoDataUrl = typeof payload.logoDataUrl === 'string' ? payload.logoDataUrl.trim() : '';
  const brandPrimaryColor =
    typeof payload.brandPrimaryColor === 'string' &&
    /^#[0-9A-Fa-f]{6}$/.test(payload.brandPrimaryColor.trim())
      ? payload.brandPrimaryColor.trim().toUpperCase()
      : '#0F294A';
  const brandAccentColor =
    typeof payload.brandAccentColor === 'string' &&
    /^#[0-9A-Fa-f]{6}$/.test(payload.brandAccentColor.trim())
      ? payload.brandAccentColor.trim().toUpperCase()
      : '#D97706';
  const academicTerm = payload.academicTerm?.trim() || '';
  const semestersCount = Math.max(2, Math.min(12, Number(payload.semestersCount) || 8));
  const maxSectionCapacity =
    payload.maxSectionCapacity !== undefined
      ? Math.max(15, Math.min(150, Math.round(Number(payload.maxSectionCapacity) || 40)))
      : dbObj.settings.maxSectionCapacity ?? 40;

  if (universityName.length < 2 || universityName.length > 80) {
    throw new Error('University name must be 2–80 characters.');
  }
  if (universityShortName.length < 2 || universityShortName.length > 8) {
    throw new Error('Short badge code must be 2–8 characters (e.g. NUST).');
  }
  if (academicTerm.length < 2 || academicTerm.length > 40) {
    throw new Error('Academic term must be 2–40 characters (e.g. Fall 2026).');
  }

  dbObj.settings = {
    ...dbObj.settings,
    universityName,
    universityShortName,
    universityTagline: universityTagline || 'University Academic Scheduling ERP',
    logoDataUrl,
    brandPrimaryColor,
    brandAccentColor,
    academicTerm,
    semestersCount,
    maxSectionCapacity,
    admissionsOpen:
      payload.admissionsOpen !== undefined
        ? Boolean(payload.admissionsOpen)
        : dbObj.settings.admissionsOpen !== false,
    admissionPortalUrl:
      validatedAdmissionUrl !== undefined
        ? validatedAdmissionUrl
        : dbObj.settings.admissionPortalUrl || '',
    meritListUrl:
      validatedMeritUrl !== undefined
        ? validatedMeritUrl
        : dbObj.settings.meritListUrl || '',
    semesterStartDate:
      payload.semesterStartDate?.trim() || dbObj.settings.semesterStartDate || '2026-09-07',
    semesterEndDate:
      payload.semesterEndDate?.trim() || dbObj.settings.semesterEndDate || '2027-01-15',
    saasPlan: payload.saasPlan || dbObj.settings.saasPlan,
  };
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_UNIVERSITY_SETTINGS',
    'settings',
    `Updated branding to "${universityName}" (${universityShortName}) · ${academicTerm} · ${semestersCount} semesters.`
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function generateTimetableApi(
  token: string,
  scope?: string | { departmentId?: string; classId?: string; sectionId?: string }
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'generateTimetable');

  const scopeObj =
    typeof scope === 'string'
      ? scope
        ? { departmentId: scope }
        : {}
      : scope || {};

  const requestedDept = scopeObj.departmentId?.trim() || '';
  const requestedClassId = scopeObj.classId?.trim() || '';
  const requestedSectionId = scopeObj.sectionId?.trim() || '';

  // Auto-assign subjects to promoted sections & match unassigned subjects using saved teacher preferences
  autoProvisionPromotedSubjectsAndMatchTeachers(
    dbObj,
    requestedDept && requestedDept !== 'all' ? [requestedDept] : undefined
  );

  const current = buildPublicAppState(dbObj);

  let targetDepartmentIds: string[] | undefined;
  let resolvedDeptForScope: string | undefined;

  if (requestedSectionId || requestedClassId) {
    if (requestedSectionId) {
      const sec = (current.state.sections || []).find((s) => s.id === requestedSectionId);
      if (!sec) throw new Error('Target section not found.');
      resolvedDeptForScope = sec.departmentId;
    } else if (requestedClassId) {
      const cls = (current.state.classes || []).find((c) => c.id === requestedClassId);
      if (!cls) throw new Error('Target class not found.');
      resolvedDeptForScope = cls.departmentId;
    }
    if (resolvedDeptForScope && !canAccessDepartment(admin, resolvedDeptForScope)) {
      throw new Error(
        'You can only generate timetables for classes and sections in your authorized department(s).'
      );
    }
    if (resolvedDeptForScope) {
      targetDepartmentIds = [resolvedDeptForScope];
    }
  } else if (admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar) {
    if (requestedDept && requestedDept !== 'all') {
      targetDepartmentIds = [requestedDept];
    }
  } else {
    if (requestedDept && requestedDept !== 'all') {
      if (!canAccessDepartment(admin, requestedDept)) {
        throw new Error('You can only generate timetables for your authorized department(s).');
      }
      targetDepartmentIds = [requestedDept];
    } else {
      targetDepartmentIds = admin.allowedDepartmentIds;
    }
  }

  const scopedDepts =
    targetDepartmentIds && targetDepartmentIds.length > 0 && !targetDepartmentIds.includes('*')
      ? current.state.departments.filter((d) => targetDepartmentIds.includes(d.id))
      : current.state.departments;

  const isDeptScoped =
    scopedDepts.length > 0 && scopedDepts.length < current.state.departments.length;

  const targetSectionObj = requestedSectionId
    ? current.state.sections?.find((s) => s.id === requestedSectionId)
    : undefined;
  const targetClassObj = requestedClassId
    ? current.state.classes?.find((c) => c.id === requestedClassId)
    : targetSectionObj
    ? current.state.classes?.find((c) => c.id === targetSectionObj.classId)
    : undefined;

  const isEntryInScope = (item: {
    departmentId: string;
    classId?: string;
    sectionId?: string;
    semester?: number;
    shift?: ShiftType;
    section?: string;
  }) => {
    if (requestedSectionId) {
      if (item.sectionId === requestedSectionId) return true;
      if (
        targetClassObj &&
        targetSectionObj &&
        item.departmentId === targetClassObj.departmentId &&
        item.semester === targetClassObj.semester &&
        item.shift === targetClassObj.shift &&
        (item.section || 'A') === targetSectionObj.name
      ) {
        return true;
      }
      return false;
    }
    if (requestedClassId) {
      if (item.classId === requestedClassId) return true;
      if (
        targetClassObj &&
        item.departmentId === targetClassObj.departmentId &&
        item.semester === targetClassObj.semester &&
        item.shift === targetClassObj.shift
      ) {
        return true;
      }
      return false;
    }
    if (isDeptScoped) return scopedDepts.some((d) => d.id === item.departmentId);
    return true;
  };

  const isSubjectInScope = (s: Subject) => {
    if (requestedSectionId) {
      if (s.sectionId === requestedSectionId) return true;
      if (
        targetClassObj &&
        targetSectionObj &&
        isSubjectAssignedToDepartment(s, targetClassObj.departmentId) &&
        s.semester === targetClassObj.semester &&
        s.shift === targetClassObj.shift &&
        (s.section || 'A') === targetSectionObj.name
      ) {
        return true;
      }
      return false;
    }
    if (requestedClassId) {
      if (s.classId === requestedClassId) return true;
      if (
        targetClassObj &&
        isSubjectAssignedToDepartment(s, targetClassObj.departmentId) &&
        s.semester === targetClassObj.semester &&
        s.shift === targetClassObj.shift
      ) {
        return true;
      }
      return false;
    }
    if (isDeptScoped) {
      return scopedDepts.some((d) => isSubjectAssignedToDepartment(s, d.id));
    }
    return true;
  };

  const subjectById = new Map(current.state.subjects.map((s) => [s.id, s]));
  const lockedEntries = current.state.timetable
    .filter(
      (e) =>
        !isEntryInScope(e) ||
        String(subjectById.get(e.subjectId)?.code || '').trim().toUpperCase() === 'BREAK'
    )
    .map((e) => ({
      ...e,
      section: normalizeSectionName(e.section),
      shift: normalizeSubjectShift(e.shift),
    }));
  const scopedSubjects = current.state.subjects
    .filter((s) => isSubjectInScope(s))
    .map((s) => ({
      ...s,
      code: s.code.trim().replace(/\s+/g, ' ').toUpperCase(),
      section: normalizeSectionName(s.section),
      shift: normalizeSubjectShift(s.shift),
    }));
  const normalizedTeachers = current.state.teachers.map((t) => ({
    ...t,
    employeeCode: t.employeeCode.trim().replace(/\s+/g, ' ').toUpperCase(),
    shift: normalizeTeacherShift(t.shift),
  }));
  const normalizedRooms = current.state.rooms.map((r) => {
    const rawDept = typeof r.departmentId === 'string' ? r.departmentId.trim() : '';
    const cleanDept =
      !rawDept || ['shared', 'all', 'none', 'university'].includes(rawDept.toLowerCase())
        ? null
        : rawDept;
    return {
      ...r,
      code: r.code.trim().replace(/\s+/g, ' ').toUpperCase(),
      departmentId: cleanDept,
      isOperational: r.isOperational !== false,
    };
  });

  const { timetable, verification } = generateTimetable({
    departments: scopedDepts,
    semestersCount: current.state.semestersCount,
    teachers: normalizedTeachers,
    rooms: normalizedRooms,
    subjects: scopedSubjects,
    timeSlots: getEffectiveTimeSlots(current.state),
    lockedEntries,
    seed: Date.now() % 1000000,
  });

  dbObj.timetable = timetable;
  dbObj.unscheduledSubjects = verification.unscheduledSubjects || [];
  bumpVersion(dbObj);

  appendAuditLog(
    dbObj,
    admin,
    'GENERATE_TIMETABLE',
    'timetable',
    requestedSectionId
      ? `Regenerated timetable for section ${requestedSectionId}.`
      : requestedClassId
      ? `Regenerated timetable for class ${requestedClassId}.`
      : targetDepartmentIds
      ? `Regenerated clash-free schedule for department(s): [${targetDepartmentIds.join(', ')}].`
      : 'Regenerated full university clash-free schedule across all departments.',
    requestedSectionId ||
      requestedClassId ||
      (targetDepartmentIds?.length === 1 ? targetDepartmentIds[0] : 'all'),
    targetDepartmentIds?.length === 1 ? targetDepartmentIds[0] : null
  );

  const scopedDept = targetDepartmentIds?.length === 1 ? targetDepartmentIds[0] : null;
  const scopeLabel = targetSectionObj
    ? `${targetClassObj?.name || `Sem ${targetClassObj?.semester || ''}`} Sec ${targetSectionObj.name}`
    : targetClassObj
    ? `${targetClassObj.name} (${targetClassObj.shift})`
    : scopedDept
    ? dbObj.departments.find((d) => d.id === scopedDept)?.code || scopedDept
    : 'All University Classes';
  const nowIsoGen = new Date().toISOString();
  const genMsg = `TIMETABLE PUBLISHED (${scopeLabel}): ${dbObj.timetable.length} clash-free lecture & lab slots generated by ${admin.fullName}. View your class timetable now in CampusGrid.`;
  dbObj.mobileAlerts = [
    {
      id: `mba-ttgen-${Date.now()}`,
      title: `Timetable Updated · ${scopeLabel}`,
      message: genMsg,
      category: 'schedule_change' as const,
      departmentId: scopedDept,
      semester: targetClassObj?.semester ?? null,
      section: targetSectionObj?.name ?? null,
      targetRole: 'All' as const,
      whatsappText: genMsg,
      createdBy: admin.fullName,
      createdAt: nowIsoGen,
    },
    ...(dbObj.mobileAlerts || []),
  ].slice(0, 200);

  recordOutboxAlerts(dbObj, {
    roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER', 'STUDENT'],
    departmentId: scopedDept,
    eventType: 'GENERATE_TIMETABLE',
    subject: `[CampusGrid] Timetable Updated (${scopeLabel} · ${dbObj.settings.academicTerm || 'Current Term'})`,
    message: genMsg,
    actorName: admin.fullName,
  });

  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function addClassApi(
  token: string,
  payload: {
    departmentId: string;
    name: string;
    program: string;
    semester: number;
    shift: ShiftType;
    initialSections?: string[];
  }
): Promise<{ academicClass: AcademicClass; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const rawName = payload.name?.trim() || '';
  if (rawName.length < 2 || rawName.length > 80) {
    throw new Error('Class name must be 2–80 characters (e.g., BS IT 5th Semester).');
  }

  if (dbObj.departments.length === 0) {
    throw new Error('Please create or import at least one department before adding classes.');
  }

  const requestedDept = payload.departmentId?.trim() || admin.departmentId;
  const targetDeptId =
    admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar
      ? requestedDept && requestedDept !== 'all'
        ? requestedDept
        : dbObj.departments[0]?.id || ''
      : requestedDept;

  if (!canAccessDepartment(admin, targetDeptId)) {
    throw new Error('You are not authorized to create classes in this department.');
  }

  const dept = dbObj.departments.find((d) => d.id === targetDeptId);
  if (!dept) {
    throw new Error('Department not found.');
  }

  const semester = Math.max(1, Math.min(12, Number(payload.semester) || 1));
  const shift = normalizeSubjectShift(payload.shift);
  const program = payload.program?.trim().slice(0, 40) || `BS ${dept.code}`;

  const dup = dbObj.classes.some(
    (c) =>
      c.departmentId === targetDeptId &&
      c.name.trim().toLowerCase() === rawName.toLowerCase() &&
      normalizeSubjectShift(c.shift) === shift
  );
  if (dup) {
    throw new Error(
      `A class named "${rawName}" in ${shift} shift already exists in ${dept.name}.`
    );
  }

  const now = new Date().toISOString();
  const classId = `cls-${targetDeptId}-${Date.now()}-${randomHex(2)}`;
  const newClass: AcademicClass = {
    id: classId,
    departmentId: targetDeptId,
    name: rawName,
    program,
    semester,
    shift,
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
  ).slice(0, 12);

  dbObj.classes.push(newClass);
  sectionNames.forEach((secName, idx) => {
    dbObj.sections.push({
      id: `sec-${classId}-${idx + 1}-${randomHex(2)}`,
      classId,
      departmentId: targetDeptId,
      name: secName,
      enrolledStudents: 45,
      students: [],
      createdAt: now,
    });
  });

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_CLASS',
    'class',
    `Created class "${newClass.name}" (${shift} Shift) in ${targetDeptId}.`,
    newClass.id,
    targetDeptId
  );
  saveLocalDb(dbObj, 'state');
  const full = buildPublicAppState(dbObj);
  return { academicClass: newClass, ...full };
}

export async function updateClassApi(
  token: string,
  payload: { id: string; name: string; program: string; semester: number; shift: ShiftType }
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const existing = dbObj.classes.find((c) => c.id === payload.id);
  if (!existing) {
    throw new Error('Class not found.');
  }
  if (!canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You are not authorized to edit classes in another department.');
  }

  const nextName = payload.name?.trim() || existing.name;
  if (nextName.length < 2 || nextName.length > 80) {
    throw new Error('Class name must be 2–80 characters.');
  }
  const nextProgram = payload.program?.trim() || existing.program;
  const nextSem = Math.max(1, Math.min(12, Number(payload.semester) || existing.semester));
  const nextShift = normalizeSubjectShift(payload.shift);

  const dup = dbObj.classes.some(
    (c) =>
      c.departmentId === existing.departmentId &&
      c.id !== payload.id &&
      c.name.trim().toLowerCase() === nextName.toLowerCase() &&
      normalizeSubjectShift(c.shift) === nextShift
  );
  if (dup) {
    throw new Error(
      `Another class in this department already uses "${nextName}" (${nextShift}).`
    );
  }

  existing.name = nextName;
  existing.program = nextProgram;
  existing.semester = nextSem;
  existing.shift = nextShift;

  for (const s of dbObj.subjects) {
    if (s.classId === payload.id) {
      s.semester = nextSem;
      s.shift = nextShift;
    }
  }
  for (const e of dbObj.timetable) {
    if (e.classId === payload.id) {
      e.semester = nextSem;
      e.shift = nextShift;
    }
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_CLASS',
    'class',
    `Updated class "${nextName}" (Sem ${nextSem}, ${nextShift} Shift).`,
    payload.id,
    existing.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function deleteClassApi(
  token: string,
  classId: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const existing = dbObj.classes.find((c) => c.id === classId);
  if (!existing) {
    throw new Error('Class not found.');
  }
  if (!canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You are not authorized to delete classes from another department.');
  }

  dbObj.timetable = dbObj.timetable.filter((e) => e.classId !== classId);
  dbObj.subjects = dbObj.subjects.filter((s) => s.classId !== classId);
  dbObj.sections = dbObj.sections.filter((sec) => sec.classId !== classId);
  dbObj.classes = dbObj.classes.filter((c) => c.id !== classId);

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'DELETE_CLASS',
    'class',
    `Deleted class "${existing.name}" and its sections.`,
    classId,
    existing.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function addSectionApi(
  token: string,
  payload: {
    classId: string;
    name: string;
    enrolledStudents?: number;
    students?: SectionStudent[];
  }
): Promise<{ section: ClassSection; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const classId = payload.classId?.trim() || '';
  const rawName = payload.name?.trim() || '';
  if (!classId || !rawName || rawName.length > 30) {
    throw new Error('Valid classId and section name (1–30 chars) are required.');
  }

  const parentClass = dbObj.classes.find((c) => c.id === classId);
  if (!parentClass) {
    throw new Error('Parent class not found.');
  }
  if (!canAccessDepartment(admin, parentClass.departmentId)) {
    throw new Error('You are not authorized to create sections in another department.');
  }

  const cleanName = normalizeSectionName(rawName);
  if (
    dbObj.sections.some(
      (s) =>
        s.classId === classId && s.name.trim().toLowerCase() === cleanName.toLowerCase()
    )
  ) {
    throw new Error(`Section "${cleanName}" already exists in ${parentClass.name}.`);
  }

  const cleanStudents = sanitizeSectionStudents(payload.students);
  const enrolled = Math.max(
    5,
    Math.min(
      250,
      payload.enrolledStudents ?? (cleanStudents.length > 0 ? Math.max(5, cleanStudents.length) : 45)
    )
  );

  const newSection: ClassSection = {
    id: `sec-${parentClass.id}-${Date.now()}-${randomHex(2)}`,
    classId: parentClass.id,
    departmentId: parentClass.departmentId,
    name: cleanName,
    enrolledStudents: enrolled,
    students: cleanStudents,
    createdAt: new Date().toISOString(),
  };

  dbObj.sections.push(newSection);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_SECTION',
    'section',
    `Added Section "${newSection.name}" under ${parentClass.name}.`,
    newSection.id,
    parentClass.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return { section: newSection, ...buildPublicAppState(dbObj) };
}

export async function updateSectionApi(
  token: string,
  payload: {
    id: string;
    name?: string;
    enrolledStudents?: number;
    students?: SectionStudent[];
  }
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const existing = dbObj.sections.find((s) => s.id === payload.id);
  if (!existing) {
    throw new Error('Section not found.');
  }
  if (!canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You are not authorized to edit sections in another department.');
  }

  if (payload.name !== undefined && (!payload.name.trim() || payload.name.trim().length > 30)) {
    throw new Error('Section name must be 1–30 characters.');
  }

  const nextName =
    payload.name !== undefined ? normalizeSectionName(payload.name) : existing.name;
  if (
    dbObj.sections.some(
      (s) =>
        s.classId === existing.classId &&
        s.id !== payload.id &&
        s.name.trim().toLowerCase() === nextName.toLowerCase()
    )
  ) {
    throw new Error(`Section "${nextName}" already exists in this class.`);
  }

  const nextStudents =
    payload.students !== undefined
      ? sanitizeSectionStudents(payload.students)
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
    if (s.sectionId === payload.id) {
      s.section = nextName;
      if (payload.enrolledStudents !== undefined) {
        s.enrolledStudents = nextEnrolled;
      }
    }
  }
  for (const e of dbObj.timetable) {
    if (e.sectionId === payload.id) {
      e.section = nextName;
    }
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_SECTION',
    'section',
    `Updated Section "${nextName}" (${nextEnrolled} seats).`,
    payload.id,
    existing.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function deleteSectionApi(
  token: string,
  sectionId: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const existing = dbObj.sections.find((s) => s.id === sectionId);
  if (!existing) {
    throw new Error('Section not found.');
  }
  if (!canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You are not authorized to delete sections from another department.');
  }

  dbObj.timetable = dbObj.timetable.filter((e) => e.sectionId !== sectionId);
  dbObj.subjects = dbObj.subjects.filter((s) => s.sectionId !== sectionId);
  dbObj.sections = dbObj.sections.filter((s) => s.id !== sectionId);

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'DELETE_SECTION',
    'section',
    `Deleted Section "${existing.name}".`,
    sectionId,
    existing.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function addDepartmentApi(
  token: string,
  payload: { code: string; name: string; faculty: 'Science' | 'Arts'; adminPassword: string }
): Promise<{ department: Department; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const rawName = payload.name?.trim().replace(/\s+/g, ' ') || '';
  const rawCode = (payload.code?.trim().replace(/\s+/g, '') || '').toUpperCase();
  const faculty: 'Science' | 'Arts' = payload.faculty === 'Arts' ? 'Arts' : 'Science';
  const adminPassword = payload.adminPassword || '';

  if (rawName.length < 2 || rawName.length > 60) {
    throw new Error('Department name must be between 2 and 60 characters.');
  }
  if (!/^[A-Z0-9]{2,8}$/.test(rawCode)) {
    throw new Error('Department code must be 2–8 letters or numbers (e.g. MATH, BBA).');
  }
  if (adminPassword.length < 4) {
    throw new Error('Department admin password must be at least 4 characters.');
  }

  const duplicate = dbObj.departments.some(
    (d) =>
      d.code.toUpperCase() === rawCode ||
      d.name.trim().toLowerCase() === rawName.toLowerCase()
  );
  if (duplicate) {
    throw new Error('A department with this name or code already exists.');
  }

  const baseId = `dept-${rawCode.toLowerCase()}`;
  const deptId = dbObj.departments.some((d) => d.id === baseId)
    ? `${baseId}-${Date.now().toString().slice(-4)}`
    : baseId;

  const newDept: Department = {
    id: deptId,
    code: rawCode,
    name: rawName,
    faculty,
  };

  const deptHash = hashPasswordLocal(adminPassword);
  const now = new Date().toISOString();
  dbObj.departments.push({
    ...newDept,
    passwordHash: deptHash,
    createdAt: now,
  });

  if (!dbObj.adminUsers.some((a) => a.id === `adm-${deptId}`)) {
    dbObj.adminUsers.push({
      id: `adm-${deptId}`,
      email: `${rawCode.toLowerCase()}.admin@campusgrid.edu`,
      fullName: `${rawName} Admin`,
      role: 'DEPARTMENT_ADMIN',
      passwordHash: deptHash,
      assignedDepartmentIds: [deptId],
      primaryDepartmentId: deptId,
      permissions: { ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS },
      isActive: true,
      createdAt: now,
      createdBy: admin.adminUserId,
    });
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_DEPARTMENT',
    'department',
    `Created department "${rawName}" (${rawCode}, ${faculty} Faculty) with dedicated administrator account.`,
    newDept.id,
    newDept.id
  );
  saveLocalDb(dbObj, 'state');
  return { department: newDept, ...buildPublicAppState(dbObj) };
}

export async function updateDepartmentApi(
  token: string,
  payload: { id: string; name: string; faculty: 'Science' | 'Arts' }
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const nextName = payload.name?.trim() || '';
  const nextFaculty: 'Science' | 'Arts' = payload.faculty === 'Arts' ? 'Arts' : 'Science';
  if (nextName.length < 2 || nextName.length > 60) {
    throw new Error('Department name must be between 2 and 60 characters.');
  }

  const target = dbObj.departments.find((d) => d.id === payload.id);
  if (!target) {
    throw new Error('Department not found.');
  }
  const duplicateName = dbObj.departments.some(
    (d) => d.id !== payload.id && d.name.trim().toLowerCase() === nextName.toLowerCase()
  );
  if (duplicateName) {
    throw new Error('Another department already uses this name.');
  }

  target.name = nextName;
  target.faculty = nextFaculty;
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_DEPARTMENT',
    'department',
    `Updated department "${nextName}" (${nextFaculty} Faculty).`,
    payload.id,
    payload.id
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function deleteDepartmentApi(
  token: string,
  departmentId: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const target = dbObj.departments.find((d) => d.id === departmentId);
  if (!target) {
    throw new Error('Department not found.');
  }
  if (dbObj.departments.length <= 1) {
    throw new Error('At least one department must remain active.');
  }
  const hasLinked =
    dbObj.teachers.some((t) => t.departmentId === departmentId) ||
    dbObj.subjects.some((s) => s.departmentId === departmentId);
  if (hasLinked) {
    throw new Error(
      `Remove or reassign teachers and subjects in ${target.name} before deleting this department.`
    );
  }

  dbObj.departments = dbObj.departments.filter((d) => d.id !== departmentId);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'DELETE_DEPARTMENT',
    'department',
    `Deleted department ID "${departmentId}".`,
    departmentId,
    null
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function addTeacherApi(
  token: string,
  teacher: Omit<Teacher, 'id'>
): Promise<{ teacher: Teacher; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageTeachers');

  if (!teacher?.name?.trim() || !teacher?.employeeCode?.trim()) {
    throw new Error('Teacher name and employee code are required.');
  }

  if (dbObj.departments.length === 0) {
    throw new Error('Please create or import at least one department before adding teachers.');
  }

  const requestedDeptId = teacher.departmentId?.trim() || admin.departmentId;
  const targetDeptId =
    admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar
      ? requestedDeptId && requestedDeptId !== 'all'
        ? requestedDeptId
        : dbObj.departments[0]?.id || ''
      : requestedDeptId;

  if (!dbObj.departments.some((d) => d.id === targetDeptId)) {
    throw new Error('Selected department does not exist.');
  }

  if (!canAccessDepartment(admin, targetDeptId)) {
    throw new Error('You are not authorized to add teachers to this department.');
  }

  const shift = normalizeTeacherShift(teacher.shift);
  const newTeacher: Teacher = {
    id: `tch-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    employeeCode: teacher.employeeCode.trim().replace(/\s+/g, ' ').toUpperCase(),
    name: teacher.name.trim().replace(/\s+/g, ' '),
    email: teacher.email?.trim().toLowerCase() || undefined,
    qualification: teacher.qualification?.trim() || 'MS / MPhil',
    departmentId: targetDeptId,
    shift,
    maxLecturesPerDay: Math.max(
      1,
      Math.min(8, Number(teacher.maxLecturesPerDay) || (shift === 'Both' ? 4 : 3))
    ),
    maxLecturesPerWeek: Math.max(
      2,
      Math.min(30, Number(teacher.maxLecturesPerWeek) || (shift === 'Both' ? 16 : 12))
    ),
    maxCreditHoursPerSemester:
      teacher.maxCreditHoursPerSemester !== undefined
        ? Math.max(3, Math.min(24, Number(teacher.maxCreditHoursPerSemester)))
        : undefined,
    unavailableDays: Array.isArray(teacher.unavailableDays) ? teacher.unavailableDays : [],
    unavailableSlots: Array.isArray(teacher.unavailableSlots)
      ? teacher.unavailableSlots.map(Number).filter((n) => !Number.isNaN(n))
      : [],
    preferredDays: Array.isArray(teacher.preferredDays) ? teacher.preferredDays : [],
    preferredSlots: Array.isArray(teacher.preferredSlots)
      ? teacher.preferredSlots.map(Number).filter((n) => !Number.isNaN(n))
      : [],
    preferenceNotes: teacher.preferenceNotes?.trim() || undefined,
    preferredSubjects: Array.isArray(teacher.preferredSubjects)
      ? Array.from(new Set(teacher.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
      : Array.isArray(teacher.preferredSubjectChoices)
      ? Array.from(new Set(teacher.preferredSubjectChoices.map((s) => String(s).trim()).filter(Boolean)))
      : [],
    preferredSubjectChoices: Array.isArray(teacher.preferredSubjectChoices)
      ? Array.from(new Set(teacher.preferredSubjectChoices.map((s) => String(s).trim()).filter(Boolean))).slice(0, 3)
      : Array.isArray(teacher.preferredSubjects)
      ? Array.from(new Set(teacher.preferredSubjects.map((s) => String(s).trim()).filter(Boolean))).slice(0, 3)
      : [],
  };

  dbObj.teachers.push(newTeacher);
  maybeAutoGenerateTimetableForNewResource(dbObj);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_TEACHER',
    'teacher',
    `Added teacher "${newTeacher.name}" (${newTeacher.employeeCode}) to ${targetDeptId}.`,
    newTeacher.id,
    targetDeptId
  );
  saveLocalDb(dbObj, 'state');
  return { teacher: newTeacher, ...buildPublicAppState(dbObj) };
}

export async function bulkImportTeachersApi(
  token: string,
  rows: Array<{
    employeeCode?: string;
    name: string;
    email?: string;
    qualification?: string;
    department?: string;
    shift?: string;
    maxLecturesPerDay?: number;
    maxLecturesPerWeek?: number;
  }>
): Promise<{ importedCount: number; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageTeachers');

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Provide at least one teacher row to import.');
  }
  if (rows.length > 250) {
    throw new Error('Maximum 250 rows can be imported per batch.');
  }

  const isSuper = admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar;
  const toInsert: Teacher[] = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const name = row?.name?.trim();
    if (!name) continue;

    let deptId = isSuper ? dbObj.departments[0]?.id || 'dept-cs' : admin.departmentId;
    if (row.department?.trim()) {
      const q = row.department.trim().toLowerCase();
      const matched = dbObj.departments.find(
        (d) =>
          d.id.toLowerCase() === q ||
          d.code.toLowerCase() === q ||
          d.name.toLowerCase() === q
      );
      if (matched) {
        deptId = matched.id;
      } else if (!isSuper) {
        throw new Error(
          `CSV row ${idx + 1} references unknown or unauthorized department "${row.department}".`
        );
      }
    }

    if (!canAccessDepartment(admin, deptId)) {
      throw new Error(
        `CSV row ${idx + 1} targets department "${deptId}", which is outside your assigned access.`
      );
    }

    const deptCode = dbObj.departments.find((d) => d.id === deptId)?.code || 'FAC';
    const shift = normalizeTeacherShift(row.shift);
    const seq = dbObj.teachers.length + toInsert.length + 1;
    toInsert.push({
      id: `tch-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
      employeeCode:
        row.employeeCode?.trim().replace(/\s+/g, ' ').toUpperCase() ||
        `TCH-${deptCode}-${String(seq).padStart(2, '0')}`,
      name: name.replace(/\s+/g, ' '),
      email: row.email?.trim().toLowerCase() || undefined,
      qualification: row.qualification?.trim() || 'MS / MPhil',
      departmentId: deptId,
      shift,
      maxLecturesPerDay: Math.max(
        1,
        Math.min(8, Number(row.maxLecturesPerDay) || (shift === 'Both' ? 4 : 3))
      ),
      maxLecturesPerWeek: Math.max(
        2,
        Math.min(30, Number(row.maxLecturesPerWeek) || (shift === 'Both' ? 16 : 12))
      ),
      unavailableDays: [],
      unavailableSlots: [],
      preferredDays: [],
      preferredSlots: [],
      preferredSubjects: [],
    });
  }

  if (toInsert.length === 0) {
    throw new Error('No valid teacher names found in CSV rows.');
  }

  for (const t of toInsert) {
    dbObj.teachers.push(t);
  }
  maybeAutoGenerateTimetableForNewResource(dbObj);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'BULK_IMPORT_TEACHERS',
    'teacher',
    `Bulk imported ${toInsert.length} teacher(s) via CSV.`,
    null,
    isSuper ? null : admin.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return { importedCount: toInsert.length, ...buildPublicAppState(dbObj) };
}

export async function updateTeacherApi(
  token: string,
  teacher: Teacher
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageTeachers');

  const idx = dbObj.teachers.findIndex((t) => t.id === teacher.id);
  if (idx === -1) {
    throw new Error('Teacher not found.');
  }
  const existing = dbObj.teachers[idx];
  if (!canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You are not authorized to edit teachers in another department.');
  }

  const nextDeptId = teacher.departmentId?.trim() || existing.departmentId;
  if (!canAccessDepartment(admin, nextDeptId)) {
    throw new Error('You cannot reassign a teacher to an unauthorized department.');
  }

  const updated: Teacher = {
    ...existing,
    employeeCode: teacher.employeeCode?.trim().replace(/\s+/g, ' ').toUpperCase() || existing.employeeCode,
    name: teacher.name?.trim().replace(/\s+/g, ' ') || existing.name,
    email:
      teacher.email !== undefined
        ? teacher.email.trim().toLowerCase() || undefined
        : existing.email,
    qualification:
      teacher.qualification !== undefined
        ? teacher.qualification.trim() || existing.qualification
        : existing.qualification,
    departmentId: nextDeptId,
    shift: teacher.shift ? normalizeTeacherShift(teacher.shift) : existing.shift,
    maxLecturesPerDay: Math.max(
      1,
      Math.min(8, Number(teacher.maxLecturesPerDay) || existing.maxLecturesPerDay)
    ),
    maxLecturesPerWeek:
      teacher.maxLecturesPerWeek !== undefined
        ? Math.max(2, Math.min(30, Number(teacher.maxLecturesPerWeek) || 12))
        : existing.maxLecturesPerWeek ?? (existing.shift === 'Both' ? 16 : 12),
    maxCreditHoursPerSemester:
      teacher.maxCreditHoursPerSemester !== undefined
        ? Math.max(3, Math.min(24, Number(teacher.maxCreditHoursPerSemester)))
        : existing.maxCreditHoursPerSemester,
    unavailableDays: Array.isArray(teacher.unavailableDays)
      ? teacher.unavailableDays
      : existing.unavailableDays ?? [],
    unavailableSlots: Array.isArray(teacher.unavailableSlots)
      ? teacher.unavailableSlots.map(Number).filter((n) => !Number.isNaN(n))
      : existing.unavailableSlots ?? [],
    preferredDays: Array.isArray(teacher.preferredDays)
      ? teacher.preferredDays
      : existing.preferredDays ?? [],
    preferredSlots: Array.isArray(teacher.preferredSlots)
      ? teacher.preferredSlots.map(Number).filter((n) => !Number.isNaN(n))
      : existing.preferredSlots ?? [],
    preferenceNotes:
      teacher.preferenceNotes !== undefined
        ? teacher.preferenceNotes.trim() || undefined
        : existing.preferenceNotes,
    preferredSubjects: Array.isArray(teacher.preferredSubjects)
      ? Array.from(new Set(teacher.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
      : Array.isArray(teacher.preferredSubjectChoices)
      ? Array.from(new Set(teacher.preferredSubjectChoices.map((s) => String(s).trim()).filter(Boolean)))
      : existing.preferredSubjects ?? [],
    preferredSubjectChoices: Array.isArray(teacher.preferredSubjectChoices)
      ? Array.from(new Set(teacher.preferredSubjectChoices.map((s) => String(s).trim()).filter(Boolean))).slice(0, 3)
      : Array.isArray(teacher.preferredSubjects)
      ? Array.from(new Set(teacher.preferredSubjects.map((s) => String(s).trim()).filter(Boolean))).slice(0, 3)
      : existing.preferredSubjectChoices ?? [],
  };

  dbObj.teachers[idx] = updated;
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_TEACHER',
    'teacher',
    `Updated teacher "${updated.name}" (${updated.employeeCode}).`,
    updated.id,
    updated.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function updateTeacherSelfProfileApi(payload: {
  teacherId: string;
  maxCreditHoursPerSemester?: number;
  unavailableDays?: DayOfWeek[];
  unavailableSlots?: number[];
  preferenceNotes?: string;
}): Promise<{ teacher: Teacher; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const idx = dbObj.teachers.findIndex((t) => t.id === payload.teacherId);
  if (idx === -1) {
    throw new Error('Teacher profile not found.');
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

  const teacherSubIds = dbObj.subjects.filter((s) => s.teacherId === updated.id);
  if (teacherSubIds.length > 0 && dbObj.rooms.length > 0) {
    const publicState = buildPublicAppState(dbObj);
    const regenerated = generateTimetable({
      departments: publicState.state.departments,
      semestersCount: publicState.state.semestersCount,
      teachers: publicState.state.teachers,
      rooms: publicState.state.rooms,
      subjects: publicState.state.subjects,
      timeSlots: publicState.state.dynamicTimeSlots,
      seed: Date.now() % 1000000,
    });
    dbObj.timetable = regenerated.timetable;
    dbObj.unscheduledSubjects = regenerated.verification.unscheduledSubjects || [];
  }

  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');
  return { teacher: updated, ...buildPublicAppState(dbObj) };
}

export async function deleteTeacherApi(
  token: string,
  teacherId: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageTeachers');

  const existing = dbObj.teachers.find((t) => t.id === teacherId);
  if (!existing) {
    throw new Error('Teacher not found.');
  }
  if (!canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You are not authorized to delete teachers from another department.');
  }

  dbObj.teachers = dbObj.teachers.filter((t) => t.id !== teacherId);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'DELETE_TEACHER',
    'teacher',
    `Deleted teacher "${existing.name}" (${existing.employeeCode}).`,
    teacherId,
    existing.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

function maybeAutoGenerateTimetableForNewResource(dbObj: CampusGridDatabase): void {
  if (dbObj.subjects.length === 0 || dbObj.rooms.length === 0) return;
  const hasGapOrEmpty =
    dbObj.timetable.length === 0 || (dbObj.unscheduledSubjects?.length ?? 0) > 0;
  if (!hasGapOrEmpty) return;

  const { timetable, verification } = generateTimetable({
    departments: dbObj.departments.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      faculty: d.faculty,
    })),
    semestersCount: dbObj.settings.semestersCount || SEMESTERS_COUNT,
    teachers: dbObj.teachers.map((t) => ({ ...t, shift: normalizeTeacherShift(t.shift) })),
    rooms: dbObj.rooms.map((r) => ({
      ...r,
      type: (r.type as RoomType) || 'Lecture Hall',
      departmentId: r.departmentId ?? null,
      isOperational: r.isOperational !== false,
    })),
    subjects: dbObj.subjects,
    timeSlots: getEffectiveTimeSlots({ shiftConfig: dbObj.settings.shiftConfig }),
    seed: Date.now() % 1000000,
  });

  dbObj.timetable = timetable;
  dbObj.unscheduledSubjects = verification.unscheduledSubjects || [];
}

function autoScheduleSubjectCohorts(
  dbObj: CampusGridDatabase,
  subjectsToSync: Subject[]
): UnscheduledSubjectWarning[] {
  const cohortKeys = new Set<string>();
  const deptIds = new Set<string>();
  const subjectIds = new Set<string>();

  for (const sub of subjectsToSync) {
    if (!sub) continue;
    subjectIds.add(sub.id);
    const sec = normalizeSectionName(sub.section);
    const assigned = Array.from(
      new Set([sub.departmentId, ...(sub.assignedDepartmentIds || [])])
    );
    for (const dId of assigned) {
      if (!dbObj.departments.some((d) => d.id === dId)) continue;
      deptIds.add(dId);
      cohortKeys.add(`${dId}|${sub.semester}|${sub.shift}|${sec}`);
    }
  }

  if (cohortKeys.size === 0 || deptIds.size === 0) return [];

  const isCohortMatch = (deptId: string, sem: number, shift: ShiftType, sec?: string) =>
    cohortKeys.has(`${deptId}|${sem}|${shift}|${normalizeSectionName(sec)}`);

  const lockedEntries: TimetableEntry[] = dbObj.timetable
    .filter(
      (e) =>
        !subjectIds.has(e.subjectId) &&
        !isCohortMatch(e.departmentId, e.semester, normalizeSubjectShift(e.shift), e.section)
    )
    .map((e) => ({
      ...e,
      shift: normalizeSubjectShift(e.shift),
      day: e.day as DayOfWeek,
    }));

  const scopedDepts: Department[] = dbObj.departments
    .filter((d) => deptIds.has(d.id))
    .map((d) => ({ id: d.id, code: d.code, name: d.name, faculty: d.faculty }));

  const scopedSubjects = dbObj.subjects.filter((s) =>
    Array.from(deptIds).some(
      (dId) =>
        isSubjectAssignedToDepartment(s, dId) &&
        isCohortMatch(dId, s.semester, normalizeSubjectShift(s.shift), s.section)
    )
  );

  const mappedTeachers: Teacher[] = dbObj.teachers.map((t) => ({
    ...t,
    shift: normalizeTeacherShift(t.shift),
  }));
  const mappedRooms: Room[] = dbObj.rooms.map((r) => ({
    ...r,
    type: (r.type as RoomType) || 'Lecture Hall',
    departmentId: r.departmentId ?? null,
    isOperational: r.isOperational !== false,
  }));

  const { timetable, verification } = generateTimetable({
    departments: scopedDepts,
    semestersCount: dbObj.settings.semestersCount || 8,
    teachers: mappedTeachers,
    rooms: mappedRooms,
    subjects: scopedSubjects,
    timeSlots: getEffectiveTimeSlots({ shiftConfig: dbObj.settings.shiftConfig }),
    lockedEntries,
    seed: Date.now() % 1000000,
  });

  dbObj.timetable = timetable;

  const existingOtherWarnings = (dbObj.unscheduledSubjects || []).filter(
    (u) =>
      !subjectIds.has(u.subjectId) &&
      !isCohortMatch(u.departmentId, u.semester, u.shift, u.section)
  );
  const nextWarnings = verification.unscheduledSubjects || [];
  dbObj.unscheduledSubjects = [...existingOtherWarnings, ...nextWarnings];
  return nextWarnings;
}

export async function addSubjectApi(
  token: string,
  subject: Omit<Subject, 'id'>
): Promise<{ subject: Subject; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  if (!subject?.name?.trim() || !subject?.code?.trim()) {
    throw new Error('Subject code and title are required.');
  }

  if (dbObj.departments.length === 0) {
    throw new Error('Please create or import at least one department before adding subjects.');
  }

  const requestedDept = subject.departmentId?.trim() || admin.departmentId;
  const targetDeptId =
    admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar
      ? requestedDept && requestedDept !== 'all'
        ? requestedDept
        : dbObj.departments[0]?.id || ''
      : requestedDept;

  if (!dbObj.departments.some((d) => d.id === targetDeptId)) {
    throw new Error('Selected department does not exist.');
  }

  if (!canAccessDepartment(admin, targetDeptId)) {
    throw new Error('You are not authorized to add subjects to this department.');
  }

  const rawTeacherId = typeof subject.teacherId === 'string' ? subject.teacherId.trim() : '';
  const teacherLookupKey = rawTeacherId.replace(/\s+/g, ' ').toLowerCase();
  const matchedTeacherObj =
    rawTeacherId && rawTeacherId !== '__TBA__'
      ? dbObj.teachers.find(
          (t) =>
            t.id === rawTeacherId ||
            t.id.toLowerCase() === teacherLookupKey ||
            t.employeeCode.trim().replace(/\s+/g, ' ').toLowerCase() === teacherLookupKey ||
            t.name.trim().replace(/\s+/g, ' ').toLowerCase() === teacherLookupKey
        )
      : undefined;
  const normalizedTeacherId =
    rawTeacherId && rawTeacherId !== '__TBA__' ? matchedTeacherObj?.id || '' : '';
  if (rawTeacherId && rawTeacherId !== '__TBA__' && !normalizedTeacherId) {
    throw new Error('Selected teacher does not exist.');
  }

  const resolvedSection = subject.sectionId
    ? dbObj.sections.find((s) => s.id === subject.sectionId)
    : undefined;
  if (subject.sectionId && !resolvedSection) {
    throw new Error('Selected section does not exist.');
  }
  if (resolvedSection && !canAccessDepartment(admin, resolvedSection.departmentId)) {
    throw new Error('Selected section belongs to an unauthorized department.');
  }

  const effectiveClassId = resolvedSection?.classId || subject.classId;
  const resolvedClass = effectiveClassId
    ? dbObj.classes.find((c) => c.id === effectiveClassId)
    : undefined;
  if (effectiveClassId && !resolvedClass) {
    throw new Error('Selected class does not exist.');
  }
  if (resolvedClass && !canAccessDepartment(admin, resolvedClass.departmentId)) {
    throw new Error('Selected class belongs to an unauthorized department.');
  }

  const totalLectures = Math.max(1, Math.min(6, Number(subject.lecturesPerWeek) || 3));
  const parsedAddLabHours =
    subject.labHoursPerWeek !== undefined ? Number(subject.labHoursPerWeek) : undefined;
  const isLab =
    Boolean(subject.isLab) || (parsedAddLabHours !== undefined && parsedAddLabHours > 0);
  const labHoursPerWeek = isLab
    ? Math.max(
        1,
        Math.min(
          totalLectures,
          parsedAddLabHours !== undefined && parsedAddLabHours > 0
            ? parsedAddLabHours
            : totalLectures
        )
      )
    : undefined;

  const deptId = resolvedClass?.departmentId || targetDeptId;
  const requestedSem = subject.semester
    ? Math.max(1, Math.min(12, Number(subject.semester) || 1))
    : resolvedClass?.semester || 1;
  const requestedShift = subject.shift
    ? normalizeSubjectShift(subject.shift)
    : resolvedClass?.shift || 'Morning';
  const classMatchesRequested = Boolean(
    resolvedClass &&
      resolvedClass.departmentId === deptId &&
      resolvedClass.semester === requestedSem &&
      resolvedClass.shift === requestedShift
  );
  const effectiveResolvedClass = classMatchesRequested ? resolvedClass : undefined;
  const effectiveResolvedSection =
    classMatchesRequested && resolvedSection && resolvedSection.classId === resolvedClass?.id
      ? resolvedSection
      : undefined;

  const link = resolveSubjectClassSectionLink(dbObj, {
    departmentId: deptId,
    semester: requestedSem,
    shift: requestedShift,
    section: effectiveResolvedSection?.name || subject.section?.trim() || 'A',
    enrolledStudents:
      Number(subject.enrolledStudents) ||
      effectiveResolvedSection?.enrolledStudents ||
      (isLab ? 32 : 45),
    classId: effectiveResolvedClass?.id,
    sectionId: effectiveResolvedSection?.id,
  });

  const validDeptIds = new Set(dbObj.departments.map((d) => d.id));
  const normalizedAssignedDepts = Array.from(
    new Set([
      deptId,
      ...(Array.isArray(subject.assignedDepartmentIds)
        ? subject.assignedDepartmentIds.filter((id) => validDeptIds.has(id))
        : []),
    ])
  );
  const parentDept = subject.parentDepartmentId?.trim() || deptId;

  const creditInfo = getSubjectCreditBreakdown({
    lecturesPerWeek: totalLectures,
    isLab,
    labHoursPerWeek,
    hecCreditFormat: subject.hecCreditFormat,
    theoryCredits: subject.theoryCredits,
    labCredits: subject.labCredits,
    creditHours: subject.creditHours,
  });

  const newSubject: Subject = {
    id: `sub-${Date.now()}-${randomHex(3)}`,
    code: subject.code.trim().replace(/\s+/g, ' ').toUpperCase(),
    name: subject.name.trim().replace(/\s+/g, ' '),
    departmentId: deptId,
    parentDepartmentId: parentDept,
    assignedDepartmentIds: normalizedAssignedDepts,
    classId: link.classId,
    sectionId: link.sectionId,
    semester: link.semester,
    section: link.section,
    enrolledStudents: Math.max(
      5,
      Math.min(
        250,
        Number(subject.enrolledStudents) || resolvedSection?.enrolledStudents || (isLab ? 32 : 40)
      )
    ),
    shift: link.shift,
    subjectCategory: normalizeSubjectCategory(subject.subjectCategory),
    isLab,
    labHoursPerWeek,
    preferredLabType: isLab ? subject.preferredLabType || 'Lab' : undefined,
    requiredEquipment: isLab ? subject.requiredEquipment?.trim() || undefined : undefined,
    hecCreditFormat: creditInfo.hecCreditFormat,
    theoryCredits: creditInfo.theoryCredits,
    labCredits: creditInfo.labCredits,
    creditHours: creditInfo.creditHours,
    lecturesPerWeek: totalLectures,
    teacherId: normalizedTeacherId,
  };

  dbObj.subjects.push(newSubject);
  autoScheduleSubjectCohorts(dbObj, [newSubject]);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_SUBJECT',
    'subject',
    `Added & scheduled subject "${newSubject.code} ${newSubject.name}" to ${newSubject.departmentId}.`,
    newSubject.id,
    newSubject.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return { subject: newSubject, ...buildPublicAppState(dbObj) };
}

export async function bulkImportSubjectsApi(
  token: string,
  rows: Array<{
    code: string;
    name: string;
    department?: string;
    semester?: number;
    section?: string;
    shift?: string;
    enrolledStudents?: number;
    lecturesPerWeek?: number;
    isLab?: boolean;
    labHoursPerWeek?: number;
    subjectCategory?: SubjectCategory;
    category?: string;
    teacherNameOrCode?: string;
  }>
): Promise<{ importedCount: number; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Provide at least one subject row to import.');
  }
  if (rows.length > 250) {
    throw new Error('Maximum 250 rows can be imported per batch.');
  }

  const isSuper = admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar;
  const toInsert: Subject[] = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const code = row?.code?.trim();
    const name = row?.name?.trim();
    if (!code || !name) continue;

    let deptId = isSuper ? dbObj.departments[0]?.id || 'dept-cs' : admin.departmentId;
    if (row.department?.trim()) {
      const q = row.department.trim().toLowerCase();
      const matchedDept = dbObj.departments.find(
        (d) =>
          d.id.toLowerCase() === q ||
          d.code.toLowerCase() === q ||
          d.name.toLowerCase() === q
      );
      if (matchedDept) {
        deptId = matchedDept.id;
      } else if (!isSuper) {
        throw new Error(
          `CSV row ${idx + 1} references unknown or unauthorized department "${row.department}".`
        );
      }
    }

    if (!canAccessDepartment(admin, deptId)) {
      throw new Error(
        `CSV row ${idx + 1} targets department "${deptId}", which is outside your assigned access.`
      );
    }

    const deptTeachers = dbObj.teachers.filter((t) => t.departmentId === deptId);
    const teacherQ = (row.teacherNameOrCode || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const matchedTeacher =
      (teacherQ && teacherQ !== 'tba' && teacherQ !== 'unassigned'
        ? deptTeachers.find(
            (t) =>
              t.id.toLowerCase() === teacherQ ||
              t.employeeCode.trim().replace(/\s+/g, ' ').toLowerCase() === teacherQ ||
              t.name.trim().replace(/\s+/g, ' ').toLowerCase() === teacherQ
          ) ||
          dbObj.teachers.find(
            (t) =>
              t.id.toLowerCase() === teacherQ ||
              t.employeeCode.trim().replace(/\s+/g, ' ').toLowerCase() === teacherQ ||
              t.name.trim().replace(/\s+/g, ' ').toLowerCase() === teacherQ
          ) ||
          deptTeachers.find((t) => t.name.trim().toLowerCase().includes(teacherQ)) ||
          dbObj.teachers.find((t) => t.name.trim().toLowerCase().includes(teacherQ))
        : undefined) ||
      deptTeachers[0] ||
      undefined;

    const lecturesPerWeek = Math.max(1, Math.min(6, Number(row.lecturesPerWeek) || 3));
    const parsedLabHours =
      row.labHoursPerWeek !== undefined ? Number(row.labHoursPerWeek) : undefined;
    const isLab = Boolean(row.isLab) || (parsedLabHours !== undefined && parsedLabHours > 0);
    const labHoursPerWeek = isLab
      ? Math.max(
          1,
          Math.min(
            lecturesPerWeek,
            parsedLabHours && parsedLabHours > 0 ? parsedLabHours : lecturesPerWeek
          )
        )
      : undefined;

    const shift = normalizeSubjectShift(row.shift);
    const semester = Math.max(1, Math.min(12, Number(row.semester) || 1));
    const section = (row.section?.trim() || 'A').toUpperCase();
    const enrolledStudents = Math.max(
      5,
      Math.min(250, Number(row.enrolledStudents) || (isLab ? 32 : 45))
    );

    const link = resolveSubjectClassSectionLink(dbObj, {
      departmentId: deptId,
      semester,
      shift,
      section,
      enrolledStudents,
    });

    const creditInfo = getSubjectCreditBreakdown({
      lecturesPerWeek,
      isLab,
      labHoursPerWeek,
      hecCreditFormat: (row as { hecCreditFormat?: string }).hecCreditFormat,
      theoryCredits: (row as { theoryCredits?: number }).theoryCredits,
      labCredits: (row as { labCredits?: number }).labCredits,
      creditHours: (row as { creditHours?: number }).creditHours,
    });

    toInsert.push({
      id: `sub-${Date.now()}-${idx}-${randomHex(3)}`,
      code: code.replace(/\s+/g, ' ').toUpperCase(),
      name: name.replace(/\s+/g, ' '),
      departmentId: deptId,
      parentDepartmentId: (row as { parentDepartmentId?: string }).parentDepartmentId?.trim() || deptId,
      assignedDepartmentIds: [deptId],
      classId: link.classId,
      sectionId: link.sectionId,
      semester: link.semester,
      section: link.section,
      enrolledStudents,
      shift: link.shift,
      subjectCategory: normalizeSubjectCategory(row.subjectCategory ?? row.category),
      isLab,
      labHoursPerWeek,
      preferredLabType: isLab ? 'Lab' : undefined,
      hecCreditFormat: creditInfo.hecCreditFormat,
      theoryCredits: creditInfo.theoryCredits,
      labCredits: creditInfo.labCredits,
      creditHours: creditInfo.creditHours,
      lecturesPerWeek,
      teacherId: matchedTeacher?.id || '',
    });
  }

  if (toInsert.length === 0) {
    throw new Error('No valid subject rows (Code + Title) found to import.');
  }

  for (const s of toInsert) {
    dbObj.subjects.push(s);
  }
  autoScheduleSubjectCohorts(dbObj, toInsert);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'BULK_IMPORT_SUBJECTS',
    'subject',
    `Bulk imported ${toInsert.length} subject(s) via CSV.`,
    null,
    isSuper ? null : admin.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return { importedCount: toInsert.length, ...buildPublicAppState(dbObj) };
}

export async function updateSubjectApi(
  token: string,
  subject: Subject
): Promise<{ subject: Subject; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const idx = dbObj.subjects.findIndex((s) => s.id === subject.id);
  if (idx === -1) {
    throw new Error('Subject not found.');
  }
  const existing = dbObj.subjects[idx];
  if (!canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You are not authorized to modify subjects belonging to another department.');
  }

  const nextDeptId = subject.departmentId?.trim() || existing.departmentId;
  if (!canAccessDepartment(admin, nextDeptId)) {
    throw new Error('You cannot move a subject into an unauthorized department.');
  }

  const resolvedSection = subject.sectionId
    ? dbObj.sections.find((s) => s.id === subject.sectionId)
    : undefined;
  if (subject.sectionId && !resolvedSection) {
    throw new Error('Selected section does not exist.');
  }
  if (resolvedSection && !canAccessDepartment(admin, resolvedSection.departmentId)) {
    throw new Error('Selected section belongs to an unauthorized department.');
  }

  const requestedClassId = resolvedSection?.classId || subject.classId;
  const resolvedClass = requestedClassId
    ? dbObj.classes.find((c) => c.id === requestedClassId)
    : undefined;
  if (requestedClassId && !resolvedClass) {
    throw new Error('Selected class does not exist.');
  }
  if (resolvedClass && !canAccessDepartment(admin, resolvedClass.departmentId)) {
    throw new Error('Selected class belongs to an unauthorized department.');
  }

  const rawNextTeacher =
    subject.teacherId === undefined ? existing.teacherId : subject.teacherId.trim();
  const nextTeacherLookup = rawNextTeacher.replace(/\s+/g, ' ').toLowerCase();
  const resolvedNextTeacher =
    rawNextTeacher && rawNextTeacher !== '__TBA__'
      ? dbObj.teachers.find(
          (t) =>
            t.id === rawNextTeacher ||
            t.id.toLowerCase() === nextTeacherLookup ||
            t.employeeCode.trim().replace(/\s+/g, ' ').toLowerCase() === nextTeacherLookup ||
            t.name.trim().replace(/\s+/g, ' ').toLowerCase() === nextTeacherLookup
        )
      : undefined;
  const nextTeacherId =
    rawNextTeacher && rawNextTeacher !== '__TBA__' ? resolvedNextTeacher?.id || '' : '';
  if (rawNextTeacher && rawNextTeacher !== '__TBA__' && !nextTeacherId) {
    throw new Error('Selected teacher does not exist.');
  }

  const nextLectures = subject.lecturesPerWeek
    ? Math.max(1, Math.min(6, Number(subject.lecturesPerWeek)))
    : existing.lecturesPerWeek;
  const nextIsLab =
    typeof subject.isLab === 'boolean'
      ? subject.isLab
      : subject.labHoursPerWeek !== undefined && Number(subject.labHoursPerWeek) > 0
      ? true
      : existing.isLab;
  const nextLabHours = nextIsLab
    ? Math.max(
        1,
        Math.min(
          nextLectures,
          subject.labHoursPerWeek !== undefined
            ? Number(subject.labHoursPerWeek)
            : existing.labHoursPerWeek ?? nextLectures
        )
      )
    : undefined;

  const finalDeptId = nextDeptId || resolvedClass?.departmentId || existing.departmentId;
  const requestedSem = subject.semester
    ? Math.max(1, Math.min(12, Number(subject.semester)))
    : resolvedClass?.semester || existing.semester;
  const requestedShift = subject.shift
    ? normalizeSubjectShift(subject.shift)
    : resolvedClass?.shift || existing.shift;
  const classMatchesRequested = Boolean(
    resolvedClass &&
      resolvedClass.departmentId === finalDeptId &&
      resolvedClass.semester === requestedSem &&
      resolvedClass.shift === requestedShift
  );
  const effectiveResolvedClass = classMatchesRequested ? resolvedClass : undefined;
  const effectiveResolvedSection =
    classMatchesRequested && resolvedSection && resolvedSection.classId === resolvedClass?.id
      ? resolvedSection
      : undefined;

  const link = resolveSubjectClassSectionLink(dbObj, {
    departmentId: finalDeptId,
    semester: requestedSem,
    shift: requestedShift,
    section: effectiveResolvedSection?.name || subject.section?.trim() || existing.section || 'A',
    enrolledStudents:
      subject.enrolledStudents !== undefined
        ? Math.max(5, Math.min(250, Number(subject.enrolledStudents) || 45))
        : existing.enrolledStudents ?? (nextIsLab ? 32 : 45),
    classId: effectiveResolvedClass?.id,
    sectionId: effectiveResolvedSection?.id,
  });

  const validDeptSet = new Set(dbObj.departments.map((d) => d.id));
  const preservedExternalDepts = (existing.assignedDepartmentIds || []).filter(
    (id) => validDeptSet.has(id) && !canAccessDepartment(admin, id)
  );
  const updatedAssignedDepts =
    subject.assignedDepartmentIds !== undefined
      ? Array.from(
          new Set([
            finalDeptId,
            ...preservedExternalDepts,
            ...subject.assignedDepartmentIds.filter((id) => validDeptSet.has(id)),
          ])
        )
      : Array.from(new Set([finalDeptId, ...(existing.assignedDepartmentIds || [])]));

  const creditInfo = getSubjectCreditBreakdown({
    lecturesPerWeek: nextLectures,
    isLab: nextIsLab,
    labHoursPerWeek: nextLabHours,
    hecCreditFormat: subject.hecCreditFormat ?? existing.hecCreditFormat,
    theoryCredits: subject.theoryCredits ?? existing.theoryCredits,
    labCredits: subject.labCredits ?? existing.labCredits,
    creditHours: subject.creditHours ?? existing.creditHours,
  });

  const updated: Subject = {
    ...existing,
    code: subject.code?.trim().replace(/\s+/g, ' ').toUpperCase() || existing.code,
    name: subject.name?.trim().replace(/\s+/g, ' ') || existing.name,
    departmentId: finalDeptId,
    parentDepartmentId:
      subject.parentDepartmentId !== undefined
        ? subject.parentDepartmentId.trim() || finalDeptId
        : existing.parentDepartmentId || finalDeptId,
    assignedDepartmentIds: updatedAssignedDepts,
    classId: link.classId,
    sectionId: link.sectionId,
    semester: link.semester,
    section: link.section,
    enrolledStudents:
      subject.enrolledStudents !== undefined
        ? Math.max(5, Math.min(250, Number(subject.enrolledStudents) || 40))
        : existing.enrolledStudents ?? 40,
    shift: link.shift,
    subjectCategory:
      subject.subjectCategory !== undefined
        ? normalizeSubjectCategory(subject.subjectCategory)
        : existing.subjectCategory || 'Core',
    isLab: nextIsLab,
    labHoursPerWeek: nextLabHours,
    preferredLabType: nextIsLab
      ? subject.preferredLabType || existing.preferredLabType || 'Lab'
      : undefined,
    requiredEquipment: nextIsLab
      ? subject.requiredEquipment !== undefined
        ? subject.requiredEquipment.trim() || undefined
        : existing.requiredEquipment || undefined
      : undefined,
    hecCreditFormat: creditInfo.hecCreditFormat,
    theoryCredits: creditInfo.theoryCredits,
    labCredits: creditInfo.labCredits,
    creditHours: creditInfo.creditHours,
    lecturesPerWeek: nextLectures,
    teacherId: nextTeacherId,
  };

  dbObj.subjects[idx] = updated;

  const currentScheduledCount = dbObj.timetable.filter((e) => e.subjectId === updated.id).length;
  const cohortOrStructureChanged =
    existing.departmentId !== updated.departmentId ||
    existing.semester !== updated.semester ||
    existing.shift !== updated.shift ||
    (existing.section || 'A') !== (updated.section || 'A') ||
    existing.lecturesPerWeek !== updated.lecturesPerWeek ||
    existing.isLab !== updated.isLab ||
    existing.labHoursPerWeek !== updated.labHoursPerWeek ||
    existing.teacherId !== updated.teacherId ||
    JSON.stringify(existing.assignedDepartmentIds || []) !==
      JSON.stringify(updated.assignedDepartmentIds || []) ||
    currentScheduledCount === 0;

  if (cohortOrStructureChanged) {
    autoScheduleSubjectCohorts(dbObj, [existing, updated]);
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_SUBJECT',
    'subject',
    `Updated subject "${updated.code} ${updated.name}".`,
    updated.id,
    updated.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return { subject: updated, ...buildPublicAppState(dbObj) };
}

export async function linkCrossDepartmentSubjectApi(
  token: string,
  payload: {
    sourceSubjectId: string;
    targetDepartmentId: string;
    semester: number;
    shift: ShiftType;
    section?: string;
    classId?: string;
    sectionId?: string;
    teacherId?: string;
    customCode?: string;
  }
): Promise<{ subject: Subject; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const source = dbObj.subjects.find((s) => s.id === payload.sourceSubjectId);
  if (!source) {
    throw new Error('Source subject not found.');
  }

  const targetDeptId = payload.targetDepartmentId?.trim() || admin.departmentId;
  if (!dbObj.departments.some((d) => d.id === targetDeptId)) {
    throw new Error('Selected target department does not exist.');
  }
  if (!canAccessDepartment(admin, targetDeptId)) {
    throw new Error('You can only link courses into your authorized department(s).');
  }

  const resolvedTeacherId =
    payload.teacherId !== undefined
      ? payload.teacherId.trim() === '__TBA__'
        ? ''
        : payload.teacherId.trim()
      : source.teacherId;
  if (resolvedTeacherId && !dbObj.teachers.some((t) => t.id === resolvedTeacherId)) {
    throw new Error('Selected teacher does not exist.');
  }

  const link = resolveSubjectClassSectionLink(dbObj, {
    departmentId: targetDeptId,
    semester: Math.max(1, Math.min(12, Number(payload.semester) || source.semester)),
    shift: normalizeSubjectShift(payload.shift || source.shift),
    section: payload.section?.trim() || 'A',
    enrolledStudents: source.enrolledStudents ?? (source.isLab ? 36 : 42),
    classId: payload.classId,
    sectionId: payload.sectionId,
  });

  const targetDeptCode =
    dbObj.departments.find((d) => d.id === targetDeptId)?.code || targetDeptId.toUpperCase();
  const baseCode = payload.customCode?.trim() || source.code;
  const normalizedCode =
    source.departmentId === targetDeptId
      ? baseCode
      : baseCode.startsWith(`${targetDeptCode}-`)
      ? baseCode
      : `${targetDeptCode}-${baseCode}`;

  const parentDept = source.parentDepartmentId || source.departmentId;
  const linkedSubject: Subject = {
    id: `sub-${Date.now()}-${randomHex(3)}`,
    code: normalizedCode,
    name: source.name,
    departmentId: targetDeptId,
    parentDepartmentId: parentDept,
    assignedDepartmentIds: [targetDeptId],
    classId: link.classId,
    sectionId: link.sectionId,
    semester: link.semester,
    section: link.section,
    enrolledStudents: source.enrolledStudents ?? (source.isLab ? 36 : 42),
    shift: link.shift,
    subjectCategory: source.subjectCategory || 'Interdisciplinary',
    isLab: Boolean(source.isLab),
    labHoursPerWeek: source.isLab ? source.labHoursPerWeek ?? source.lecturesPerWeek : undefined,
    preferredLabType: source.isLab ? source.preferredLabType || 'Lab' : undefined,
    requiredEquipment: source.requiredEquipment,
    lecturesPerWeek: source.lecturesPerWeek,
    teacherId: resolvedTeacherId,
  };

  dbObj.subjects.push(linkedSubject);
  autoScheduleSubjectCohorts(dbObj, [linkedSubject]);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'LINK_CROSS_DEPT_SUBJECT',
    'subject',
    `Linked & scheduled "${linkedSubject.code} ${linkedSubject.name}" (Offered by: ${parentDept}) into ${targetDeptCode} Sem ${link.semester} (${link.shift}).`,
    linkedSubject.id,
    targetDeptId
  );
  saveLocalDb(dbObj, 'state');
  return { subject: linkedSubject, ...buildPublicAppState(dbObj) };
}

export async function reassignSubjectTeacherApi(
  token: string,
  subjectId: string,
  payload: {
    newTeacherId: string;
    reason?: string;
    autoResolveClashes?: boolean;
  }
): Promise<{
  version: number;
  state: AppState;
  updatedEntriesCount: number;
  rescheduledCount: number;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);

  const canReassign =
    admin.rbacRole === 'SUPER_ADMIN' ||
    admin.isRegistrar ||
    admin.permissions.manageSubjects ||
    admin.permissions.manageTeachers ||
    admin.permissions.manageSubstitutes;
  if (!canReassign) {
    throw new Error(
      'Your administrator account does not have permission to reassign class teachers.'
    );
  }

  const newTeacherId = payload?.newTeacherId?.trim() || '';
  const reason = payload?.reason?.trim() || 'Department Admin manual teacher reassignment';
  const autoResolveClashes = Boolean(payload?.autoResolveClashes);

  if (!newTeacherId) {
    throw new Error('Please select a replacement teacher.');
  }

  const subject = dbObj.subjects.find((s) => s.id === subjectId);
  if (!subject) {
    throw new Error('Target class / subject not found.');
  }
  if (!canAccessDepartment(admin, subject.departmentId)) {
    throw new Error('You can only change teachers for classes in your authorized department(s).');
  }

  const newTeacher = dbObj.teachers.find((t) => t.id === newTeacherId);
  if (!newTeacher) {
    throw new Error('Selected replacement teacher does not exist.');
  }
  if (subject.teacherId === newTeacher.id) {
    throw new Error(`${newTeacher.name} is already assigned to ${subject.code} (${subject.name}).`);
  }

  const previousTeacher = dbObj.teachers.find((t) => t.id === subject.teacherId);
  const publicSnapshot = buildPublicAppState(dbObj);
  const effectiveSlots = getEffectiveTimeSlots(publicSnapshot.state);
  const slotLabelMap = new Map(effectiveSlots.map((s) => [s.index, s.label]));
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
      shiftVal,
      effectiveSlots
    );

    if (hasTeacherSlotClash || !isAvailable) {
      const timeLabel = slotLabelMap.get(entry.slotIndex) || `Slot ${entry.slotIndex + 1}`;
      if (!autoResolveClashes) {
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
        timeSlots: effectiveSlots,
        limit: 1,
      });

      if (suggestions.length === 0) {
        throw new Error(
          `Could not auto-reschedule ${subject.code} on ${entry.day} (${timeLabel}) for ${newTeacher.name} without exceeding limits. Please choose another teacher or adjust slots manually.`
        );
      }

      entry.day = suggestions[0].day;
      entry.slotIndex = suggestions[0].slotIndex;
      entry.roomId = suggestions[0].roomId;
      rescheduledCount++;
    }
  }

  if (conflictDetails.length > 0) {
    throw new Error(
      `${newTeacher.name} has schedule conflict(s): ${conflictDetails.join('; ')}. Enable auto-reschedule or choose another teacher.`
    );
  }

  subject.teacherId = newTeacher.id;
  dbObj.timetable = workingTimetable;
  bumpVersion(dbObj);

  const prevName = previousTeacher?.name || 'Previous Teacher';
  const extraTeachers = [newTeacher.id];
  if (previousTeacher?.id) extraTeachers.push(previousTeacher.id);

  appendAuditLog(
    dbObj,
    admin,
    'REASSIGN_CLASS_TEACHER',
    'subject',
    `Changed teacher for ${subject.code} ${subject.name} (Sem ${subject.semester} Sec ${subject.section || 'A'}) from ${prevName} to ${newTeacher.name}. Reason: ${reason}${
      rescheduledCount > 0 ? ` (${rescheduledCount} conflicting slot(s) auto-rescheduled)` : ''
    }`,
    subject.id,
    subject.departmentId
  );

  const reassignMsg = `TEACHER UPDATED: ${subject.code} ${subject.name} (Sem ${subject.semester} Sec ${subject.section || 'A'}) reassigned from ${prevName} to ${newTeacher.name}.`;
  dbObj.mobileAlerts = [
    {
      id: `mba-rt-${Date.now()}`,
      title: `Teacher Updated · ${subject.code}`,
      message: reassignMsg,
      category: 'schedule_change' as const,
      departmentId: subject.departmentId,
      semester: subject.semester,
      section: subject.section || 'A',
      targetRole: 'All' as const,
      whatsappText: reassignMsg,
      createdBy: admin.fullName,
      createdAt: new Date().toISOString(),
    },
    ...(dbObj.mobileAlerts || []),
  ].slice(0, 200);

  recordOutboxAlerts(dbObj, {
    roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER', 'STUDENT'],
    departmentId: subject.departmentId,
    extraTeacherIds: extraTeachers,
    eventType: 'REASSIGN_CLASS_TEACHER',
    subject: `[CampusGrid] Class Teacher Updated: ${subject.code} (Sem ${subject.semester} Sec ${subject.section || 'A'})`,
    message: `${admin.fullName} reassigned ${subject.code} ${subject.name} (Semester ${subject.semester}, Section ${subject.section || 'A'}, ${subject.shift} Shift) from ${prevName} to ${newTeacher.name}. Reason: ${reason}.`,
    actorName: admin.fullName,
  });

  saveLocalDb(dbObj, 'state');
  return {
    ...buildPublicAppState(dbObj),
    updatedEntriesCount: targetEntries.length,
    rescheduledCount,
  };
}

export async function deleteSubjectApi(
  token: string,
  subjectId: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubjects');

  const existing = dbObj.subjects.find((s) => s.id === subjectId);
  if (!existing) {
    throw new Error('Subject not found.');
  }
  if (!canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You are not authorized to delete subjects from another department.');
  }

  dbObj.subjects = dbObj.subjects.filter((s) => s.id !== subjectId);
  dbObj.timetable = dbObj.timetable.filter((e) => e.subjectId !== subjectId);
  dbObj.unscheduledSubjects = (dbObj.unscheduledSubjects || []).filter(
    (u) => u.subjectId !== subjectId
  );
  autoScheduleSubjectCohorts(dbObj, [existing]);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'DELETE_SUBJECT',
    'subject',
    `Deleted subject "${existing.code} ${existing.name}".`,
    subjectId,
    existing.departmentId
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function addRoomApi(
  token: string,
  room: Omit<Room, 'id'>
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageRooms');

  if (!room?.code?.trim() || !room?.name?.trim()) {
    throw new Error('Room code and name are required.');
  }

  let targetDeptId: string | null = null;
  const rawRoomDept = typeof room.departmentId === 'string' ? room.departmentId.trim() : '';
  const isSharedRoomMarker =
    !rawRoomDept || ['shared', 'all', 'none', 'university'].includes(rawRoomDept.toLowerCase());
  if (admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar) {
    targetDeptId = isSharedRoomMarker ? null : rawRoomDept;
  } else {
    const requestedDept = isSharedRoomMarker ? admin.departmentId : rawRoomDept;
    if (!canAccessDepartment(admin, requestedDept)) {
      throw new Error(
        'Department Admins can only create rooms or laboratories assigned to their own department.'
      );
    }
    targetDeptId = requestedDept;
  }

  const newRoom: Room = {
    id: `room-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    code: room.code.trim().replace(/\s+/g, ' ').toUpperCase(),
    name: room.name.trim().replace(/\s+/g, ' '),
    type: room.type || 'Lecture Hall',
    capacity: Math.max(10, Number(room.capacity) || 40),
    building: room.building?.trim().replace(/\s+/g, ' ') || 'Academic Block A',
    floor: room.floor?.trim() || inferDefaultRoomFloor(room),
    departmentId: targetDeptId,
    equipment: Array.isArray(room.equipment) ? room.equipment : [],
    unavailableDays: Array.isArray(room.unavailableDays) ? room.unavailableDays : [],
    isOperational: typeof room.isOperational === 'boolean' ? room.isOperational : true,
  };

  dbObj.rooms.push(newRoom);
  maybeAutoGenerateTimetableForNewResource(dbObj);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_ROOM',
    'room',
    `Added room/lab "${newRoom.code} ${newRoom.name}" (${targetDeptId || 'University Shared'}).`,
    newRoom.id,
    targetDeptId
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function updateRoomApi(
  token: string,
  room: Room
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageRooms');

  const idx = dbObj.rooms.findIndex((r) => r.id === room.id);
  if (idx === -1) {
    throw new Error('Room not found.');
  }
  const existing = dbObj.rooms[idx];

  const isSuper = admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar;
  if (!isSuper && (!existing.departmentId || !canAccessDepartment(admin, existing.departmentId))) {
    throw new Error(
      'Shared university rooms and other departments’ laboratories can only be edited by the Super Admin.'
    );
  }

  let nextDeptId = existing.departmentId ?? null;
  if (isSuper && room.departmentId !== undefined) {
    const rawUpdateDept = typeof room.departmentId === 'string' ? room.departmentId.trim() : '';
    nextDeptId =
      rawUpdateDept && !['shared', 'all', 'none', 'university'].includes(rawUpdateDept.toLowerCase())
        ? rawUpdateDept
        : null;
  } else if (room.departmentId && !canAccessDepartment(admin, room.departmentId)) {
    throw new Error('You cannot reassign this room to an unauthorized department.');
  }

  const updated: Room = {
    ...existing,
    code: room.code?.trim().replace(/\s+/g, ' ').toUpperCase() || existing.code,
    name: room.name?.trim().replace(/\s+/g, ' ') || existing.name,
    type: room.type || existing.type,
    capacity: room.capacity ? Math.max(10, Number(room.capacity)) : existing.capacity,
    building: room.building?.trim().replace(/\s+/g, ' ') || existing.building,
    floor: room.floor?.trim() || existing.floor || inferDefaultRoomFloor(existing),
    departmentId: nextDeptId,
    equipment: Array.isArray(room.equipment) ? room.equipment : existing.equipment ?? [],
    unavailableDays: Array.isArray(room.unavailableDays)
      ? room.unavailableDays
      : existing.unavailableDays ?? [],
    isOperational:
      typeof room.isOperational === 'boolean'
        ? room.isOperational
        : existing.isOperational ?? true,
  };

  dbObj.rooms[idx] = updated;
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_ROOM',
    'room',
    `Updated room/lab "${updated.code} ${updated.name}".`,
    updated.id,
    updated.departmentId || null
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function deleteRoomApi(
  token: string,
  roomId: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageRooms');

  const existing = dbObj.rooms.find((r) => r.id === roomId);
  if (!existing) {
    throw new Error('Room not found.');
  }
  const isSuper = admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar;
  if (!isSuper && (!existing.departmentId || !canAccessDepartment(admin, existing.departmentId))) {
    throw new Error(
      'Shared university rooms and other departments’ laboratories can only be removed by the Super Admin.'
    );
  }

  dbObj.rooms = dbObj.rooms.filter((r) => r.id !== roomId);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'DELETE_ROOM',
    'room',
    `Deleted room/lab "${existing.code} ${existing.name}".`,
    roomId,
    existing.departmentId || null
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function markAbsentApi(
  token: string,
  payload: { teacherId: string; date: string; day: DayOfWeek; reason: string }
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubstitutes');

  const teacher = dbObj.teachers.find((t) => t.id === payload.teacherId);
  if (!teacher) {
    throw new Error('Teacher not found.');
  }
  if (!canAccessDepartment(admin, teacher.departmentId)) {
    throw new Error('You can only mark teachers absent within your authorized department(s).');
  }
  if (!payload.date || !payload.day) {
    throw new Error('Date and day are required.');
  }

  const record: AbsentRecord = {
    id: `abs-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    teacherId: teacher.id,
    date: payload.date,
    day: payload.day,
    reason: payload.reason?.trim() || 'Leave / Absent',
    createdAt: new Date().toISOString(),
  };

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
  appendAuditLog(
    dbObj,
    admin,
    'MARK_TEACHER_ABSENT',
    'substitute',
    `Marked ${teacher.name} absent on ${record.date} (${record.day}) — ${record.reason}.`,
    record.id,
    teacher.departmentId
  );

  recordOutboxAlerts(dbObj, {
    roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'],
    departmentId: teacher.departmentId,
    teacherId: teacher.id,
    eventType: 'MARK_TEACHER_ABSENT',
    subject: `[CampusGrid] Faculty Absence Notice: ${teacher.name} (${record.day})`,
    message: `${teacher.name} (${teacher.employeeCode}) has been logged absent for ${record.day}, ${record.date} (${record.reason}). Please review substitute coverage in Substitute Finder.`,
    actorName: admin.fullName,
  });

  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function removeAbsentApi(
  token: string,
  recordId: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubstitutes');

  const record = dbObj.absentRecords.find((r) => r.id === recordId);
  if (!record) {
    throw new Error('Absent record not found.');
  }
  const teacher = dbObj.teachers.find((t) => t.id === record.teacherId);
  if (teacher && !canAccessDepartment(admin, teacher.departmentId)) {
    throw new Error('You can only remove absent records belonging to your authorized department(s).');
  }

  dbObj.absentRecords = dbObj.absentRecords.filter((r) => r.id !== recordId);
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'REMOVE_ABSENT_RECORD',
    'substitute',
    `Cleared absent record for ${teacher?.name || record.teacherId} on ${record.date}.`,
    recordId,
    teacher?.departmentId || null
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function assignSubstituteApi(
  token: string,
  entryId: string,
  substituteTeacherId: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'manageSubstitutes');

  const entry = dbObj.timetable.find((e) => e.id === entryId);
  if (!entry) {
    throw new Error('Timetable entry not found.');
  }
  if (!canAccessDepartment(admin, entry.departmentId)) {
    throw new Error('You can only assign substitutes for classes in your authorized department(s).');
  }

  const subTeacher = dbObj.teachers.find((t) => t.id === substituteTeacherId);
  if (!subTeacher || subTeacher.departmentId !== entry.departmentId) {
    throw new Error('Substitute teacher must belong to the same department.');
  }

  const originalTeacherId = entry.originalTeacherId ?? entry.teacherId;
  const originalTeacher = dbObj.teachers.find((t) => t.id === originalTeacherId);
  const subject = dbObj.subjects.find((s) => s.id === entry.subjectId);

  entry.originalTeacherId = originalTeacherId;
  entry.teacherId = substituteTeacherId;
  entry.isSubstitute = true;

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'ASSIGN_SUBSTITUTE',
    'substitute',
    `Assigned substitute ${subTeacher.name} for entry ${entry.id} (${entry.day} slot ${entry.slotIndex}).`,
    entry.id,
    entry.departmentId
  );

  recordOutboxAlerts(dbObj, {
    roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'],
    departmentId: entry.departmentId,
    extraTeacherIds: [subTeacher.id, originalTeacherId],
    eventType: 'ASSIGN_SUBSTITUTE',
    subject: `[CampusGrid] Substitute Assigned: ${subject?.code || 'Class'} on ${entry.day}`,
    message: `${subTeacher.name} has been assigned as substitute for ${subject?.code || ''} ${subject?.name || ''} (Sem ${entry.semester} Sec ${entry.section || 'A'}) on ${entry.day}, Slot #${entry.slotIndex + 1}, covering for ${originalTeacher?.name || 'faculty'}.`,
    actorName: admin.fullName,
  });

  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function moveTimetableEntryApi(
  token: string,
  payload: { entryId: string; day: DayOfWeek; slotIndex: number; roomId: string }
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'rescheduleTimetable');

  const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
  if (!entry) {
    throw new Error('Timetable entry not found.');
  }
  if (!canAccessDepartment(admin, entry.departmentId)) {
    throw new Error('You can only reschedule classes belonging to your authorized department(s).');
  }
  if (!payload.day || payload.slotIndex === undefined || !payload.roomId) {
    throw new Error('Target day, slotIndex, and roomId are required.');
  }

  const room = dbObj.rooms.find((r) => r.id === payload.roomId);
  if (!room) {
    throw new Error('Target room or laboratory does not exist.');
  }

  entry.day = payload.day;
  entry.slotIndex = Number(payload.slotIndex);
  entry.roomId = payload.roomId;

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'RESCHEDULE_CLASS',
    'timetable',
    `Rescheduled class ${entry.id} to ${payload.day} slot ${payload.slotIndex} in ${room.code}.`,
    entry.id,
    entry.departmentId
  );
  const subAssigned = dbObj.subjects.find((s) => s.id === entry.subjectId);
  const slotLabelMove =
    getEffectiveTimeSlots(buildPublicAppState(dbObj).state).find((s) => s.index === Number(payload.slotIndex))
      ?.label || `Slot #${Number(payload.slotIndex) + 1}`;
  const moveMsg = `CLASS MOVED: ${subAssigned?.code || 'Lecture'} (Sem ${entry.semester} Sec ${entry.section || 'A'}) rescheduled to ${payload.day} (${slotLabelMove}) in ${room.code}.`;
  dbObj.mobileAlerts = [
    {
      id: `mba-mov-${Date.now()}`,
      title: `Class Rescheduled · ${subAssigned?.code || 'Timetable'}`,
      message: moveMsg,
      category: 'schedule_change' as const,
      departmentId: entry.departmentId,
      semester: entry.semester,
      section: entry.section || 'A',
      targetRole: 'All' as const,
      whatsappText: moveMsg,
      createdBy: admin.fullName,
      createdAt: new Date().toISOString(),
    },
    ...(dbObj.mobileAlerts || []),
  ].slice(0, 200);

  recordOutboxAlerts(dbObj, {
    roles: ['DEPARTMENT_ADMIN', 'TEACHER', 'STUDENT'],
    departmentId: entry.departmentId,
    extraTeacherIds: entry.teacherId ? [entry.teacherId] : undefined,
    eventType: 'RESCHEDULE_CLASS',
    subject: `[CampusGrid] Timetable Change: ${subAssigned?.code || 'Class'} -> ${payload.day}`,
    message: moveMsg,
    actorName: admin.fullName,
  });

  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function resetDemoApi(
  token: string
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);
  const now = new Date().toISOString();

  dbObj.settings = {
    universityName: 'CampusGrid University',
    universityShortName: 'CG',
    universityTagline: 'University Academic Scheduling ERP',
    logoDataUrl: '',
    brandPrimaryColor: '#0F294A',
    brandAccentColor: '#D97706',
    academicTerm: 'Fall 2026',
    semestersCount: SEMESTERS_COUNT,
    stateVersion: (dbObj.settings.stateVersion || 5) + 1,
    updatedAt: now,
  };
  dbObj.departments = DEFAULT_DEPARTMENTS.map((d) => ({
    ...d,
    passwordHash: hashPasswordLocal(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
    createdAt: now,
  }));
  dbObj.classes = [];
  dbObj.sections = [];
  dbObj.teachers = [];
  dbObj.rooms = DEFAULT_ROOMS.map((r) => ({ ...r }));
  dbObj.subjects = [];
  dbObj.timetable = [];
  dbObj.absentRecords = [];
  dbObj.students = [];
  dbObj.admissions = [];
  dbObj.examNotifications = [];
  dbObj.attendanceRecords = [];
  dbObj.notices = [];
  dbObj.feedbackWindow = undefined;

  syncAdminAndCohortMigrations(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'RESET_UNIVERSITY_SEED',
    'settings',
    'Restored default academic seed dataset across departments.'
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function submitPublicTeacherIntakeApi(payload: {
  name: string;
  email?: string;
  qualification: string;
  departmentId: string;
  shift: 'Morning' | 'Evening' | 'Both';
  maxLecturesPerDay?: number;
  maxLecturesPerWeek?: number;
  unavailableDays?: DayOfWeek[];
  preferredDays?: DayOfWeek[];
  preferredSlots?: number[];
  preferredNotes?: string;
  preferenceNotes?: string;
  preferredSubjects?: string[];
  preferredSubjectChoices?: string[];
}): Promise<{ teacher: Teacher; version: number; state: AppState }> {
  const rawName = payload?.name?.trim();
  const rawQual = payload?.qualification?.trim();
  if (!rawName || !rawQual) {
    throw new Error('Teacher name and qualification are required.');
  }

  const dbObj = getLocalDb();
  const deptInput = (payload.departmentId || 'dept-cs').trim().toLowerCase();
  const matchedDept =
    dbObj.departments.find(
      (d) =>
        d.id.toLowerCase() === deptInput ||
        d.code.toLowerCase() === deptInput ||
        d.name.toLowerCase().includes(deptInput)
    ) || dbObj.departments[0];

  const shift = normalizeTeacherShift(payload.shift);
  const deptCount = dbObj.teachers.filter((t) => t.departmentId === matchedDept.id).length + 1;
  const employeeCode = `TCH-${matchedDept.code}-${String(deptCount).padStart(2, '0')}`;

  const cleanChoices = Array.isArray(payload.preferredSubjectChoices)
    ? Array.from(new Set(payload.preferredSubjectChoices.map((s) => String(s).trim()).filter(Boolean))).slice(0, 3)
    : [];
  const cleanPreferred = Array.from(
    new Set([
      ...cleanChoices,
      ...(Array.isArray(payload.preferredSubjects)
        ? payload.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)
        : []),
    ])
  );

  const newTeacher: Teacher = {
    id: `tch-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    employeeCode,
    name: rawName,
    email: payload.email?.trim().toLowerCase() || undefined,
    qualification: rawQual,
    departmentId: matchedDept.id,
    shift,
    maxLecturesPerDay: Math.max(
      1,
      Math.min(8, Number(payload.maxLecturesPerDay) || (shift === 'Both' ? 4 : 3))
    ),
    maxLecturesPerWeek: Math.max(
      2,
      Math.min(30, Number(payload.maxLecturesPerWeek) || (shift === 'Both' ? 16 : 12))
    ),
    unavailableDays: Array.isArray(payload.unavailableDays) ? payload.unavailableDays : [],
    unavailableSlots: [],
    preferredDays: Array.isArray(payload.preferredDays) ? payload.preferredDays : [],
    preferredSlots: Array.isArray(payload.preferredSlots)
      ? payload.preferredSlots.map(Number).filter((n) => !Number.isNaN(n))
      : [],
    preferenceNotes: (payload.preferenceNotes || payload.preferredNotes)?.trim() || undefined,
    preferredSubjects: cleanPreferred,
    preferredSubjectChoices: cleanChoices.length > 0 ? cleanChoices : cleanPreferred.slice(0, 3),
  };

  dbObj.teachers.push(newTeacher);
  bumpVersion(dbObj);

  recordOutboxAlerts(dbObj, {
    roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'],
    departmentId: matchedDept.id,
    teacherId: newTeacher.id,
    eventType: 'PUBLIC_TEACHER_INTAKE',
    subject: `[CampusGrid] New Faculty Registration: ${newTeacher.name}`,
    message: `${newTeacher.name} (${newTeacher.employeeCode}, ${newTeacher.qualification}) registered under ${matchedDept.name} (${newTeacher.shift} Shift).`,
    actorName: newTeacher.name,
  });

  saveLocalDb(dbObj, 'state');
  return { teacher: newTeacher, ...buildPublicAppState(dbObj) };
}

// ---------- 1. Email Notifications API (Local Browser Outbox) ----------

export async function fetchNotificationsApi(
  token: string,
  filters?: { role?: NotificationRecipientRole; limit?: number }
): Promise<{
  smtp: SmtpStatusSummary;
  recipients: NotificationDirectoryRecipient[];
  logs: NotificationLogEntry[];
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const authorizedDepts = getAuthorizedDepartmentIds(admin);
  const limit = Math.min(250, filters?.limit || 120);

  const recipients = buildNotificationDirectory(dbObj, authorizedDepts);
  const logs = dbObj.notificationLogs
    .filter((entry) => {
      if (filters?.role && entry.recipientRole !== filters.role) return false;
      if (authorizedDepts && authorizedDepts.length > 0) {
        if (entry.recipientRole === 'SUPER_ADMIN') return true;
        return Boolean(entry.departmentId && authorizedDepts.includes(entry.departmentId));
      }
      return true;
    })
    .slice(0, limit);

  return {
    smtp: { configured: false },
    recipients,
    logs,
  };
}

export async function sendEmailNotificationApi(
  token: string,
  payload: {
    targetRoles: NotificationRecipientRole[];
    departmentId?: string;
    teacherIds?: string[];
    subject: string;
    message: string;
  }
): Promise<{
  sentCount: number;
  queuedCount: number;
  failedCount: number;
  logs: NotificationLogEntry[];
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const authorizedDepts = getAuthorizedDepartmentIds(admin);

  const targetRoles = Array.isArray(payload.targetRoles)
    ? payload.targetRoles.filter(
        (r): r is NotificationRecipientRole =>
          r === 'SUPER_ADMIN' || r === 'DEPARTMENT_ADMIN' || r === 'TEACHER'
      )
    : [];
  if (targetRoles.length === 0) {
    throw new Error('Select at least one recipient group (Super Admin, Dept Admin, or Teachers).');
  }

  const subject = payload.subject?.trim() || '';
  const message = payload.message?.trim() || '';
  if (subject.length < 3 || subject.length > 140) {
    throw new Error('Email subject must be 3–140 characters.');
  }
  if (message.length < 5 || message.length > 4000) {
    throw new Error('Email message must be 5–4000 characters.');
  }

  const deptFilter = payload.departmentId?.trim();
  if (deptFilter && deptFilter !== 'all' && !canAccessDepartment(admin, deptFilter)) {
    throw new Error('You cannot send notifications to an unauthorized department.');
  }

  const directory = buildNotificationDirectory(dbObj, authorizedDepts);
  const explicitTeacherSet =
    Array.isArray(payload.teacherIds) && payload.teacherIds.length > 0
      ? new Set(payload.teacherIds)
      : null;

  const recipients = directory.filter((r) => {
    if (!targetRoles.includes(r.role)) return false;
    if (r.role === 'SUPER_ADMIN') return true;
    if (deptFilter && deptFilter !== 'all' && r.departmentId !== deptFilter) {
      return false;
    }
    if (r.role === 'TEACHER' && explicitTeacherSet && !explicitTeacherSet.has(r.id)) {
      return false;
    }
    return true;
  });

  if (recipients.length === 0) {
    throw new Error('No matching recipients found for the selected audience.');
  }

  const logs = recordOutboxAlerts(dbObj, {
    roles: targetRoles,
    eventType: 'MANUAL_BROADCAST',
    subject,
    message,
    actorName: admin.fullName,
    explicitRecipients: recipients,
  });

  appendAuditLog(
    dbObj,
    admin,
    'SEND_EMAIL_NOTIFICATION',
    'notification',
    `Dispatched notification "${subject}" to ${logs.length} recipient(s) [${targetRoles.join(', ')}].`,
    null,
    deptFilter && deptFilter !== 'all'
      ? deptFilter
      : admin.rbacRole === 'SUPER_ADMIN' || admin.isRegistrar
      ? null
      : admin.departmentId
  );

  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'notifications');
  return {
    sentCount: 0,
    queuedCount: logs.length,
    failedCount: 0,
    logs,
  };
}

// ---------- 2. Backup & Recovery API (Super Admin, LocalStorage Snapshots) ----------

export async function fetchBackupsApi(
  token: string
): Promise<{ backups: BackupSnapshotMeta[] }> {
  const dbObj = getLocalDb();
  requireSuperAdminCtx(dbObj, token);
  const backups = readBackupsFromStorage()
    .map((b) => b.meta)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { backups };
}

export async function createBackupApi(
  token: string,
  label?: string
): Promise<{ backup: BackupSnapshotMeta }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);
  const backup = createLocalBackupSnapshot(dbObj, {
    label: label?.trim() || undefined,
    reason: 'manual',
    createdBy: admin.fullName,
  });

  appendAuditLog(
    dbObj,
    admin,
    'CREATE_BACKUP',
    'backup',
    `Created recovery snapshot "${backup.label}" (${backup.id}).`,
    backup.id
  );
  saveLocalDb(dbObj, false, { skipCloudPush: true });
  return { backup };
}

export async function downloadBackupJsonApi(
  token: string,
  backupId: string
): Promise<{ filename: string; content: string }> {
  const dbObj = getLocalDb();
  requireSuperAdminCtx(dbObj, token);
  const target = readBackupsFromStorage().find((b) => b.meta.id === backupId);
  if (!target) {
    throw new Error('Backup snapshot not found.');
  }
  return {
    filename: `CampusGrid-Backup-${backupId}.json`,
    content: JSON.stringify(target, null, 2),
  };
}

function applyBackupRestore(
  dbObj: CampusGridDatabase,
  admin: AdminContext,
  validated: CampusGridDatabase,
  description: string,
  auditAction: string,
  targetId?: string
): { version: number; state: AppState; preRestoreBackup: BackupSnapshotMeta } {
  const preRestoreBackup = createLocalBackupSnapshot(dbObj, {
    label: `Auto Safety Backup before restore by ${admin.fullName}`,
    reason: 'pre_restore',
    createdBy: admin.fullName,
  });

  const activeSessions = [...dbObj.adminSessions];
  const prevSuper = dbObj.adminUsers.find((a) => a.role === 'SUPER_ADMIN');
  if (prevSuper) {
    const restoredSuper = validated.adminUsers.find((a) => a.role === 'SUPER_ADMIN');
    if (!restoredSuper) {
      validated.adminUsers.push(prevSuper);
    } else if (restoredSuper.passwordHash.startsWith('scrypt:')) {
      restoredSuper.passwordHash = prevSuper.passwordHash;
    }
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
  dbObj.students = validated.students;
  dbObj.admissions = validated.admissions;
  dbObj.examNotifications = validated.examNotifications;
  dbObj.feedbackWindow = validated.feedbackWindow;
  dbObj.attendanceRecords = validated.attendanceRecords;
  dbObj.notices = validated.notices;
  syncAdminAndCohortMigrations(dbObj);

  appendAuditLog(
    dbObj,
    admin,
    auditAction,
    'backup',
    `${description} Auto safety checkpoint: ${preRestoreBackup.id}.`,
    targetId || preRestoreBackup.id
  );

  recordOutboxAlerts(dbObj, {
    roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN'],
    eventType: 'RESTORE_BACKUP',
    subject: `[CampusGrid] System Backup Restored by ${admin.fullName}`,
    message: `${description} An automatic pre-restore checkpoint (${preRestoreBackup.id}) was created.`,
    actorName: admin.fullName,
  });

  saveLocalDb(dbObj, 'state');
  return {
    ...buildPublicAppState(dbObj),
    preRestoreBackup,
  };
}

export async function restoreBackupSnapshotApi(
  token: string,
  backupId: string
): Promise<{ version: number; state: AppState; preRestoreBackup: BackupSnapshotMeta }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);
  const found = readBackupsFromStorage().find((b) => b.meta.id === backupId);
  if (!found) {
    throw new Error('Backup snapshot not found.');
  }

  const validated = validateAndNormalizeBackupPayload(found);
  if (!validated) {
    throw new Error(
      'Invalid backup JSON structure. Missing departments, rooms, subjects, or timetable data.'
    );
  }

  return applyBackupRestore(
    dbObj,
    admin,
    validated,
    `Restored system state from snapshot ${backupId}.`,
    'RESTORE_BACKUP',
    backupId
  );
}

export async function restoreBackupUploadApi(
  token: string,
  backupPayload: unknown
): Promise<{ version: number; state: AppState; preRestoreBackup: BackupSnapshotMeta }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);
  const validated = validateAndNormalizeBackupPayload(backupPayload);
  if (!validated) {
    throw new Error(
      'Invalid backup JSON structure. Missing departments, rooms, subjects, or timetable data.'
    );
  }

  return applyBackupRestore(
    dbObj,
    admin,
    validated,
    'Restored system state from uploaded backup file.',
    'RESTORE_BACKUP_UPLOAD'
  );
}

export async function deleteBackupApi(
  token: string,
  backupId: string
): Promise<{ ok: boolean }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);
  const existing = readBackupsFromStorage();
  if (!existing.some((b) => b.meta.id === backupId)) {
    throw new Error('Backup snapshot not found.');
  }

  writeBackupsToStorage(existing.filter((b) => b.meta.id !== backupId));
  appendAuditLog(
    dbObj,
    admin,
    'DELETE_BACKUP',
    'backup',
    `Deleted backup snapshot ${backupId}.`,
    backupId
  );
  saveLocalDb(dbObj, false, { skipCloudPush: true });
  return { ok: true };
}

// ---------- 3. Student Feedback on Teachers API ----------

export async function fetchTeacherFeedbackApi(filters?: {
  departmentId?: string;
  teacherId?: string;
}): Promise<{
  feedback: TeacherFeedbackEntry[];
  summaries: TeacherRatingSummary[];
}> {
  const dbObj = getLocalDb();
  const deptFilter =
    filters?.departmentId && filters.departmentId !== 'all' ? filters.departmentId : undefined;
  const teacherFilter = filters?.teacherId || undefined;

  const filteredFeedback = dbObj.teacherFeedback
    .filter((f) => {
      if (deptFilter && f.departmentId !== deptFilter) return false;
      if (teacherFilter && f.teacherId !== teacherFilter) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const targetTeachers = dbObj.teachers.filter((t) => {
    if (deptFilter && t.departmentId !== deptFilter) return false;
    if (teacherFilter && t.id !== teacherFilter) return false;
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

export async function submitTeacherFeedbackApi(payload: {
  teacherId: string;
  subjectId?: string;
  rating: number;
  clarityRating?: number;
  punctualityRating?: number;
  comment: string;
  studentName?: string;
  studentRollNumber?: string;
  submittedByStudentId?: string;
  academicTerm?: string;
  isAnonymous?: boolean;
  semester?: number;
  section?: string;
}): Promise<{ feedback: TeacherFeedbackEntry }> {
  const teacherId = payload.teacherId?.trim() || '';
  const rating = Number(payload.rating);
  const comment = payload.comment?.trim() || '';

  if (!teacherId) {
    throw new Error('Please select a teacher to review.');
  }
  if (Number.isNaN(rating) || rating < 1 || rating > 5) {
    throw new Error('Rating must be between 1 and 5 stars.');
  }
  if (comment.length < 3 || comment.length > 800) {
    throw new Error('Feedback comment must be 3–800 characters.');
  }

  const dbObj = getLocalDb();
  const teacher = dbObj.teachers.find((t) => t.id === teacherId);
  if (!teacher) {
    throw new Error('Selected teacher was not found.');
  }

  const feedbackWindow: FeedbackWindowConfig = dbObj.feedbackWindow || {
    isOpen: true,
    title: 'Faculty Evaluation',
    academicTerm: dbObj.settings.academicTerm || 'Fall 2026',
    startsAt: new Date(Date.now() - 86400000).toISOString(),
    endsAt: new Date(Date.now() + 7 * 86400000).toISOString(),
  };

  const studentIdentity = (
    payload.submittedByStudentId?.trim() ||
    payload.studentRollNumber?.trim() ||
    ''
  ).toUpperCase();

  // Derive student's own class & registered course teachers when a registered student identity is used
  const matchedStudent = (dbObj.students || []).find(
    (s) =>
      s.id.toUpperCase() === studentIdentity ||
      s.rollNumber.toUpperCase() === studentIdentity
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
    existingFeedback: dbObj.teacherFeedback,
    teacherId: teacher.id,
    subjectId: payload.subjectId?.trim() || null,
    academicTerm: payload.academicTerm || feedbackWindow.academicTerm || dbObj.settings.academicTerm,
    semester: payload.semester ? Number(payload.semester) : null,
    studentIdentity,
    allowedTeacherIds,
  });

  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const subject = payload.subjectId
    ? dbObj.subjects.find((s) => s.id === payload.subjectId?.trim())
    : undefined;
  const isAnonymous = payload.isAnonymous !== false && !payload.studentName?.trim();

  const entry: TeacherFeedbackEntry = {
    id: `fb-${Date.now()}-${randomHex(3)}`,
    teacherId: teacher.id,
    teacherName: teacher.name,
    departmentId: teacher.departmentId,
    subjectId: subject?.id || null,
    subjectCode: subject?.code || null,
    subjectName: subject?.name || null,
    academicTerm:
      payload.academicTerm || feedbackWindow.academicTerm || dbObj.settings.academicTerm || 'Fall 2026',
    submittedByStudentId: studentIdentity,
    rating: Math.max(1, Math.min(5, Math.round(rating))),
    clarityRating: payload.clarityRating
      ? Math.max(1, Math.min(5, Math.round(payload.clarityRating)))
      : undefined,
    punctualityRating: payload.punctualityRating
      ? Math.max(1, Math.min(5, Math.round(payload.punctualityRating)))
      : undefined,
    comment,
    studentName: isAnonymous ? null : payload.studentName?.trim().slice(0, 80) || null,
    studentRollNumber: isAnonymous
      ? null
      : payload.studentRollNumber?.trim().slice(0, 40) || null,
    isAnonymous,
    semester: payload.semester ? Math.max(1, Math.min(12, Number(payload.semester))) : null,
    section: payload.section?.trim().slice(0, 20) || null,
    createdAt: new Date().toISOString(),
  };

  dbObj.teacherFeedback.unshift(entry);
  if (dbObj.teacherFeedback.length > 1500) {
    dbObj.teacherFeedback = dbObj.teacherFeedback.slice(0, 1500);
  }
  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'feedback');
  return { feedback: entry };
}

export async function deleteTeacherFeedbackApi(
  token: string,
  feedbackId: string
): Promise<{ ok: boolean }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);

  const target = dbObj.teacherFeedback.find((f) => f.id === feedbackId);
  if (!target) {
    throw new Error('Feedback entry not found.');
  }
  if (!canAccessDepartment(admin, target.departmentId)) {
    throw new Error(
      'You can only moderate feedback for teachers in your authorized department(s).'
    );
  }

  dbObj.teacherFeedback = dbObj.teacherFeedback.filter((f) => f.id !== feedbackId);
  appendAuditLog(
    dbObj,
    admin,
    'DELETE_TEACHER_FEEDBACK',
    'feedback',
    `Removed student feedback #${feedbackId} for ${target.teacherName}.`,
    feedbackId,
    target.departmentId
  );
  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'feedback');
  return { ok: true };
}

// =========================================================================
// University ERP Client APIs (LocalStorage + Cloud Sync Parity with server.ts)
// =========================================================================

export async function updateShiftSettingsApi(
  token: string,
  input: Partial<ShiftConfig>,
  regenerate = false
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);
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
    const { timetable, verification } = generateTimetable({
      departments: current.state.departments,
      semestersCount: current.state.semestersCount,
      teachers: current.state.teachers,
      rooms: current.state.rooms,
      subjects: current.state.subjects,
      timeSlots: dynamicTimeSlots,
      seed: Date.now() % 1000000,
    });
    dbObj.timetable = timetable;
    dbObj.unscheduledSubjects = verification.unscheduledSubjects || [];
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_SHIFT_SETTINGS',
    'settings',
    `Updated university shift timings (${shiftConfig.lectureDurationMinutes} min/lecture, cap ${shiftConfig.maxSectionCapacity || 40})${
      regenerate ? ' and regenerated conflict-free timetable' : ''
    }.`
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function updateFeedbackWindowApi(
  token: string,
  input: Partial<FeedbackWindowConfig>
): Promise<{ feedbackWindow: FeedbackWindowConfig; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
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
    updatedBy: admin.fullName,
    updatedAt: new Date().toISOString(),
  };

  if (Date.parse(next.endsAt) <= Date.parse(next.startsAt)) {
    throw new Error('Feedback window end date/time must be after start date/time.');
  }

  dbObj.feedbackWindow = next;
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_FEEDBACK_WINDOW',
    'feedback',
    `Configured teacher feedback timer window (${next.isOpen ? 'OPEN' : 'CLOSED'} until ${next.endsAt}).`
  );
  saveLocalDb(dbObj, 'state');
  return { feedbackWindow: next, ...buildPublicAppState(dbObj) };
}

export async function submitAdmissionApplicationApi(payload: {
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
}): Promise<{ application: AdmissionApplication; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  if (dbObj.settings.admissionsOpen === false) {
    throw new Error('Admissions are currently closed by University Administration.');
  }
  if (!payload.fullName?.trim() || !payload.email?.trim() || !payload.departmentId?.trim()) {
    throw new Error('Applicant name, email, and target department are required.');
  }
  if (!dbObj.departments.some((d) => d.id === payload.departmentId)) {
    throw new Error('Selected department does not exist.');
  }

  const totalMarks = Math.max(100, Math.min(2000, Number(payload.totalMarks) || 1100));
  const marksObtained = Math.max(0, Math.min(totalMarks, Number(payload.marksObtained) || 0));
  const percentage = Math.round((marksObtained / totalMarks) * 10000) / 100;

  const application: AdmissionApplication = {
    id: `adm-app-${Date.now()}-${randomHex(2)}`,
    applicationCode: `ADM-2026-${String((dbObj.admissions?.length || 0) + 101).padStart(4, '0')}`,
    fullName: payload.fullName.trim(),
    email: payload.email.trim().toLowerCase(),
    phone: payload.phone?.trim() || '',
    cnicOrId: payload.cnicOrId?.trim() || '',
    departmentId: payload.departmentId,
    preferredShift: payload.preferredShift === 'Evening' ? 'Evening' : 'Morning',
    marksObtained,
    totalMarks,
    percentage,
    minRequiredPercentage: Math.max(35, Math.min(95, Number(payload.minRequiredPercentage) || 60)),
    documentsSubmitted: {
      transcript: Boolean(payload.documentsSubmitted?.transcript),
      idCard: Boolean(payload.documentsSubmitted?.idCard),
      photo: Boolean(payload.documentsSubmitted?.photo),
    },
    documentsVerified: false,
    meritRank: null,
    status: 'Pending',
    createdAt: new Date().toISOString(),
  };

  dbObj.admissions = [application, ...(dbObj.admissions || [])];
  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');
  return { application, ...buildPublicAppState(dbObj) };
}

export async function runMeritSelectionApi(
  token: string,
  options?: { minRequiredPercentage?: number; defaultFeeAmount?: number }
): Promise<{
  summary: {
    processedCount: number;
    selectedCount: number;
    waitlistedCount: number;
    rejectedCount: number;
  };
  createdStudents: StudentAccount[];
  admissions: AdmissionApplication[];
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const existingPublicStudents: StudentAccount[] = (dbObj.students || []).map(
    ({ passwordHash: _ignored, ...rest }) => rest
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

  const defaultPassHash = hashPasswordLocal(DEFAULT_STUDENT_PASSWORD_HINT);
  const newStoredStudents: StoredStudentRecord[] = result.createdStudents.map((stu) => ({
    ...stu,
    passwordHash: defaultPassHash,
  }));

  dbObj.admissions = result.admissions;
  dbObj.sections = result.sections;
  dbObj.students = [...(dbObj.students || []), ...newStoredStudents];
  bumpVersion(dbObj);

  appendAuditLog(
    dbObj,
    admin,
    'RUN_MERIT_SELECTION',
    'admissions',
    `Ran automated document verification & merit seat allocation: ${result.summary.selectedCount} Selected (Fee Vouchers Issued), ${result.summary.waitlistedCount} Waitlisted, ${result.summary.rejectedCount} Rejected.`
  );
  saveLocalDb(dbObj, 'state');

  return {
    summary: {
      processedCount: result.summary.evaluatedCount,
      selectedCount: result.summary.selectedCount,
      waitlistedCount: result.summary.waitlistedCount,
      rejectedCount: result.summary.rejectedCount,
    },
    createdStudents: result.createdStudents,
    admissions: result.admissions,
    ...buildPublicAppState(dbObj),
  };
}

function matchesStudentIdentifier(
  s: {
    rollNumber?: string;
    rollNo?: string;
    roll_number?: string;
    studentNumber?: string;
    studentNo?: string;
    trackingId?: string;
    email?: string;
  },
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return false;
  const candidates = [
    s.rollNumber,
    s.rollNo,
    s.roll_number,
    s.studentNumber,
    s.studentNo,
    s.trackingId,
    s.email,
  ];
  return candidates.some(
    (val) => typeof val === 'string' && val.trim().toLowerCase() === normalizedQuery
  );
}

export async function loginStudentApi(payload: {
  identifier: string;
  password: string;
  fallbackStudents?: StudentAccount[];
}): Promise<{
  token: string;
  student: StudentAccount;
  departmentName: string;
}> {
  const dbObj = getLocalDb();
  const q = String(payload.identifier || '').trim().toLowerCase();
  if (!q || !payload.password) {
    throw new Error('Student Roll Number (or Email) and password are required.');
  }

  dbObj.students = Array.isArray(dbObj.students) ? dbObj.students : [];
  let found = dbObj.students.find((s) =>
    matchesStudentIdentifier(s, q)
  );

  // If the React UI snapshot (e.g. Quick Account Fill pill) held a student that was not yet flushed
  // into localStorage (e.g. due to quota on large 7,000+ student datasets), register & match it cleanly.
  if (!found && Array.isArray(payload.fallbackStudents) && payload.fallbackStudents.length > 0) {
    const fbMatch = payload.fallbackStudents.find((s) =>
      matchesStudentIdentifier(s, q)
    );
    if (fbMatch) {
      const hydrated: StoredStudentRecord = {
        ...fbMatch,
        passwordHash: hashPasswordLocal(DEFAULT_STUDENT_PASSWORD_HINT),
      };
      dbObj.students.push(hydrated);
      found = hydrated;
    }
  }

  // Always allow the 21 real BSIT-5E (BSITM2-F26-*) students to authenticate cleanly even if an imported
  // dataset (like live-db.json with 7,040 23F-* records) replaced localStorage earlier.
  if (!found) {
    const bsitMatch = BSIT5E_STUDENTS.find((s) =>
      matchesStudentIdentifier(s, q)
    );
    if (bsitMatch) {
      const defaultStudentHash = hashPasswordLocal(DEFAULT_STUDENT_PASSWORD_HINT);
      injectBsit5eIntoDatabase({
        departments: dbObj.departments,
        classes: dbObj.classes,
        sections: dbObj.sections,
        teachers: dbObj.teachers,
        rooms: dbObj.rooms,
        subjects: dbObj.subjects,
        timetable: dbObj.timetable,
        students: dbObj.students,
        defaultStudentPasswordHash: defaultStudentHash,
      });
      found = dbObj.students.find((s) =>
        matchesStudentIdentifier(s, q)
      );
    }
  }

  if (!found) {
    throw new Error('Student Roll Number or Email not found.');
  }

  const expectedRollPw = computeStudentRollPassword(found.rollNumber, found.passwordVersion || 1);
  const matchesRollPw = payload.password === expectedRollPw;
  if (!matchesRollPw) {
    if (!found.passwordHash || found.passwordHash.startsWith('scrypt:')) {
      if (payload.password !== DEFAULT_STUDENT_PASSWORD_HINT) {
        throw new Error(`Invalid password. Use your roll-number password or ${DEFAULT_STUDENT_PASSWORD_HINT}`);
      }
      found.passwordHash = hashPasswordLocal(DEFAULT_STUDENT_PASSWORD_HINT);
    } else if (!verifyPasswordLocal(payload.password, found.passwordHash)) {
      throw new Error(`Invalid password. Use your roll-number password or ${DEFAULT_STUDENT_PASSWORD_HINT}`);
    }
  }

  const token = `stu-tok-${randomHex(16)}`;
  dbObj.studentSessions = [
    ...(dbObj.studentSessions || []).slice(-60),
    {
      token,
      studentId: found.id,
      rollNumber: found.rollNumber,
      createdAt: new Date().toISOString(),
    },
  ];
  saveLocalDb(dbObj, false, { skipCloudPush: true });

  const { passwordHash: _ignored, ...safeStudent } = found;
  const dept = dbObj.departments.find((d) => d.id === found.departmentId);
  return {
    token,
    student: safeStudent,
    departmentName: dept?.name || found.departmentId,
  };
}

export async function fetchStudentPortalDataApi(params: {
  studentId?: string;
  rollNumber?: string;
}): Promise<{ portal: StudentPortalData }> {
  const dbObj = getLocalDb();
  const qRoll = String(params.rollNumber || '').trim().toLowerCase();
  const found = (dbObj.students || []).find(
    (s) =>
      (params.studentId && s.id === params.studentId) ||
      (qRoll && matchesStudentIdentifier(s, qRoll))
  );
  if (!found) {
    throw new Error('Student profile not found. Please sign in again.');
  }
  const { passwordHash: _ignored, ...safeStudent } = found;
  const portal = buildStudentPortalSnapshot({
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
  return { portal };
}

export async function updateStudentFeeStatusApi(
  token: string,
  studentId: string,
  feeStatus: FeeStatus
): Promise<{ student: StudentAccount; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const target = (dbObj.students || []).find((s) => s.id === studentId);
  if (!target) {
    throw new Error('Student account not found.');
  }
  if (!canAccessDepartment(admin, target.departmentId)) {
    throw new Error('You can only update fee records within your authorized department(s).');
  }

  const nowIso = new Date().toISOString();
  target.feeStatus = feeStatus;
  target.feePaidAt = feeStatus === 'Paid' ? nowIso : null;
  if (feeStatus === 'Paid' && !target.onboardedAt) {
    target.onboardedAt = nowIso;
  }

  if (target.admissionApplicationId && Array.isArray(dbObj.admissions)) {
    const linkedApp = dbObj.admissions.find((a) => a.id === target.admissionApplicationId);
    if (linkedApp) {
      linkedApp.feeVoucher = {
        challanNumber: linkedApp.feeVoucher?.challanNumber || target.challanNumber,
        amount: linkedApp.feeVoucher?.amount || target.feeAmount,
        dueDate: linkedApp.feeVoucher?.dueDate || target.feeDueDate,
        issuedAt: linkedApp.feeVoucher?.issuedAt || target.createdAt,
        status: feeStatus,
        paidAt: feeStatus === 'Paid' ? nowIso : null,
      };
      if (feeStatus === 'Paid') linkedApp.onboardedAt = nowIso;
    }
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_FEE_STATUS',
    'fees',
    `Marked student ${target.rollNumber} (${target.name}) fee status as ${feeStatus}.`,
    target.id,
    target.departmentId
  );
  saveLocalDb(dbObj, 'state');

  const { passwordHash: _ignored, ...safeStudent } = target;
  return { student: safeStudent, ...buildPublicAppState(dbObj) };
}

export async function sendUnpaidFeeAlertsApi(
  token: string
): Promise<{ sentCount: number }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const unpaid = (dbObj.students || []).filter(
    (s) =>
      s.feeStatus === 'Unpaid' &&
      (admin.rbacRole === 'SUPER_ADMIN' ||
        admin.isRegistrar ||
        canAccessDepartment(admin, s.departmentId))
  );

  const nowIso = new Date().toISOString();
  const logs: NotificationLogEntry[] = unpaid.map((stu) => ({
    id: `ntf-fee-${Date.now()}-${randomHex(2)}`,
    recipientRole: 'STUDENT',
    recipientId: stu.id,
    recipientName: `${stu.name} (${stu.rollNumber})`,
    recipientEmail: stu.email,
    departmentId: stu.departmentId,
    eventType: 'FEE_ALERT',
    subject: `Fee Alert: Pending Tuition Challan ${stu.challanNumber}`,
    message: `Dear ${stu.name}, your semester fee of PKR ${stu.feeAmount.toLocaleString()} (Challan #${stu.challanNumber}) is Unpaid (due ${stu.feeDueDate}). Exam Notifications & Roll Number Slip remain restricted until fee clearance.`,
    deliveryStatus: 'queued_no_smtp',
    deliveryMode: 'outbox',
    errorMessage: null,
    actorName: admin.fullName,
    createdAt: nowIso,
  }));

  if (logs.length > 0) {
    dbObj.notificationLogs = [...logs, ...dbObj.notificationLogs].slice(0, 600);
    appendAuditLog(
      dbObj,
      admin,
      'SEND_UNPAID_FEE_ALERTS',
      'fees',
      `Dispatched automatic Fee Alert reminders to ${logs.length} Unpaid students.`
    );
    saveLocalDb(dbObj, 'notifications');
  }

  return { sentCount: logs.length };
}

export async function fetchExamNotificationsAdminApi(
  token: string,
  departmentId?: string
): Promise<{ examNotifications: ExamNotification[] }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const list = (dbObj.examNotifications || []).filter((ex) => {
    if (departmentId && departmentId !== 'all' && ex.departmentId !== departmentId) return false;
    return canAccessDepartment(admin, ex.departmentId);
  });
  return { examNotifications: list.sort((a, b) => a.examDate.localeCompare(b.examDate)) };
}

export async function createExamNotificationApi(
  token: string,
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
  }
): Promise<{
  exam: ExamNotification;
  notifiedPaidCount: number;
  skippedUnpaidCount: number;
  mobileAlert: MobilePushAlert;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  if (!canAccessDepartment(admin, input.departmentId)) {
    throw new Error('You can only publish exam notifications for your authorized department(s).');
  }

  const nowIso = new Date().toISOString();
  const normalizedSection = input.section?.trim()
    ? input.section.trim().toLowerCase() === 'all'
      ? 'All'
      : normalizeSectionName(input.section)
    : 'All';

  const exam: ExamNotification = {
    id: `exm-${Date.now()}-${randomHex(2)}`,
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
    createdBy: admin.fullName,
    createdAt: nowIso,
  };

  dbObj.examNotifications = [exam, ...(dbObj.examNotifications || [])];

  // STRICT BUSINESS RULE: Exam Notifications & Roll Slip sent ONLY to Paid students of that class/section
  const cohortStudents = (dbObj.students || []).filter(
    (s) =>
      s.departmentId === exam.departmentId &&
      s.semester === exam.semester &&
      (normalizedSection === 'All' || s.section.toUpperCase() === normalizedSection.toUpperCase())
  );
  const paidStudents = cohortStudents.filter((s) => s.feeStatus === 'Paid');
  const skippedUnpaidCount = cohortStudents.length - paidStudents.length;

  const logs: NotificationLogEntry[] = paidStudents.map((stu) => ({
    id: `ntf-exm-${Date.now()}-${randomHex(2)}`,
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
    actorName: admin.fullName,
    createdAt: nowIso,
  }));

  if (logs.length > 0) {
    dbObj.notificationLogs = [...logs, ...dbObj.notificationLogs].slice(0, 600);
  }

  // Automatic URGENT "Fee Not Paid" alert to all unpaid students in this cohort when Midterm/Final exam is published
  const unpaidCohortStudents = cohortStudents.filter((s) => s.feeStatus !== 'Paid');
  if (unpaidCohortStudents.length > 0) {
    dispatchUnpaidExamFeeAlerts(
      dbObj,
      admin,
      unpaidCohortStudents,
      `${exam.examType} Exam (${exam.subjectCode} · ${exam.examDate})`,
      nowIso
    );
  }

  const secLabel = normalizedSection === 'All' ? 'All Sections' : `Sec ${normalizedSection}`;
  const examAlertText = `EXAM SCHEDULE (${exam.examType}): ${exam.subjectCode} ${exam.subjectName} for Sem ${exam.semester} (${secLabel}) on ${exam.examDate} · ${exam.examTime} at ${exam.roomOrHall}. Unlocked for Fee-Paid students.`;
  const mobileAlert: MobilePushAlert = {
    id: `mba-exm-${Date.now()}`,
    title: `Exam Schedule Published · ${exam.subjectCode}`,
    message: examAlertText,
    category: 'exam',
    departmentId: exam.departmentId,
    semester: exam.semester,
    section: normalizedSection,
    targetRole: 'Students',
    whatsappText: examAlertText,
    createdBy: admin.fullName,
    createdAt: nowIso,
  };
  dbObj.mobileAlerts = [mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_EXAM_NOTIFICATION',
    'exams',
    `Published ${exam.subjectCode} exam (${exam.examDate}, ${secLabel}); dispatched to ${paidStudents.length} Paid students (${skippedUnpaidCount} Unpaid excluded).`,
    exam.id,
    exam.departmentId
  );
  saveLocalDb(dbObj, 'notifications');

  return {
    exam,
    notifiedPaidCount: paidStudents.length,
    skippedUnpaidCount,
    mobileAlert,
    ...buildPublicAppState(dbObj),
  };
}

export async function deleteExamNotificationApi(
  token: string,
  examId: string
): Promise<{ ok: boolean }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const target = (dbObj.examNotifications || []).find((e) => e.id === examId);
  if (!target) {
    throw new Error('Exam notification not found.');
  }
  if (!canAccessDepartment(admin, target.departmentId)) {
    throw new Error('Unauthorized department access.');
  }
  dbObj.examNotifications = (dbObj.examNotifications || []).filter((e) => e.id !== examId);
  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');
  return { ok: true };
}

export async function saveAttendanceRecordApi(
  payload: {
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
  authTokenOrActorName: string
): Promise<{ record: AttendanceRecord; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const sessionAdmin = resolveSessionContext(dbObj, authTokenOrActorName);
  const teacher = dbObj.teachers.find((t) => t.id === payload.teacherId);
  if (!sessionAdmin && !teacher) {
    throw new Error('Admin or Teacher session is required to mark attendance.');
  }
  const actorName = sessionAdmin?.fullName || teacher?.name || authTokenOrActorName || 'Faculty';
  const sub = dbObj.subjects.find((s) => s.id === payload.subjectId);

  const existingIdx = (dbObj.attendanceRecords || []).findIndex(
    (r) =>
      r.date === payload.date &&
      r.sectionId === payload.sectionId &&
      r.subjectId === payload.subjectId &&
      r.slotIndex === payload.slotIndex
  );

  const record: AttendanceRecord = {
    id:
      existingIdx >= 0
        ? dbObj.attendanceRecords![existingIdx].id
        : `att-${Date.now()}-${randomHex(2)}`,
    date: payload.date,
    departmentId: payload.departmentId || teacher?.departmentId || '',
    classId: payload.classId,
    sectionId: payload.sectionId,
    semester: Number(payload.semester) || 1,
    section: payload.section || 'A',
    subjectId: payload.subjectId,
    subjectCode: sub?.code,
    subjectName: sub?.name,
    teacherId: payload.teacherId,
    slotIndex: Number(payload.slotIndex) || 0,
    entries: payload.entries,
    markedBy: actorName,
    createdAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    dbObj.attendanceRecords![existingIdx] = record;
  } else {
    dbObj.attendanceRecords = [record, ...(dbObj.attendanceRecords || [])];
  }

  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');
  return { record, ...buildPublicAppState(dbObj) };
}

export async function createNoticeApi(
  token: string,
  input: {
    title: string;
    body: string;
    category: NoticeCategory;
    audience: NoticeAudience;
    departmentId?: string | null;
    isPinned?: boolean;
  }
): Promise<{ notice: NoticeItem; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  if (input.departmentId && !canAccessDepartment(admin, input.departmentId)) {
    throw new Error('You can only post notices in your authorized department(s).');
  }

  const notice: NoticeItem = {
    id: `not-${Date.now()}-${randomHex(2)}`,
    title: input.title.trim(),
    body: input.body.trim(),
    category: input.category || 'General',
    audience: input.audience || 'All',
    departmentId: input.departmentId || null,
    isPinned: Boolean(input.isPinned),
    postedBy: admin.fullName,
    createdAt: new Date().toISOString(),
  };

  dbObj.notices = [notice, ...(dbObj.notices || [])];
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_NOTICE',
    'notices',
    `Posted notice "${notice.title}" (${notice.category} · ${notice.audience}).`,
    notice.id,
    notice.departmentId || null
  );
  saveLocalDb(dbObj, 'state');
  return { notice, ...buildPublicAppState(dbObj) };
}

export async function deleteNoticeApi(
  token: string,
  noticeId: string
): Promise<{ ok: boolean; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const existing = (dbObj.notices || []).find((n) => n.id === noticeId);
  if (!existing) {
    throw new Error('Notice not found.');
  }
  if (existing.departmentId && !canAccessDepartment(admin, existing.departmentId)) {
    throw new Error('You can only delete notices belonging to your authorized department(s).');
  }
  dbObj.notices = (dbObj.notices || []).filter((n) => n.id !== noticeId);
  bumpVersion(dbObj);
  appendAuditLog(dbObj, admin, 'DELETE_NOTICE', 'notices', `Deleted notice "${existing.title}".`, noticeId);
  saveLocalDb(dbObj, 'state');
  return { ok: true, ...buildPublicAppState(dbObj) };
}

export async function importUniversityDatasetApi(
  token: string,
  rawInput: unknown,
  options: {
    category?: DatasetEntityCategory;
    mode?: 'replace' | 'merge';
    autoGenerateTimetable?: boolean;
    autoRunMerit?: boolean;
  } = {}
): Promise<{
  counts: {
    departments: number;
    classes: number;
    sections: number;
    teachers: number;
    rooms: number;
    subjects: number;
    admissions: number;
    students: number;
    exams: number;
    notices: number;
    scheduledSessions: number;
    unscheduledCount: number;
  };
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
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
    actorName: admin.fullName,
    hashPassword: hashPasswordLocal,
  });

  const nowIso = new Date().toISOString();
  const existingDeptHashMap = new Map(dbObj.departments.map((d) => [d.id, d.passwordHash]));
  const existingDeptCreatedMap = new Map(dbObj.departments.map((d) => [d.id, d.createdAt]));

  dbObj.departments = applied.next.departments.map((d) => ({
    ...d,
    passwordHash:
      existingDeptHashMap.get(d.id) ||
      hashPasswordLocal(DEFAULT_PASSWORDS[d.id] || `${d.code.toLowerCase()}@1234`),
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
  dbObj.unscheduledSubjects = applied.next.unscheduledSubjects;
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

  // If Midterm/Final exams were imported, send urgent "Fee Not Paid" alerts to matching unpaid students
  const importedMidOrFinalExams = (applied.next.examNotifications || []).filter(
    (ex) => ex.examType === 'Midterm' || ex.examType === 'Final'
  );
  if (importedMidOrFinalExams.length > 0 && (dbObj.students?.length || 0) > 0) {
    const unpaidMatches = new Map<string, StoredStudentRecord>();
    for (const ex of importedMidOrFinalExams) {
      for (const stu of dbObj.students || []) {
        if (stu.feeStatus === 'Paid' || stu.status === 'Graduated') continue;
        if (
          stu.departmentId === ex.departmentId &&
          stu.semester === ex.semester &&
          (!ex.section || ex.section === 'All' || stu.section.toUpperCase() === ex.section.toUpperCase())
        ) {
          unpaidMatches.set(stu.id, stu);
        }
      }
    }
    if (unpaidMatches.size > 0) {
      dispatchUnpaidExamFeeAlerts(
        dbObj,
        admin,
        Array.from(unpaidMatches.values()),
        `Published Exam Schedule (${importedMidOrFinalExams.length} exam paper(s))`,
        nowIso
      );
    }
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'IMPORT_UNIVERSITY_DATASET',
    'dataset',
    `Imported dataset (${options.mode || 'merge'}): ${applied.counts.departments} depts, ${applied.counts.teachers} teachers, ${applied.counts.subjects} subjects, ${applied.counts.students} students, ${applied.counts.scheduledSessions} scheduled slots.`,
    null,
    null
  );
  saveLocalDb(dbObj, 'state');

  return {
    counts: applied.counts,
    ...buildPublicAppState(dbObj),
  };
}

export async function clearUniversityWorkspaceApi(
  token: string
): Promise<{ ok: boolean; backupCreated: boolean; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const hasExistingData =
    dbObj.departments.length > 0 ||
    dbObj.classes.length > 0 ||
    dbObj.sections.length > 0 ||
    dbObj.teachers.length > 0 ||
    dbObj.rooms.length > 0 ||
    dbObj.subjects.length > 0 ||
    dbObj.timetable.length > 0 ||
    (dbObj.students?.length || 0) > 0 ||
    (dbObj.admissions?.length || 0) > 0 ||
    (dbObj.examNotifications?.length || 0) > 0 ||
    (dbObj.notices?.length || 0) > 0;

  let backupCreated = false;
  if (hasExistingData) {
    try {
      createLocalBackupSnapshot(dbObj, {
        label: 'Auto Pre-Clear Safety Snapshot',
        reason: 'pre_restore',
        createdBy: admin.fullName,
      });
      backupCreated = true;
    } catch {
      // Do not block one-click clear if snapshot storage quota is full
    }
  }

  dbObj.settings.isWorkspaceEmptyCleared = true;
  dbObj.departments = [];
  dbObj.classes = [];
  dbObj.sections = [];
  dbObj.teachers = [];
  dbObj.rooms = [];
  dbObj.subjects = [];
  dbObj.timetable = [];
  dbObj.unscheduledSubjects = [];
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
  appendAuditLog(
    dbObj,
    admin,
    'CLEAR_UNIVERSITY_WORKSPACE',
    'system',
    backupCreated
      ? 'Cleared all previous university data (auto safety snapshot saved) for fresh CSV/JSON import.'
      : 'Cleared all previous university data to empty workspace for fresh CSV/JSON import.',
    null,
    null
  );
  saveLocalDb(dbObj, 'state');
  return { ok: true, backupCreated, ...buildPublicAppState(dbObj) };
}

function dispatchUnpaidExamFeeAlerts(
  dbObj: CampusGridDatabase,
  admin: AdminContext,
  unpaidStudents: StoredStudentRecord[],
  examLabel: string,
  nowIso: string
): number {
  const activeUnpaid = unpaidStudents.filter((s) => s.feeStatus !== 'Paid' && s.status !== 'Graduated');
  if (activeUnpaid.length === 0) return 0;

  const logSlice = activeUnpaid.slice(0, 600);
  const nowTs = Date.now();
  const logs: NotificationLogEntry[] = logSlice.map((stu, idx) => ({
    id: `ntf-exfee-${nowTs}-${idx}-${randomHex(2)}`,
    recipientRole: 'STUDENT',
    recipientId: stu.id,
    recipientName: `${stu.name} (${stu.rollNumber})`,
    recipientEmail: stu.email,
    departmentId: stu.departmentId,
    eventType: 'FEE_ALERT',
    subject: `URGENT: Fee Not Paid — ${examLabel}`,
    message: `URGENT FEE ALERT for ${stu.name} (${stu.rollNumber}): ${examLabel} has been published, but your semester fee of PKR ${stu.feeAmount.toLocaleString()} (Challan #${stu.challanNumber}) is Unpaid. Please clear your fee immediately to unlock your Exam Date Sheet and Roll Number Slip.`,
    deliveryStatus: 'queued_no_smtp',
    deliveryMode: 'outbox',
    errorMessage: null,
    actorName: admin.fullName,
    createdAt: nowIso,
  }));

  dbObj.notificationLogs = [...logs, ...dbObj.notificationLogs].slice(0, 600);

  const uniqueDepts = Array.from(new Set(activeUnpaid.map((s) => s.departmentId)));
  const alertDeptId = uniqueDepts.length === 1 ? uniqueDepts[0] : null;
  const urgentMsg = `URGENT FEE ALERT: ${examLabel} published. ${activeUnpaid.length} student(s) currently have Unpaid fee status — please clear your tuition challan immediately to unlock your Exam Date Sheet & Roll Number Slip.`;
  dbObj.mobileAlerts = [
    {
      id: `mba-exfee-${Date.now()}-${randomHex(2)}`,
      title: `URGENT: Fee Not Paid · ${examLabel}`,
      message: urgentMsg,
      category: 'fee' as const,
      departmentId: alertDeptId,
      targetRole: 'Students' as const,
      whatsappText: urgentMsg,
      createdBy: admin.fullName,
      createdAt: nowIso,
    },
    ...(dbObj.mobileAlerts || []),
  ].slice(0, 200);

  return activeUnpaid.length;
}

function autoProvisionPromotedSubjectsAndMatchTeachers(
  dbObj: CampusGridDatabase,
  targetDeptIds?: string[]
): { clonedSubjectsCount: number; matchedTeachersCount: number } {
  const deptFilter = targetDeptIds && targetDeptIds.length > 0 ? new Set(targetDeptIds) : null;
  const activeStudents = (dbObj.students || []).filter(
    (s) => s.status !== 'Graduated' && (!deptFilter || deptFilter.has(s.departmentId))
  );

  // 1. Ensure every active promoted cohort has subjects assigned for its (departmentId, semester, shift, section)
  let clonedSubjectsCount = 0;
  const cohortMap = new Map<
    string,
    { departmentId: string; semester: number; shift: ShiftType; section: string; count: number }
  >();
  for (const stu of activeStudents) {
    const secName = normalizeSectionName(stu.section || 'A');
    const shift = normalizeSubjectShift(stu.shift);
    const key = `${stu.departmentId}|${stu.semester}|${shift}|${secName}`;
    const existing = cohortMap.get(key);
    if (existing) {
      existing.count++;
    } else {
      cohortMap.set(key, {
        departmentId: stu.departmentId,
        semester: stu.semester,
        shift,
        section: secName,
        count: 1,
      });
    }
  }

  for (const cohort of cohortMap.values()) {
    const alreadyHasSubjects = dbObj.subjects.some(
      (sub) =>
        isSubjectAssignedToDepartment(sub, cohort.departmentId) &&
        sub.semester === cohort.semester &&
        normalizeSubjectShift(sub.shift) === cohort.shift &&
        normalizeSectionName(sub.section) === cohort.section
    );
    if (alreadyHasSubjects) continue;

    // Look for template subjects in the same department & semester (prefer same shift first)
    const templateCandidates = dbObj.subjects.filter(
      (sub) =>
        isSubjectAssignedToDepartment(sub, cohort.departmentId) &&
        sub.semester === cohort.semester
    );
    if (templateCandidates.length === 0) continue;

    const seenBaseCodes = new Set<string>();
    const preferredTemplates = [
      ...templateCandidates.filter((s) => normalizeSubjectShift(s.shift) === cohort.shift),
      ...templateCandidates.filter((s) => normalizeSubjectShift(s.shift) !== cohort.shift),
    ];

    const link = resolveSubjectClassSectionLink(dbObj, {
      departmentId: cohort.departmentId,
      semester: cohort.semester,
      shift: cohort.shift,
      section: cohort.section,
      enrolledStudents: Math.max(10, cohort.count),
    });

    for (const tpl of preferredTemplates) {
      const codeKey = tpl.code.trim().toUpperCase();
      if (seenBaseCodes.has(codeKey)) continue;
      seenBaseCodes.add(codeKey);
      const cloned: Subject = {
        ...tpl,
        id: `sub-auto-${Date.now()}-${randomHex(3)}`,
        departmentId: cohort.departmentId,
        classId: link.classId,
        sectionId: link.sectionId,
        semester: cohort.semester,
        shift: cohort.shift,
        section: cohort.section,
        enrolledStudents: Math.max(tpl.enrolledStudents || 30, cohort.count),
        teacherId: '', // Will be matched below using saved teacher subject preferences
      };
      dbObj.subjects.push(cloned);
      clonedSubjectsCount++;
    }
  }

  // 2. Match unassigned subjects to teachers across ALL departments using saved Preferred Subjects (exact > partial, 1st > 2nd > 3rd > rest)
  const normKey = (v: string) =>
    v
      .trim()
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const teacherLoad = new Map<string, number>();
  for (const sub of dbObj.subjects) {
    if (sub.teacherId && sub.teacherId !== '__TBA__') {
      teacherLoad.set(sub.teacherId, (teacherLoad.get(sub.teacherId) || 0) + (sub.lecturesPerWeek || 3));
    }
  }

  let matchedTeachersCount = 0;
  for (const sub of dbObj.subjects) {
    if (
      deptFilter &&
      !Array.from(deptFilter).some((id) => isSubjectAssignedToDepartment(sub, id))
    ) {
      continue;
    }
    const hasValidTeacher = Boolean(
      sub.teacherId &&
        sub.teacherId !== '__TBA__' &&
        dbObj.teachers.some((t) => t.id === sub.teacherId)
    );
    if (hasValidTeacher) continue;

    const subShift = normalizeSubjectShift(sub.shift);
    const subNameKey = normKey(sub.name);
    const subCodeKey = normKey(sub.code);
    const subReq = sub.lecturesPerWeek || 3;

    // Search across ALL university departments (do NOT block by home department mismatch)
    const eligible = dbObj.teachers.filter((t) => {
      const tShift = normalizeTeacherShift(t.shift);
      return tShift === 'Both' || tShift === subShift;
    });
    if (eligible.length === 0) continue;

    let bestTeacher: Teacher | null = null;
    let bestScore = -Infinity;

    for (const t of eligible) {
      const orderedChoices = Array.from(
        new Set([
          ...(t.preferredSubjectChoices || []),
          ...(t.preferredSubjects || []),
        ])
      )
        .map(normKey)
        .filter(Boolean);

      let score = 0;
      const exactIdx = orderedChoices.findIndex(
        (pref) => pref === subNameKey || pref === subCodeKey
      );
      const partialIdx =
        exactIdx !== -1
          ? -1
          : orderedChoices.findIndex(
              (pref) =>
                (pref.length >= 4 && subNameKey.includes(pref)) ||
                (subNameKey.length >= 4 && pref.includes(subNameKey))
            );
      const choiceIdx = exactIdx !== -1 ? exactIdx : partialIdx;
      const isExactMatch = exactIdx !== -1;

      if (choiceIdx === 0) score += 1000;
      else if (choiceIdx === 1) score += 750;
      else if (choiceIdx === 2) score += 550;
      else if (choiceIdx >= 3) score += 350;

      if (isExactMatch) score += 250;

      // Cross-department preference matches MUST never be blocked or outranked by home-dept mismatch.
      // Use home department as a tie-breaker when preference rank matches, or fallback when no teacher preferred this subject.
      if (t.departmentId === sub.departmentId) {
        score += choiceIdx !== -1 ? 15 : 150;
      }

      const maxWeek = t.maxLecturesPerWeek ?? (t.shift === 'Both' ? 16 : 12);
      const curLoad = teacherLoad.get(t.id) || 0;
      const remaining = maxWeek - curLoad;
      if (remaining >= subReq) score += 80;
      score += remaining * 3;

      if (score > bestScore) {
        bestScore = score;
        bestTeacher = t;
      }
    }

    if (bestTeacher) {
      sub.teacherId = bestTeacher.id;
      teacherLoad.set(bestTeacher.id, (teacherLoad.get(bestTeacher.id) || 0) + subReq);
      matchedTeachersCount++;
    }
  }

  return { clonedSubjectsCount, matchedTeachersCount };
}

export async function selectiveDeleteDataApi(
  token: string,
  selection: SelectiveDeleteOptions
): Promise<{
  ok: boolean;
  deletedCategories: string[];
  summary: string;
  backupCreated: boolean;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);

  const anySelected = Object.values(selection).some(Boolean);
  if (!anySelected) {
    throw new Error('Please select at least one category to delete.');
  }

  let backupCreated = false;
  try {
    createLocalBackupSnapshot(dbObj, {
      label: 'Auto Pre-Delete Safety Snapshot',
      reason: 'pre_restore',
      createdBy: admin.fullName,
    });
    backupCreated = true;
  } catch {
    // Do not block selective deletion if storage quota is tight
  }

  dbObj.settings.isWorkspaceEmptyCleared = true;
  const deletedCategories: string[] = [];

  if (selection.teachers) {
    dbObj.teachers = [];
    dbObj.teacherFeedback = [];
    deletedCategories.push('Teachers & Their Preferences');
  }
  if (selection.students) {
    dbObj.students = [];
    dbObj.studentSessions = [];
    dbObj.courseRegistrations = [];
    dbObj.attendanceRecords = [];
    dbObj.qrSessions = [];
    dbObj.examSeatingPlan = [];
    for (const sec of dbObj.sections) {
      sec.students = [];
    }
    deletedCategories.push('Students');
  }
  if (selection.departmentsAndSections) {
    dbObj.departments = [];
    dbObj.classes = [];
    dbObj.sections = [];
    dbObj.adminUsers = dbObj.adminUsers.filter((a) => a.role === 'SUPER_ADMIN');
    dbObj.adminSessions = dbObj.adminSessions.filter((s) => s.role === 'SUPER_ADMIN');
    deletedCategories.push('Departments & Sections');
  }
  if (selection.subjectsAndLabs) {
    dbObj.subjects = [];
    dbObj.rooms = dbObj.rooms.filter((r) => r.type === 'Lecture Hall');
    deletedCategories.push('Subjects & Labs');
  }
  if (selection.timetable) {
    dbObj.timetable = [];
    dbObj.unscheduledSubjects = [];
    dbObj.absentRecords = [];
    dbObj.timetableMedia = [];
    deletedCategories.push('Weekly Timetable');
  }
  if (selection.exams) {
    dbObj.examNotifications = [];
    dbObj.examSeatingPlan = [];
    dbObj.examMedia = [];
    deletedCategories.push('Exam Schedule');
  }

  const summary = `Deleted: ${deletedCategories.join(', ')}. All unchecked items remained intact.${backupCreated ? ' A safety snapshot was saved in Backup & Recovery.' : ''}`;

  bumpVersion(dbObj);
  appendAuditLog(dbObj, admin, 'SELECTIVE_DELETE_DATA', 'system', summary, null, null);
  saveLocalDb(dbObj, 'state');

  return {
    ok: true,
    deletedCategories,
    summary,
    backupCreated,
    ...buildPublicAppState(dbObj),
  };
}

export async function promoteStudentsApi(
  token: string,
  scope: {
    mode: 'all' | 'cohort';
    departmentId?: string;
    semester?: number;
    section?: string;
    autoAssignAndSchedule?: boolean;
  }
): Promise<{
  ok: boolean;
  promotedCount: number;
  graduatedCount: number;
  notifiedCount: number;
  scheduledCount?: number;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);

  const nowIso = new Date().toISOString();
  const newDueDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const year = new Date().getFullYear();

  const targets = (dbObj.students || []).filter((stu) => {
    if (stu.status === 'Graduated') return false;
    if (admin.rbacRole !== 'SUPER_ADMIN' && !admin.isRegistrar && !canAccessDepartment(admin, stu.departmentId)) {
      return false;
    }
    if (scope.mode === 'cohort') {
      if (scope.departmentId && scope.departmentId !== 'all' && stu.departmentId !== scope.departmentId) {
        return false;
      }
      if (scope.semester && stu.semester !== scope.semester) {
        return false;
      }
      if (
        scope.section &&
        scope.section !== 'All' &&
        (stu.section || 'A').toUpperCase() !== scope.section.toUpperCase()
      ) {
        return false;
      }
    }
    return true;
  });

  if (targets.length === 0) {
    throw new Error('No active students found matching the selected promotion scope.');
  }

  let promotedCount = 0;
  let graduatedCount = 0;
  const affectedDeptIds = new Set<string>();
  const newLogs: NotificationLogEntry[] = [];
  const linkCache = new Map<string, { classId: string; sectionId: string }>();
  const MAX_NEW_LOGS = 600;
  const promoTs = Date.now();
  const movedAnySection = new Set<string>();

  for (let idx = 0; idx < targets.length; idx++) {
    const stu = targets[idx];
    affectedDeptIds.add(stu.departmentId);

    if (stu.semester >= 8) {
      stu.status = 'Graduated';
      graduatedCount++;
      if (newLogs.length < MAX_NEW_LOGS) {
        newLogs.push({
          id: `ntf-grad-${promoTs}-${idx}-${randomHex(2)}`,
          recipientRole: 'STUDENT',
          recipientId: stu.id,
          recipientName: `${stu.name} (${stu.rollNumber})`,
          recipientEmail: stu.email,
          departmentId: stu.departmentId,
          eventType: 'GENERAL_ANNOUNCEMENT',
          subject: `Congratulations! Marked Graduated / Alumni (${stu.rollNumber})`,
          message: `Dear ${stu.name}, congratulations on completing Semester ${stu.semester}! Your account status has been updated to Graduated / Alumni.`,
          deliveryStatus: 'queued_no_smtp',
          deliveryMode: 'outbox',
          errorMessage: null,
          actorName: admin.fullName,
          createdAt: nowIso,
        });
      }
    } else {
      const nextSem = stu.semester + 1;
      const shift = normalizeSubjectShift(stu.shift);
      const secName = normalizeSectionName(stu.section || 'A');
      const cacheKey = `${stu.departmentId}|${nextSem}|${shift}|${secName}`;
      let link = linkCache.get(cacheKey);
      if (!link) {
        link = resolveSubjectClassSectionLink(dbObj, {
          departmentId: stu.departmentId,
          semester: nextSem,
          shift,
          section: secName,
          enrolledStudents: 1,
        });
        linkCache.set(cacheKey, link);
      }

      if (stu.sectionId) movedAnySection.add(stu.sectionId);
      movedAnySection.add(link.sectionId);

      stu.semester = nextSem;
      stu.classId = link.classId;
      stu.sectionId = link.sectionId;
      stu.section = secName;
      stu.feeStatus = 'Unpaid';
      stu.feePaidAt = null;
      stu.feeDueDate = newDueDate;
      stu.challanNumber = `CH-${year}-S${nextSem}-${String(1000 + ((idx * 37) % 8999))}`;
      promotedCount++;

      if (newLogs.length < MAX_NEW_LOGS) {
        newLogs.push({
          id: `ntf-promo-${promoTs}-${idx}-${randomHex(2)}`,
          recipientRole: 'STUDENT',
          recipientId: stu.id,
          recipientName: `${stu.name} (${stu.rollNumber})`,
          recipientEmail: stu.email,
          departmentId: stu.departmentId,
          eventType: 'FEE_ALERT',
          subject: `Promoted to Semester ${nextSem} — New Fee Status: Unpaid`,
          message: `Congratulations ${stu.name} (${stu.rollNumber})! You have been promoted to Semester ${nextSem} (Section ${secName}, ${shift}). Your new semester fee status is Unpaid (Challan #${stu.challanNumber}, PKR ${stu.feeAmount.toLocaleString()}, due ${newDueDate}). Please clear your fee to unlock Exam Date Sheets & Roll Number Slips.`,
          deliveryStatus: 'queued_no_smtp',
          deliveryMode: 'outbox',
          errorMessage: null,
          actorName: admin.fullName,
          createdAt: nowIso,
        });
      }
    }
  }

  // Single O(N) roster rebuild for all affected sections (prevents O(N^2) freezes on 7,000+ students)
  if (movedAnySection.size > 0) {
    const rosterBySec = new Map<string, SectionStudent[]>();
    for (const secId of movedAnySection) {
      rosterBySec.set(secId, []);
    }
    for (const stu of dbObj.students || []) {
      if (stu.status !== 'Graduated' && movedAnySection.has(stu.sectionId)) {
        rosterBySec.get(stu.sectionId)!.push({ id: stu.id, rollNumber: stu.rollNumber, name: stu.name });
      }
    }
    for (const sec of dbObj.sections) {
      const rebuilt = rosterBySec.get(sec.id);
      if (rebuilt !== undefined) {
        sec.students = rebuilt;
        sec.enrolledStudents = Math.max(sec.enrolledStudents || 0, rebuilt.length);
      }
    }
  }

  dbObj.notificationLogs = [...newLogs, ...dbObj.notificationLogs].slice(0, 600);

  const alertDept = affectedDeptIds.size === 1 ? Array.from(affectedDeptIds)[0] : null;
  const promoSummaryMsg = `SEMESTER PROMOTION COMPLETE: ${promotedCount} student(s) promoted to next semester (fee status reset to Unpaid)${graduatedCount > 0 ? ` and ${graduatedCount} Sem-8 student(s) marked Graduated / Alumni` : ''}. Promoted students must clear their new semester fee challan to unlock exam slips.`;
  dbObj.mobileAlerts = [
    {
      id: `mba-promo-${Date.now()}-${randomHex(2)}`,
      title: 'Semester Promotion & Fee Status Update',
      message: promoSummaryMsg,
      category: 'fee' as const,
      departmentId: alertDept,
      targetRole: 'Students' as const,
      whatsappText: promoSummaryMsg,
      createdBy: admin.fullName,
      createdAt: nowIso,
    },
    ...(dbObj.mobileAlerts || []),
  ].slice(0, 200);

  dbObj.notices = [
    {
      id: `not-promo-${Date.now()}-${randomHex(2)}`,
      title: 'Semester Promotion Completed — Fee Status Reset to Unpaid',
      body: promoSummaryMsg,
      category: 'Fee' as const,
      audience: 'Students' as const,
      departmentId: alertDept,
      isPinned: true,
      postedBy: admin.fullName,
      createdAt: nowIso,
    },
    ...(dbObj.notices || []),
  ].slice(0, 100);

  let scheduledCount: number | undefined;
  if (scope.autoAssignAndSchedule !== false && promotedCount > 0) {
    const deptIds = Array.from(affectedDeptIds);
    autoProvisionPromotedSubjectsAndMatchTeachers(dbObj, deptIds);
    const curState = buildPublicAppState(dbObj);
    const { timetable, verification } = generateTimetable({
      departments: curState.state.departments,
      semestersCount: curState.state.semestersCount,
      teachers: curState.state.teachers,
      rooms: curState.state.rooms,
      subjects: curState.state.subjects,
      timeSlots: getEffectiveTimeSlots(curState.state),
      seed: Date.now() % 1000000,
    });
    dbObj.timetable = timetable;
    dbObj.unscheduledSubjects = verification.unscheduledSubjects || [];
    scheduledCount = timetable.length;
  }

  dbObj.settings.isWorkspaceEmptyCleared = true;
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'PROMOTE_STUDENTS',
    'students',
    `Promoted ${promotedCount} student(s) (fee reset to Unpaid), marked ${graduatedCount} Graduated/Alumni, sent ${newLogs.length} notifications.${typeof scheduledCount === 'number' ? ` Generated ${scheduledCount} clash-free timetable slot(s).` : ''}`,
    null,
    alertDept
  );
  saveLocalDb(dbObj, 'notifications');

  return {
    ok: true,
    promotedCount,
    graduatedCount,
    notifiedCount: newLogs.length,
    scheduledCount,
    ...buildPublicAppState(dbObj),
  };
}

export async function createStudentApi(
  token: string,
  payload: {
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
  }
): Promise<{ student: StudentAccount; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);

  const name = payload.name?.trim();
  const rollNumber = payload.rollNumber?.trim().toUpperCase();
  if (!name || !rollNumber) {
    throw new Error('Student Name and Roll Number are required.');
  }
  const deptId = payload.departmentId?.trim();
  if (!deptId || !dbObj.departments.some((d) => d.id === deptId)) {
    throw new Error('Valid department is required.');
  }
  if (!canAccessDepartment(admin, deptId)) {
    throw new Error('You can only enroll students in your authorized department(s).');
  }

  const existing = (dbObj.students || []).some(
    (s) => s.rollNumber.toLowerCase() === rollNumber.toLowerCase()
  );
  if (existing) {
    throw new Error(`Student with roll number "${rollNumber}" already exists.`);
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
  const newStudent: StoredStudentRecord = {
    id: `stu-${Date.now()}-${randomHex(2)}`,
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
    passwordHash: hashPasswordLocal(payload.password?.trim() || computeStudentRollPassword(rollNumber, 1)),
  };

  dbObj.students = [newStudent, ...(dbObj.students || [])];
  const secIdx = dbObj.sections.findIndex((s) => s.id === link.sectionId);
  if (secIdx >= 0) {
    const existingList = dbObj.sections[secIdx].students || [];
    dbObj.sections[secIdx] = {
      ...dbObj.sections[secIdx],
      enrolledStudents: Math.max(dbObj.sections[secIdx].enrolledStudents, existingList.length + 1),
      students: [
        ...existingList,
        { id: newStudent.id, rollNumber: newStudent.rollNumber, name: newStudent.name },
      ],
    };
  }
  dbObj.settings.isWorkspaceEmptyCleared = true;

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'CREATE_STUDENT',
    'students',
    `Enrolled student ${newStudent.name} (${newStudent.rollNumber}) into Sem ${sem} Sec ${secName} (${feeStatus}).`,
    newStudent.id,
    deptId
  );
  saveLocalDb(dbObj, 'state');

  const { passwordHash: _ignored, ...publicStudent } = newStudent;
  return { student: publicStudent, ...buildPublicAppState(dbObj) };
}

// =========================================================================
// Expanded Modules: Multi-Campus, SaaS Rules, Admission URL & Paid Onboarding,
// Course Registration, Dynamic QR Attendance, Clash-Free Exam Datesheet & Seating,
// WhatsApp / Push Alerts & Emergency Mobile Admin Panel
// =========================================================================

export async function saveCampusApi(
  token: string,
  payload: { id?: string; code: string; name: string; city: string; address?: string; isActive?: boolean }
): Promise<{ campus: Campus; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);
  const code = payload.code.trim().toUpperCase();
  const name = payload.name.trim();
  const city = payload.city.trim() || 'Main City';
  if (!code || !name) {
    throw new Error('Campus code and name are required.');
  }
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
    const maxCampuses = dbObj.settings.saasPlan?.maxCampuses ?? 10;
    if (campuses.length >= maxCampuses) {
      throw new Error(`SaaS plan limit reached (${maxCampuses} campuses max). Upgrade plan to add more.`);
    }
    savedCampus = {
      id: `camp-${Date.now()}-${randomHex(2)}`,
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
  appendAuditLog(dbObj, admin, 'SAVE_CAMPUS', 'campuses', `Saved campus ${savedCampus.name} (${savedCampus.code}).`);
  saveLocalDb(dbObj, 'state');
  return { campus: savedCampus, ...buildPublicAppState(dbObj) };
}

export async function deleteCampusApi(
  token: string,
  campusId: string
): Promise<{ ok: boolean; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireSuperAdminCtx(dbObj, token);
  const campuses = dbObj.campuses || [];
  if (campuses.length <= 1) {
    throw new Error('At least one active university campus is required.');
  }
  dbObj.campuses = campuses.filter((c) => c.id !== campusId);
  bumpVersion(dbObj);
  appendAuditLog(dbObj, admin, 'DELETE_CAMPUS', 'campuses', `Removed campus ${campusId}.`);
  saveLocalDb(dbObj, 'state');
  return { ok: true, ...buildPublicAppState(dbObj) };
}

export async function toggleAdmissionsAndPortalUrlApi(
  token: string,
  payload: { admissionsOpen?: boolean; admissionPortalUrl?: string; meritListUrl?: string }
): Promise<{ version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const validateUrl = (raw: string | undefined): string | undefined => {
    if (raw === undefined) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Only http:// or https:// URLs are allowed.');
      }
      return trimmed;
    } catch {
      throw new Error('External URL must start with http:// or https://');
    }
  };
  if (payload.admissionsOpen !== undefined) {
    dbObj.settings.admissionsOpen = Boolean(payload.admissionsOpen);
  }
  const safeAdmUrl = validateUrl(payload.admissionPortalUrl);
  const safeMeritUrl = validateUrl(payload.meritListUrl);
  if (safeAdmUrl !== undefined) {
    dbObj.settings.admissionPortalUrl = safeAdmUrl;
  }
  if (safeMeritUrl !== undefined) {
    dbObj.settings.meritListUrl = safeMeritUrl;
  }
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_ADMISSION_PORTAL',
    'admissions',
    `Admissions ${dbObj.settings.admissionsOpen ? 'OPENED' : 'CLOSED'} · Portal URL: ${dbObj.settings.admissionPortalUrl || 'Internal'} · Merit URL: ${dbObj.settings.meritListUrl || 'None'}.`
  );
  saveLocalDb(dbObj, 'state');
  return buildPublicAppState(dbObj);
}

export async function importAdmissionsFromUrlOrTextApi(
  token: string,
  payload: { url?: string; urlKind?: 'admission' | 'merit'; rawPayload?: string; defaultDepartmentId?: string }
): Promise<{ importedCount: number; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  let textToParse = payload.rawPayload?.trim() || '';
  const targetUrl =
    payload.url?.trim() ||
    (payload.urlKind === 'merit'
      ? dbObj.settings.meritListUrl || dbObj.settings.admissionPortalUrl || ''
      : dbObj.settings.admissionPortalUrl || dbObj.settings.meritListUrl || '');
  if (!textToParse && targetUrl) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(targetUrl);
    } catch {
      throw new Error('External Admission / Merit List URL must be a valid http:// or https:// URL.');
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('Only http:// and https:// URLs are supported.');
    }
    try {
      const resp = await fetch(parsedUrl.toString());
      if (!resp.ok) {
        throw new Error(`Portal URL responded with HTTP ${resp.status}`);
      }
      textToParse = await resp.text();
    } catch (err) {
      throw new Error(
        `Could not fetch External URL directly (${err instanceof Error ? err.message : 'CORS/network blocked'}). Paste the JSON/CSV payload or upload a file instead.`
      );
    }
  }
  const fallbackDeptId =
    payload.defaultDepartmentId || dbObj.departments[0]?.id || 'dept-cs';
  const parsedList = parseAdmissionsFromPayload(textToParse, fallbackDeptId, dbObj.departments);
  if (parsedList.length === 0) {
    throw new Error('No valid applicant rows found in Admission Portal / Merit List payload.');
  }

  const nowIso = new Date().toISOString();
  const existingCount = dbObj.admissions?.length || 0;
  const created: AdmissionApplication[] = parsedList.map((item, idx) => {
    const pct = item.totalMarks > 0 ? Math.round((item.marksObtained / item.totalMarks) * 10000) / 100 : 0;
    const tracking = item.trackingId?.trim() || `TRK-2026-${String(existingCount + idx + 101).padStart(4, '0')}`;
    return {
      id: `adm-url-${Date.now()}-${idx}-${randomHex(2)}`,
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

  if (targetUrl) {
    if (payload.urlKind === 'merit') {
      dbObj.settings.meritListUrl = targetUrl;
    } else {
      dbObj.settings.admissionPortalUrl = targetUrl;
    }
  }
  dbObj.admissions = [...created, ...(dbObj.admissions || [])];
  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'IMPORT_ADMISSIONS_PORTAL',
    'admissions',
    `Fetched ${created.length} student records from ${targetUrl || 'pasted JSON/CSV payload'}.`
  );
  saveLocalDb(dbObj, 'state');
  return { importedCount: created.length, ...buildPublicAppState(dbObj) };
}

export async function markAdmissionFeePaidAndOnboardApi(
  token: string,
  applicationId: string
): Promise<{
  application: AdmissionApplication;
  student: StudentAccount;
  semesterPackage: SemesterPackageSummary;
  mobileAlert: MobilePushAlert;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const targetApp = (dbObj.admissions || []).find((a) => a.id === applicationId);
  if (!targetApp) {
    throw new Error('Admission application not found.');
  }
  if (!canAccessDepartment(admin, targetApp.departmentId)) {
    throw new Error('Unauthorized department for admission onboarding.');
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
    actorName: admin.fullName,
  });

  dbObj.classes = result.classes;
  dbObj.sections = result.sections;
  dbObj.admissions = (dbObj.admissions || []).map((a) =>
    a.id === result.application.id ? result.application : a
  );

  const genPass = computeStudentRollPassword(result.student.rollNumber, 1);
  const passHash = hashPasswordLocal(genPass);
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
        passwordHash: s.passwordHash || hashPasswordLocal(pw),
      };
    });
  }

  dbObj.mobileAlerts = [result.mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);
  const onboardingLog: NotificationLogEntry = {
    id: `ntf-onb-${Date.now()}-${randomHex(2)}`,
    recipientRole: 'STUDENT',
    recipientId: result.student.id,
    recipientName: `${result.student.name} (${result.student.rollNumber})`,
    recipientEmail: result.student.email,
    departmentId: result.student.departmentId,
    eventType: 'ADMISSION_ONBOARDING',
    subject: `Admission Confirmed & Portal Activated: ${result.student.rollNumber}`,
    message: result.mobileAlert.message,
    deliveryStatus: 'queued_no_smtp',
    deliveryMode: 'outbox',
    errorMessage: null,
    actorName: admin.fullName,
    createdAt: result.mobileAlert.createdAt,
  };
  dbObj.notificationLogs = [onboardingLog, ...dbObj.notificationLogs].slice(0, 600);

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'ONBOARD_PAID_ADMISSION',
    'admissions',
    `Verified Fee Paid for ${result.student.name}; assigned Roll No ${result.student.rollNumber}, Section ${result.student.section}, & dispatched semester package + mobile alert.`,
    result.application.id,
    result.student.departmentId
  );
  saveLocalDb(dbObj, 'state');

  return {
    application: result.application,
    student: result.student,
    semesterPackage: result.semesterPackage,
    mobileAlert: result.mobileAlert,
    ...buildPublicAppState(dbObj),
  };
}

export async function saveStudentCourseRegistrationApi(payload: {
  studentId: string;
  selectedCourses: Array<{ subjectId: string; tag: CourseRegistrationTag }>;
  maxCreditHours?: number;
}): Promise<{
  registration: StudentCourseRegistration;
  portal: StudentPortalData;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const stu = (dbObj.students || []).find(
    (s) => s.id === payload.studentId || s.rollNumber === payload.studentId
  );
  if (!stu) {
    throw new Error('Student account not found.');
  }

  const check = validateAndBuildCourseRegistration({
    studentId: stu.id,
    academicTerm: dbObj.settings.academicTerm || 'Fall 2026',
    subjects: dbObj.subjects,
    selectedCourses: payload.selectedCourses,
    maxCreditHours: payload.maxCreditHours ?? 21,
  });

  if (!check.ok) {
    throw new Error(check.error);
  }

  const others = (dbObj.courseRegistrations || []).filter((r) => r.studentId !== stu.id);
  dbObj.courseRegistrations = [check.registration, ...others];
  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');

  const { passwordHash: _ignored, ...safeStudent } = stu;
  const portal = buildStudentPortalSnapshot({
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

  return {
    registration: check.registration,
    portal,
    ...buildPublicAppState(dbObj),
  };
}

export async function updateStudentAcademicTagApi(
  token: string,
  payload: {
    studentId: string;
    academicTag: CourseRegistrationTag;
    retakeSubjectIds?: string[];
  }
): Promise<{ student: StudentAccount; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const stu = (dbObj.students || []).find(
    (s) => s.id === payload.studentId || s.rollNumber === payload.studentId
  );
  if (!stu) {
    throw new Error('Student account not found.');
  }
  if (!canAccessDepartment(admin, stu.departmentId)) {
    throw new Error('Unauthorized department for updating student registration tag.');
  }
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

  // Keep courseRegistrations synced as Admin-allotted read-only HEC record
  const exactSectionSubs = dbObj.subjects.filter(
    (s) =>
      isSubjectAssignedToDepartment(s, stu.departmentId) &&
      s.semester === stu.semester &&
      (s.section || 'A') === (stu.section || 'A') &&
      s.shift === stu.shift
  );
  const shiftFallbackSubs =
    exactSectionSubs.length > 0
      ? exactSectionSubs
      : dbObj.subjects.filter(
          (s) =>
            isSubjectAssignedToDepartment(s, stu.departmentId) &&
            s.semester === stu.semester &&
            s.shift === stu.shift
        );
  const rawSectionSubs =
    shiftFallbackSubs.length > 0
      ? shiftFallbackSubs
      : dbObj.subjects.filter(
          (s) => isSubjectAssignedToDepartment(s, stu.departmentId) && s.semester === stu.semester
        );
  const seenSubCodes = new Set<string>();
  const sectionSubs = rawSectionSubs.filter((s) => {
    const key = `${s.code}|${s.semester}`;
    if (seenSubCodes.has(key)) return false;
    seenSubCodes.add(key);
    return true;
  });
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
    maxCreditHours: 27,
  });
  if (reg.ok) {
    dbObj.courseRegistrations = [
      reg.registration,
      ...(dbObj.courseRegistrations || []).filter((r) => r.studentId !== stu.id),
    ];
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'UPDATE_STUDENT_ACADEMIC_TAG',
    'students',
    `Admin tagged ${stu.rollNumber} (${stu.name}) as ${nextTag}${nextRetakes.length ? ` with ${nextRetakes.length} extra repeat/improve course(s)` : ''}.`,
    stu.id,
    stu.departmentId
  );
  saveLocalDb(dbObj, 'state');
  const { passwordHash: _ignored, ...safeStudent } = stu;
  return { student: safeStudent, ...buildPublicAppState(dbObj) };
}

export async function createQrAttendanceSessionApi(payload: {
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
}): Promise<{ qrSession: QrAttendanceSession; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const teacher = dbObj.teachers.find((t) => t.id === payload.teacherId);
  const sub = dbObj.subjects.find((s) => s.id === payload.subjectId);
  if (!sub) {
    throw new Error('Select a valid subject to generate an anti-proxy QR session.');
  }

  const rotationSeconds = Math.max(15, Math.min(60, Math.round(Number(payload.rotationSeconds) || 25)));
  const now = Date.now();
  const token = normalizeQrToken(
    `CG-${sub.code.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6)}-${randomHex(3).toUpperCase()}`
  );

  const qrSession: QrAttendanceSession = {
    id: `qr-${now}-${randomHex(2)}`,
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

  // Replace previous active QR token from the same teacher+subject+slot so old tokens invalidate
  const existingMerged = mergeActiveQrSessions(dbObj.qrSessions, loadActiveQrSessionsFromStorage());
  const filtered = existingMerged
    .filter(
      (q) =>
        !(
          q.teacherId === qrSession.teacherId &&
          q.subjectId === qrSession.subjectId &&
          q.section === qrSession.section
        )
    )
    .slice(0, 30);

  dbObj.qrSessions = [qrSession, ...filtered];
  saveActiveQrSessionsToStorage(dbObj.qrSessions);
  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');
  return { qrSession, ...buildPublicAppState(dbObj) };
}

export async function scanQrAttendanceTokenApi(payload: {
  token: string;
  studentId?: string;
  rollNumber?: string;
}): Promise<{
  qrSession: QrAttendanceSession;
  record: AttendanceRecord;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const rawToken = normalizeQrToken(payload.token);
  if (!rawToken) {
    throw new Error('Enter or scan a valid QR Attendance token.');
  }

  const allSessions = mergeActiveQrSessions(dbObj.qrSessions, loadActiveQrSessionsFromStorage());
  dbObj.qrSessions = allSessions;
  const qrSession = allSessions.find(
    (q) => normalizeQrToken(q.token) === rawToken || normalizeQrToken(q.id) === rawToken
  );
  if (!qrSession) {
    throw new Error('Invalid or superseded QR attendance code. Ask your teacher for the live QR code.');
  }
  const expiresMs = Date.parse(qrSession.expiresAt);
  if (!Number.isFinite(expiresMs) || Date.now() > expiresMs + QR_GRACE_WINDOW_MS) {
    throw new Error('Anti-Proxy Block: This QR code has expired! Scan the newly refreshed QR code in class.');
  }

  const rollNorm = String(payload.rollNumber || '').trim().toLowerCase();
  const stu = (dbObj.students || []).find(
    (s) =>
      (payload.studentId && s.id === payload.studentId) ||
      (rollNorm && s.rollNumber.trim().toLowerCase() === rollNorm)
  );
  if (!stu) {
    throw new Error('Student identity not found.');
  }

  const reg = (dbObj.courseRegistrations || []).find((r) => r.studentId === stu.id);
  const enrolledInSubject = Boolean(reg?.courses.some((c) => c.subjectId === qrSession.subjectId));
  const matchesCohort =
    (qrSession.sectionId && stu.sectionId === qrSession.sectionId) ||
    (stu.departmentId === qrSession.departmentId &&
      stu.semester === qrSession.semester &&
      String(stu.section || '').trim().toUpperCase() === String(qrSession.section || '').trim().toUpperCase()) ||
    Boolean(stu.admissionApplicationId && stu.departmentId === qrSession.departmentId);

  if (!matchesCohort && !enrolledInSubject) {
    throw new Error(
      `Section mismatch: This QR session is for ${qrSession.subjectCode} (Sem ${qrSession.semester} Sec ${qrSession.section}).`
    );
  }

  if (!qrSession.verifiedStudentIds.includes(stu.id)) {
    qrSession.verifiedStudentIds = [...qrSession.verifiedStudentIds, stu.id];
  }
  saveActiveQrSessionsToStorage(dbObj.qrSessions);

  // Upsert student Present status in attendanceRecords
  const existingIdx = (dbObj.attendanceRecords || []).findIndex(
    (r) =>
      r.date === qrSession.date &&
      r.subjectId === qrSession.subjectId &&
      r.slotIndex === qrSession.slotIndex &&
      ((qrSession.sectionId && r.sectionId === qrSession.sectionId) ||
        (r.departmentId === qrSession.departmentId &&
          r.semester === qrSession.semester &&
          r.section === qrSession.section))
  );

  let record: AttendanceRecord;
  if (existingIdx >= 0) {
    const existing = dbObj.attendanceRecords![existingIdx];
    const hasStu = existing.entries.some((e) => e.studentId === stu.id || e.rollNumber === stu.rollNumber);
    const updatedEntries: AttendanceEntryItem[] = hasStu
      ? existing.entries.map((e) =>
          e.studentId === stu.id || e.rollNumber === stu.rollNumber
            ? { ...e, status: 'Present' }
            : e
        )
      : [
          ...existing.entries,
          { studentId: stu.id, rollNumber: stu.rollNumber, studentName: stu.name, status: 'Present' },
        ];
    record = { ...existing, entries: updatedEntries };
    dbObj.attendanceRecords![existingIdx] = record;
  } else {
    const cohortStudents = (dbObj.students || []).filter(
      (s) =>
        (qrSession.sectionId && s.sectionId === qrSession.sectionId) ||
        (s.departmentId === qrSession.departmentId &&
          s.semester === qrSession.semester &&
          s.section === qrSession.section)
    );
    const entries: AttendanceEntryItem[] =
      cohortStudents.length > 0
        ? cohortStudents.map((s) => ({
            studentId: s.id,
            rollNumber: s.rollNumber,
            studentName: s.name,
            status: s.id === stu.id ? 'Present' : 'Absent',
          }))
        : [{ studentId: stu.id, rollNumber: stu.rollNumber, studentName: stu.name, status: 'Present' }];
    record = {
      id: `att-qr-${Date.now()}-${randomHex(2)}`,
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
      entries,
      markedBy: `QR Verified (${qrSession.teacherName})`,
      createdAt: new Date().toISOString(),
    };
    dbObj.attendanceRecords = [record, ...(dbObj.attendanceRecords || [])];
  }

  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');
  return { qrSession, record, ...buildPublicAppState(dbObj) };
}

export async function autoGenerateExamDatesheetApi(
  token: string,
  payload: {
    examType: 'Midterm' | 'Final' | 'Practical';
    startDate: string;
    departmentId?: string;
    replaceExisting?: boolean;
  }
): Promise<{
  exams: ExamNotification[];
  seatingPlan: ExamSeatingEntry[];
  notifiedPaidCount: number;
  skippedUnpaidCount: number;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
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
    actorName: admin.fullName,
    departmentId: payload.departmentId,
  });

  if (payload.replaceExisting !== false) {
    if (payload.departmentId && payload.departmentId !== 'all') {
      dbObj.examNotifications = [
        ...generated.exams,
        ...(dbObj.examNotifications || []).filter((e) => e.departmentId !== payload.departmentId),
      ];
      dbObj.examSeatingPlan = [
        ...generated.seatingPlan,
        ...(dbObj.examSeatingPlan || []).filter((s) => s.departmentId !== payload.departmentId),
      ];
    } else {
      dbObj.examNotifications = generated.exams;
      dbObj.examSeatingPlan = generated.seatingPlan;
    }
  } else {
    dbObj.examNotifications = [...generated.exams, ...(dbObj.examNotifications || [])];
    dbObj.examSeatingPlan = [...generated.seatingPlan, ...(dbObj.examSeatingPlan || [])];
  }

  const scopedStudents = publicStudents.filter((s) =>
    payload.departmentId && payload.departmentId !== 'all' ? s.departmentId === payload.departmentId : true
  );
  const paidStudents = scopedStudents.filter((s) => s.feeStatus === 'Paid');
  const skippedUnpaidCount = scopedStudents.length - paidStudents.length;
  const nowIso = new Date().toISOString();

  const logs: NotificationLogEntry[] = paidStudents.map((stu) => ({
    id: `ntf-ds-${Date.now()}-${randomHex(2)}`,
    recipientRole: 'STUDENT',
    recipientId: stu.id,
    recipientName: `${stu.name} (${stu.rollNumber})`,
    recipientEmail: stu.email,
    departmentId: stu.departmentId,
    eventType: 'EXAM_NOTIFICATION',
    subject: `${payload.examType || 'Final'} Datesheet & Seating Plan Published`,
    message: `Your clash-free ${payload.examType || 'Final'} exam datesheet and room seating plan for Roll No ${stu.rollNumber} are now unlocked in your portal.`,
    deliveryStatus: 'queued_no_smtp',
    deliveryMode: 'outbox',
    errorMessage: null,
    actorName: admin.fullName,
    createdAt: nowIso,
  }));

  if (logs.length > 0) {
    dbObj.notificationLogs = [...logs, ...dbObj.notificationLogs].slice(0, 600);
  }

  // Send urgent "Fee Not Paid" alert to all unpaid students in scope when Midterm/Final datesheet is published
  const unpaidScoped = (dbObj.students || []).filter(
    (s) =>
      s.feeStatus !== 'Paid' &&
      s.status !== 'Graduated' &&
      (payload.departmentId && payload.departmentId !== 'all'
        ? s.departmentId === payload.departmentId
        : true)
  );
  if (unpaidScoped.length > 0) {
    dispatchUnpaidExamFeeAlerts(
      dbObj,
      admin,
      unpaidScoped,
      `${payload.examType || 'Final'} Exam Datesheet`,
      nowIso
    );
  }

  const scopedDeptId = payload.departmentId && payload.departmentId !== 'all' ? payload.departmentId : null;
  const examAutoMsg = `OFFICIAL EXAM DATESHEET & SEATING PLAN (${payload.examType || 'Final'}): ${generated.exams.length} clash-free exam papers starting ${payload.startDate || '2026-12-14'}. Unlocked for ${paidStudents.length} Fee-Paid students (${skippedUnpaidCount} Unpaid restricted).`;
  dbObj.mobileAlerts = [
    {
      id: `mba-exauto-${Date.now()}`,
      title: `${payload.examType || 'Final'} Exam Datesheet Published`,
      message: examAutoMsg,
      category: 'exam' as const,
      departmentId: scopedDeptId,
      targetRole: 'Students' as const,
      whatsappText: examAutoMsg,
      createdBy: admin.fullName,
      createdAt: nowIso,
    },
    ...(dbObj.mobileAlerts || []),
  ].slice(0, 200);

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'AUTO_GENERATE_EXAM_DATESHEET',
    'exams',
    `Auto-generated ${generated.exams.length} clash-free ${payload.examType} exams and ${generated.seatingPlan.length} Paid-student seating allocations (${skippedUnpaidCount} Unpaid excluded).`
  );
  saveLocalDb(dbObj, 'notifications');

  return {
    exams: generated.exams,
    seatingPlan: generated.seatingPlan,
    notifiedPaidCount: paidStudents.length,
    skippedUnpaidCount,
    ...buildPublicAppState(dbObj),
  };
}

export async function performEmergencyScheduleActionApi(
  token: string,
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
      }
): Promise<{ mobileAlert: MobilePushAlert; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminOrMobileEmergencyCtx(dbObj, token);
  const nowIso = new Date().toISOString();
  const slots = getEffectiveTimeSlots({ shiftConfig: dbObj.settings.shiftConfig });
  const slotLabel = (idx: number) => slots.find((s) => s.index === idx)?.label || `Slot #${idx + 1}`;

  let alert: MobilePushAlert;

  if (payload.action === 'cancel_class') {
    const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
    if (!entry) throw new Error('Scheduled class not found.');
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    const teacher = dbObj.teachers.find((t) => t.id === entry.teacherId);
    dbObj.timetable = dbObj.timetable.filter((e) => e.id !== payload.entryId);

    const msg = `CLASS CANCELED: ${sub?.code || entry.subjectId} (${sub?.name || 'Lecture'}) for Sem ${entry.semester} Sec ${entry.section || 'A'} on ${entry.day} (${slotLabel(entry.slotIndex)}) with ${teacher?.name || 'Faculty'} has been canceled.${payload.reason ? ` Note: ${payload.reason}` : ''}`;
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
      createdBy: admin.fullName,
      createdAt: nowIso,
    };
  } else if (payload.action === 'change_room') {
    const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
    if (!entry) throw new Error('Scheduled class not found.');
    const newRoom = dbObj.rooms.find((r) => r.id === payload.newRoomId);
    if (!newRoom) throw new Error('Selected target room not found.');
    const roomClash = dbObj.timetable.find(
      (e) =>
        e.id !== entry.id &&
        e.day === entry.day &&
        e.slotIndex === entry.slotIndex &&
        e.roomId === newRoom.id
    );
    if (roomClash) {
      throw new Error(`Room clash: ${newRoom.code} is already occupied at ${entry.day} ${slotLabel(entry.slotIndex)}.`);
    }
    const oldRoom = dbObj.rooms.find((r) => r.id === entry.roomId);
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    entry.roomId = newRoom.id;

    const msg = `ROOM CHANGED: ${sub?.code || 'Class'} (Sem ${entry.semester} Sec ${entry.section || 'A'}) on ${entry.day} (${slotLabel(entry.slotIndex)}) moved from ${oldRoom?.code || 'previous room'} to ${newRoom.code} (${newRoom.name}).`;
    alert = {
      id: `mba-rm-${Date.now()}`,
      title: `Room Changed · ${sub?.code || 'Class'} -> ${newRoom.code}`,
      message: msg,
      category: 'room_change',
      departmentId: entry.departmentId,
      semester: entry.semester,
      section: entry.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: admin.fullName,
      createdAt: nowIso,
    };
  } else if (payload.action === 'assign_substitute') {
    const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
    if (!entry) throw new Error('Scheduled class not found.');
    const subTeacher = dbObj.teachers.find((t) => t.id === payload.substituteTeacherId);
    if (!subTeacher) throw new Error('Substitute teacher not found.');
    const teacherBusy = dbObj.timetable.find(
      (e) =>
        e.id !== entry.id &&
        e.day === entry.day &&
        e.slotIndex === entry.slotIndex &&
        e.teacherId === subTeacher.id
    );
    if (teacherBusy) {
      throw new Error(`${subTeacher.name} already has another class on ${entry.day} ${slotLabel(entry.slotIndex)}.`);
    }
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    const origTeacher = dbObj.teachers.find((t) => t.id === (entry.originalTeacherId || entry.teacherId));
    entry.originalTeacherId = entry.originalTeacherId || entry.teacherId;
    entry.teacherId = subTeacher.id;
    entry.isSubstitute = true;

    const msg = `SUBSTITUTE ASSIGNED: ${subTeacher.name} will take ${sub?.code || 'Class'} (Sem ${entry.semester} Sec ${entry.section || 'A'}) on ${entry.day} (${slotLabel(entry.slotIndex)}) instead of ${origTeacher?.name || 'Faculty'}.`;
    alert = {
      id: `mba-sub-${Date.now()}`,
      title: `Substitute: ${subTeacher.name} (${sub?.code || 'Class'})`,
      message: msg,
      category: 'schedule_change',
      departmentId: entry.departmentId,
      semester: entry.semester,
      section: entry.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: admin.fullName,
      createdAt: nowIso,
    };
  } else if (payload.action === 'reschedule_class') {
    const entry = dbObj.timetable.find((e) => e.id === payload.entryId);
    if (!entry) throw new Error('Scheduled class not found.');
    const targetDay = payload.newDay;
    const targetSlot = Number(payload.newSlotIndex);
    const targetRoomId = payload.newRoomId?.trim() || entry.roomId;
    const room = dbObj.rooms.find((r) => r.id === targetRoomId);
    if (!room) throw new Error('Target room not found.');

    const roomClash = dbObj.timetable.find(
      (e) => e.id !== entry.id && e.day === targetDay && e.slotIndex === targetSlot && e.roomId === targetRoomId
    );
    if (roomClash) {
      throw new Error(`Room clash: ${room.code} is already booked on ${targetDay} ${slotLabel(targetSlot)}.`);
    }
    if (entry.teacherId) {
      const teacherClash = dbObj.timetable.find(
        (e) => e.id !== entry.id && e.day === targetDay && e.slotIndex === targetSlot && e.teacherId === entry.teacherId
      );
      if (teacherClash) {
        throw new Error(`Teacher clash: instructor already has a lecture on ${targetDay} ${slotLabel(targetSlot)}.`);
      }
    }
    const cohortClash = dbObj.timetable.find(
      (e) =>
        e.id !== entry.id &&
        e.day === targetDay &&
        e.slotIndex === targetSlot &&
        e.departmentId === entry.departmentId &&
        e.semester === entry.semester &&
        (e.section || 'A') === (entry.section || 'A') &&
        e.shift === entry.shift
    );
    if (cohortClash) {
      throw new Error(`Class section clash: Sem ${entry.semester} Sec ${entry.section || 'A'} already has a class at that slot.`);
    }

    const oldDay = entry.day;
    const oldSlot = entry.slotIndex;
    const sub = dbObj.subjects.find((s) => s.id === entry.subjectId);
    entry.day = targetDay;
    entry.slotIndex = targetSlot;
    entry.roomId = targetRoomId;

    const msg = `CLASS RESCHEDULED: ${sub?.code || 'Class'} (Sem ${entry.semester} Sec ${entry.section || 'A'}) moved from ${oldDay} ${slotLabel(oldSlot)} to ${targetDay} (${slotLabel(targetSlot)}) in ${room.code}.${payload.reason ? ` Note: ${payload.reason}` : ''}`;
    alert = {
      id: `mba-rsc-${Date.now()}`,
      title: `Class Rescheduled · ${sub?.code || 'Class'} -> ${targetDay}`,
      message: msg,
      category: 'schedule_change',
      departmentId: entry.departmentId,
      semester: entry.semester,
      section: entry.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: admin.fullName,
      createdAt: nowIso,
    };
  } else {
    const sub = dbObj.subjects.find((s) => s.id === payload.subjectId);
    const teacher = dbObj.teachers.find((t) => t.id === payload.teacherId);
    const room = dbObj.rooms.find((r) => r.id === payload.roomId);
    if (!sub || !teacher || !room) {
      throw new Error('Subject, teacher, and room are required for an extra class.');
    }
    const roomBusy = dbObj.timetable.find(
      (e) => e.day === payload.day && e.slotIndex === payload.slotIndex && e.roomId === room.id
    );
    if (roomBusy) throw new Error(`${room.code} is already booked on ${payload.day} ${slotLabel(payload.slotIndex)}.`);
    const tBusy = dbObj.timetable.find(
      (e) => e.day === payload.day && e.slotIndex === payload.slotIndex && e.teacherId === teacher.id
    );
    if (tBusy) throw new Error(`${teacher.name} already teaches another class at that slot.`);

    const newEntry: TimetableEntry = {
      id: `tt-extra-${Date.now()}-${randomHex(2)}`,
      departmentId: payload.departmentId || sub.departmentId,
      semester: Number(payload.semester) || sub.semester,
      section: payload.section || sub.section || 'A',
      shift: payload.shift || sub.shift,
      day: payload.day,
      slotIndex: Number(payload.slotIndex),
      subjectId: sub.id,
      teacherId: teacher.id,
      roomId: room.id,
      sessionType: sub.isLab ? 'Lab' : 'Theory',
    };
    dbObj.timetable = [...dbObj.timetable, newEntry];

    const msg = `EXTRA CLASS SCHEDULED: ${sub.code} ${sub.name} (Sem ${newEntry.semester} Sec ${newEntry.section}) on ${newEntry.day} (${slotLabel(newEntry.slotIndex)}) in ${room.code} by ${teacher.name}.`;
    alert = {
      id: `mba-ext-${Date.now()}`,
      title: `Extra Class · ${sub.code} (${room.code})`,
      message: msg,
      category: 'extra_class',
      departmentId: newEntry.departmentId,
      semester: newEntry.semester,
      section: newEntry.section || 'A',
      targetRole: 'All',
      whatsappText: msg,
      createdBy: admin.fullName,
      createdAt: nowIso,
    };
  }

  dbObj.mobileAlerts = [alert, ...(dbObj.mobileAlerts || [])].slice(0, 200);
  dbObj.notices = [
    {
      id: `not-alert-${Date.now()}`,
      title: alert.title,
      body: alert.message,
      category: 'Academic',
      audience: 'All',
      departmentId: alert.departmentId || null,
      isPinned: true,
      postedBy: admin.fullName,
      createdAt: nowIso,
    },
    ...(dbObj.notices || []),
  ];

  bumpVersion(dbObj);
  appendAuditLog(dbObj, admin, 'EMERGENCY_SCHEDULE_ACTION', 'timetable', alert.message, null, alert.departmentId);
  saveLocalDb(dbObj, 'state');

  return { mobileAlert: alert, ...buildPublicAppState(dbObj) };
}

export async function bulkOnboardContinuingStudentsApi(
  token: string,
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
  }
): Promise<{
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  mobileAlert: MobilePushAlert;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const deptId = payload.departmentId?.trim();
  if (!deptId || !dbObj.departments.some((d) => d.id === deptId)) {
    throw new Error('Valid target department is required.');
  }
  if (!canAccessDepartment(admin, deptId)) {
    throw new Error('You can only onboard students into your authorized department(s).');
  }
  if (!Array.isArray(payload.students) || payload.students.length === 0) {
    throw new Error('At least one continuing student record is required.');
  }

  const sem = Math.max(1, Math.min(12, Number(payload.semester) || 1));
  const shift: ShiftType = payload.shift === 'Evening' ? 'Evening' : 'Morning';
  const defaultSec = normalizeSectionName(payload.section || 'A');
  const defaultFeeStatus: FeeStatus = payload.defaultFeeStatus === 'Unpaid' ? 'Unpaid' : 'Paid';
  const defaultFeeAmount = Math.max(0, Number(payload.defaultFeeAmount) || 78500);
  const defaultTag: CourseRegistrationTag = payload.defaultAcademicTag || 'Regular';
  const defaultPassHash = hashPasswordLocal(DEFAULT_STUDENT_PASSWORD_HINT);
  const nowIso = new Date().toISOString();
  const term = dbObj.settings.academicTerm || 'Fall 2026';

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const studentsList = [...(dbObj.students || [])];
  const existingRegs = [...(dbObj.courseRegistrations || [])];

  for (const row of payload.students) {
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
    const link = resolveSubjectClassSectionLink(dbObj, {
      departmentId: deptId,
      semester: sem,
      shift,
      section: secName,
      enrolledStudents: 1,
    });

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
        departmentId: deptId,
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
      studentId = `stu-${Date.now()}-${randomHex(3)}`;
      const newStu: StoredStudentRecord = {
        id: studentId,
        rollNumber: roll,
        name,
        fatherName: row.fatherName?.trim() || undefined,
        email: (
          row.email?.trim() || `${roll.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.campusgrid.edu`
        ).toLowerCase(),
        departmentId: deptId,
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
      };
      studentsList.unshift(newStu);
      addedCount += 1;
    }

    // Sync section roster cleanly
    const secIdx = dbObj.sections.findIndex((s) => s.id === link.sectionId);
    if (secIdx >= 0) {
      const roster = dbObj.sections[secIdx].students || [];
      const inRoster = roster.some((x) => x.id === studentId || x.rollNumber.toLowerCase() === roll.toLowerCase());
      if (!inRoster) {
        const nextRoster = [...roster, { id: studentId, rollNumber: roll, name }];
        dbObj.sections[secIdx] = {
          ...dbObj.sections[secIdx],
          students: nextRoster,
          enrolledStudents: Math.max(dbObj.sections[secIdx].enrolledStudents, nextRoster.length),
        };
      }
    }

    // Auto-build HEC course registration if cohort subjects exist and student has none yet
    if (!existingRegs.some((r) => r.studentId === studentId)) {
      const cohortSubs = dbObj.subjects.filter(
        (s) =>
          s.departmentId === deptId &&
          s.semester === sem &&
          ((s.section || 'A').trim().toUpperCase() === secName.toUpperCase() || s.shift === shift)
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
  dbObj.settings.isWorkspaceEmptyCleared = true;

  const deptCode = dbObj.departments.find((d) => d.id === deptId)?.code || deptId;
  const alertText = `CONTINUING STUDENTS ONBOARDED (${deptCode} Sem ${sem} Sec ${defaultSec} · ${shift}): ${addedCount} enrolled, ${updatedCount} updated. Login with Roll No & password ${DEFAULT_STUDENT_PASSWORD_HINT} to view your class timetable & alerts.`;
  const mobileAlert: MobilePushAlert = {
    id: `mba-cont-${Date.now()}`,
    title: `Bulk Cohort Enrolled · ${deptCode} Sem ${sem} Sec ${defaultSec}`,
    message: alertText,
    category: 'onboarding',
    departmentId: deptId,
    semester: sem,
    section: defaultSec,
    targetRole: 'Students',
    whatsappText: alertText,
    createdBy: admin.fullName,
    createdAt: nowIso,
  };
  dbObj.mobileAlerts = [mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'BULK_ONBOARD_CONTINUING_STUDENTS',
    'students',
    `Bulk-onboarded ${addedCount} continuing students (+${updatedCount} updated) into ${deptCode} Sem ${sem} Sec ${defaultSec} (${shift}).`,
    null,
    deptId
  );
  saveLocalDb(dbObj, 'state');

  return {
    addedCount,
    updatedCount,
    skippedCount,
    mobileAlert,
    ...buildPublicAppState(dbObj),
  };
}

export async function saveClassMediaDocumentApi(
  token: string,
  payload: {
    kind: 'timetable' | 'exam_datesheet';
    fileType: 'image' | 'pdf';
    title: string;
    departmentId: string;
    classId?: string | null;
    semester: number;
    section: string;
    shift?: ShiftType | 'All';
    examType?: 'Midterm' | 'Final' | 'Practical';
    mimeType: string;
    dataUrl: string;
    fileSizeBytes: number;
    notes?: string;
  }
): Promise<{
  media: ClassMediaDocument;
  mobileAlert: MobilePushAlert;
  notifiedCount: number;
  skippedUnpaidCount: number;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  if (!canAccessDepartment(admin, payload.departmentId)) {
    throw new Error('You can only upload schedules for your authorized department(s).');
  }
  if (!payload.dataUrl || !payload.title.trim()) {
    throw new Error('Schedule title and file payload are required.');
  }

  const nowIso = new Date().toISOString();
  const normalizedSec =
    !payload.section || payload.section.trim().toLowerCase() === 'all'
      ? 'All'
      : normalizeSectionName(payload.section);

  const media: ClassMediaDocument = {
    id: `cmd-${Date.now()}-${randomHex(3)}`,
    kind: payload.kind,
    fileType: payload.fileType,
    title: payload.title.trim(),
    departmentId: payload.departmentId,
    classId: payload.classId || null,
    semester: Math.max(1, Math.min(12, Number(payload.semester) || 1)),
    section: normalizedSec,
    shift: payload.shift || 'All',
    examType: payload.examType,
    mimeType: payload.mimeType,
    dataUrl: payload.dataUrl,
    fileSizeBytes: payload.fileSizeBytes,
    notes: payload.notes?.trim() || undefined,
    uploadedBy: admin.fullName,
    createdAt: nowIso,
  };

  if (payload.kind === 'timetable') {
    dbObj.timetableMedia = [media, ...(dbObj.timetableMedia || [])].slice(0, 60);
  } else {
    dbObj.examMedia = [media, ...(dbObj.examMedia || [])].slice(0, 60);
  }

  const deptCode = dbObj.departments.find((d) => d.id === payload.departmentId)?.code || payload.departmentId;
  const secLabel = normalizedSec === 'All' ? 'All Sections' : `Sec ${normalizedSec}`;
  const cohortStudents = (dbObj.students || []).filter(
    (s) =>
      s.departmentId === media.departmentId &&
      s.semester === media.semester &&
      (normalizedSec === 'All' || s.section.toUpperCase() === normalizedSec.toUpperCase())
  );

  const eligibleStudents =
    payload.kind === 'exam_datesheet'
      ? cohortStudents.filter((s) => s.feeStatus === 'Paid')
      : cohortStudents;
  const skippedUnpaidCount = cohortStudents.length - eligibleStudents.length;

  const alertMsg =
    payload.kind === 'timetable'
      ? `TIMETABLE ${media.fileType.toUpperCase()} SHARED (${deptCode} Sem ${media.semester} ${secLabel}): "${media.title}" uploaded by ${admin.fullName}. Check your Class Timetable tab or download directly.`
      : `EXAM DATE SHEET ${media.fileType.toUpperCase()} (${media.examType || 'Official'} · ${deptCode} Sem ${media.semester} ${secLabel}): "${media.title}" uploaded by ${admin.fullName}. Available now to Fee-Paid students.`;

  const mobileAlert: MobilePushAlert = {
    id: `mba-med-${Date.now()}`,
    title:
      payload.kind === 'timetable'
        ? `Timetable Uploaded · ${deptCode} S${media.semester} ${secLabel}`
        : `Exam Date Sheet Uploaded · ${deptCode} S${media.semester} ${secLabel}`,
    message: alertMsg,
    category: payload.kind === 'timetable' ? 'schedule_change' : 'exam',
    departmentId: media.departmentId,
    semester: media.semester,
    section: normalizedSec,
    targetRole: payload.kind === 'exam_datesheet' ? 'Students' : 'All',
    whatsappText: alertMsg,
    createdBy: admin.fullName,
    createdAt: nowIso,
  };
  dbObj.mobileAlerts = [mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);

  const logs: NotificationLogEntry[] = eligibleStudents.map((stu) => ({
    id: `ntf-med-${Date.now()}-${randomHex(2)}`,
    recipientRole: 'STUDENT',
    recipientId: stu.id,
    recipientName: `${stu.name} (${stu.rollNumber})`,
    recipientEmail: stu.email,
    departmentId: stu.departmentId,
    eventType: payload.kind === 'timetable' ? 'TIMETABLE_MEDIA_UPLOADED' : 'EXAM_DATESHEET_UPLOADED',
    subject: mobileAlert.title,
    message: alertMsg,
    deliveryStatus: 'queued_no_smtp',
    deliveryMode: 'outbox',
    errorMessage: null,
    actorName: admin.fullName,
    createdAt: nowIso,
  }));

  if (payload.kind === 'timetable') {
    const classTeachers = dbObj.teachers.filter((t) => t.departmentId === media.departmentId);
    for (const t of classTeachers.slice(0, 15)) {
      logs.push({
        id: `ntf-medt-${Date.now()}-${randomHex(2)}`,
        recipientRole: 'TEACHER',
        recipientId: t.id,
        recipientName: t.name,
        recipientEmail: t.email || null,
        departmentId: t.departmentId,
        eventType: 'TIMETABLE_MEDIA_UPLOADED',
        subject: mobileAlert.title,
        message: alertMsg,
        deliveryStatus: 'queued_no_smtp',
        deliveryMode: 'outbox',
        errorMessage: null,
        actorName: admin.fullName,
        createdAt: nowIso,
      });
    }
  }

  if (logs.length > 0) {
    dbObj.notificationLogs = [...logs, ...dbObj.notificationLogs].slice(0, 600);
  }

  // Send urgent "Fee Not Paid" alert to unpaid students whenever an Exam Date Sheet PDF/Image is uploaded
  if (payload.kind === 'exam_datesheet') {
    const unpaidCohort = cohortStudents.filter((s) => s.feeStatus !== 'Paid' && s.status !== 'Graduated');
    if (unpaidCohort.length > 0) {
      dispatchUnpaidExamFeeAlerts(
        dbObj,
        admin,
        unpaidCohort,
        `${media.examType || 'Exam'} Date Sheet (${media.title})`,
        nowIso
      );
    }
  }

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    payload.kind === 'timetable' ? 'UPLOAD_TIMETABLE_MEDIA' : 'UPLOAD_EXAM_DATESHEET_MEDIA',
    payload.kind === 'timetable' ? 'timetable' : 'exams',
    `Uploaded ${media.fileType} "${media.title}" for ${deptCode} Sem ${media.semester} ${secLabel}. Notified ${eligibleStudents.length} student(s).`,
    media.id,
    media.departmentId
  );
  saveLocalDb(dbObj, 'notifications');

  return {
    media,
    mobileAlert,
    notifiedCount: eligibleStudents.length,
    skippedUnpaidCount,
    ...buildPublicAppState(dbObj),
  };
}

export async function deleteClassMediaDocumentApi(
  token: string,
  mediaId: string,
  kind: 'timetable' | 'exam_datesheet'
): Promise<{ ok: boolean; version: number; state: AppState }> {
  const dbObj = getLocalDb();
  const admin = requireAdminCtx(dbObj, token);
  const list = kind === 'timetable' ? dbObj.timetableMedia || [] : dbObj.examMedia || [];
  const target = list.find((m) => m.id === mediaId);
  if (!target) {
    throw new Error('Schedule media document not found.');
  }
  if (!canAccessDepartment(admin, target.departmentId)) {
    throw new Error('Unauthorized department access.');
  }

  if (kind === 'timetable') {
    dbObj.timetableMedia = list.filter((m) => m.id !== mediaId);
  } else {
    dbObj.examMedia = list.filter((m) => m.id !== mediaId);
  }
  bumpVersion(dbObj);
  saveLocalDb(dbObj, 'state');
  return { ok: true, ...buildPublicAppState(dbObj) };
}

export async function importTimetableEntriesApi(
  token: string,
  payload: {
    entries: TimetableEntry[];
    replaceMode: 'all' | 'scope';
    departmentId?: string;
    semester?: number;
    section?: string;
    sourceLabel?: string;
  }
): Promise<{
  importedCount: number;
  mobileAlert: MobilePushAlert;
  version: number;
  state: AppState;
}> {
  const dbObj = getLocalDb();
  const admin = requirePermissionCtx(dbObj, token, 'generateTimetable');

  if (!Array.isArray(payload.entries) || payload.entries.length === 0) {
    throw new Error('No timetable entries supplied to import.');
  }

  for (const e of payload.entries) {
    if (!canAccessDepartment(admin, e.departmentId)) {
      throw new Error(`Unauthorized department "${e.departmentId}" in imported timetable.`);
    }
  }

  const scopedKeySet = new Set(
    payload.entries.map(
      (e) => `${e.departmentId}|${e.semester}|${(e.section || 'A').toUpperCase()}|${e.shift}`
    )
  );

  const retained =
    payload.replaceMode === 'all'
      ? []
      : dbObj.timetable.filter((existing) => {
          if (payload.departmentId && payload.semester) {
            const matchDept = existing.departmentId === payload.departmentId;
            const matchSem = existing.semester === payload.semester;
            const matchSec =
              !payload.section ||
              payload.section === 'All' ||
              (existing.section || 'A').toUpperCase() === payload.section.toUpperCase();
            return !(matchDept && matchSem && matchSec);
          }
          const k = `${existing.departmentId}|${existing.semester}|${(existing.section || 'A').toUpperCase()}|${existing.shift}`;
          return !scopedKeySet.has(k);
        });

  const merged = [...retained, ...payload.entries];
  const slots = getEffectiveTimeSlots(buildPublicAppState(dbObj).state);
  const check = verifyTimetable({
    timetable: merged,
    teachers: dbObj.teachers,
    rooms: dbObj.rooms,
    subjects: dbObj.subjects,
    timeSlots: slots,
  });

  if (check.teacherClashes > 0 || check.roomClashes > 0 || check.studentClashes > 0) {
    throw new Error(
      `Imported schedule introduces clashes (Teacher: ${check.teacherClashes}, Room: ${check.roomClashes}, Section: ${check.studentClashes}). Resolve conflicts before importing.`
    );
  }

  dbObj.timetable = merged;
  const nowIso = new Date().toISOString();
  const scopedDeptId =
    payload.departmentId ||
    (new Set(payload.entries.map((e) => e.departmentId)).size === 1
      ? payload.entries[0].departmentId
      : null);
  const deptLabel = scopedDeptId
    ? dbObj.departments.find((d) => d.id === scopedDeptId)?.code || scopedDeptId
    : 'All Classes';
  const secLabel = payload.section ? ` Sec ${payload.section}` : '';
  const semLabel = payload.semester ? ` Sem ${payload.semester}` : '';
  const msg = `TIMETABLE IMPORTED (${deptLabel}${semLabel}${secLabel}): ${payload.entries.length} clash-free sessions imported${payload.sourceLabel ? ` from ${payload.sourceLabel}` : ''} by ${admin.fullName}.`;

  const mobileAlert: MobilePushAlert = {
    id: `mba-ttimp-${Date.now()}`,
    title: `Timetable Imported · ${deptLabel}${semLabel}${secLabel}`,
    message: msg,
    category: 'schedule_change',
    departmentId: scopedDeptId,
    semester: payload.semester ?? null,
    section: payload.section ?? null,
    targetRole: 'All',
    whatsappText: msg,
    createdBy: admin.fullName,
    createdAt: nowIso,
  };
  dbObj.mobileAlerts = [mobileAlert, ...(dbObj.mobileAlerts || [])].slice(0, 200);

  recordOutboxAlerts(dbObj, {
    roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER', 'STUDENT'],
    departmentId: scopedDeptId,
    eventType: 'IMPORT_TIMETABLE',
    subject: `[CampusGrid] ${mobileAlert.title}`,
    message: msg,
    actorName: admin.fullName,
  });

  bumpVersion(dbObj);
  appendAuditLog(
    dbObj,
    admin,
    'IMPORT_TIMETABLE',
    'timetable',
    msg,
    null,
    scopedDeptId
  );
  saveLocalDb(dbObj, 'state');

  return {
    importedCount: payload.entries.length,
    mobileAlert,
    ...buildPublicAppState(dbObj),
  };
}



