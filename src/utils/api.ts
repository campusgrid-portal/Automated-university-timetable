import type {
  AcademicClass,
  AdminAccountSummary,
  AppState,
  AuditLogEntry,
  AuthSession,
  BackupSnapshotMeta,
  ClassSection,
  DayOfWeek,
  Department,
  DepartmentAdminPermissions,
  NotificationDirectoryRecipient,
  NotificationLogEntry,
  NotificationRecipientRole,
  RbacRole,
  Room,
  SectionStudent,
  ShiftType,
  SmtpStatusSummary,
  Subject,
  SubjectCategory,
  Teacher,
  TeacherFeedbackEntry,
  TeacherRatingSummary,
} from '../types/timetable';
import { isMobileInterface } from './device';

const CACHE_KEY = 'campusgrid_cached_state_v6';

// Keep auth tokens strictly in JS memory (never written to localStorage/sessionStorage)
let memoryAuthToken: string | null = null;
let memoryAuthSession: AuthSession | null = null;

export function loadSavedSession(): AuthSession | null {
  return memoryAuthSession;
}

export function saveAuthSession(session: AuthSession | null): void {
  memoryAuthSession = session;
  memoryAuthToken = session?.token ?? null;
}

export async function resolveBearerToken(session: AuthSession | null): Promise<string | null> {
  if (!session || session.role !== 'admin') return null;
  return memoryAuthToken || session.token || null;
}

export function loadCachedState(): AppState | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppState;
  } catch {
    return null;
  }
}

export function saveCachedState(state: AppState): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-CampusGrid-Client': isMobileInterface() ? 'mobile' : 'desktop',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    throw new Error(
      'Cannot reach the authentication server. Check your internet connection or refresh the page.'
    );
  }

  const contentType = res.headers.get('content-type') || '';
  let data: Record<string, unknown> = {};
  if (contentType.includes('application/json')) {
    data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  } else {
    const text = await res.text().catch(() => '');
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      if (!res.ok) {
        throw new Error(
          res.status >= 500
            ? `Authentication server unavailable (${res.status}). Please retry in a moment.`
            : `Unexpected server response (${res.status}).`
        );
      }
    }
  }

  if (!res.ok) {
    throw new Error(
      (typeof data.error === 'string' && data.error) || `Request failed (${res.status})`
    );
  }
  return data as T;
}

export async function fetchServerState(): Promise<{ version: number; state: AppState }> {
  return apiRequest('/api/state', { method: 'GET' });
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
  return apiRequest('/api/auth/super-admin-status', { method: 'GET' });
}

export async function bootstrapSuperAdminApi(payload: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AdminLoginResponse> {
  return apiRequest('/api/auth/super-admin/bootstrap', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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
  return apiRequest('/api/auth/session', { method: 'GET' }, token);
}

export async function loginAdminCredentials(payload: {
  email?: string;
  departmentId?: string;
  password: string;
}): Promise<AdminLoginResponse> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginDepartmentAdmin(
  departmentId: string,
  password: string
): Promise<AdminLoginResponse> {
  return loginAdminCredentials({ departmentId, password });
}

export async function logoutDepartmentAdmin(token?: string | null): Promise<void> {
  if (token) {
    await apiRequest('/api/auth/logout', { method: 'POST' }, token).catch(() => undefined);
  }
  saveAuthSession(null);
}

export async function changeAdminPasswordApi(
  token: string,
  currentPassword: string,
  newPassword: string,
  targetDepartmentId?: string
): Promise<{ ok: boolean }> {
  return apiRequest(
    '/api/auth/change-password',
    {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword, targetDepartmentId }),
    },
    token
  );
}

export async function fetchAdminUsersApi(
  token: string
): Promise<{ users: AdminAccountSummary[] }> {
  return apiRequest('/api/admin/users', { method: 'GET' }, token);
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
  return apiRequest(
    '/api/admin/users',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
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
  return apiRequest(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export async function resetAdminUserPasswordApi(
  token: string,
  id: string,
  newPassword: string
): Promise<{ ok: boolean }> {
  return apiRequest(
    `/api/admin/users/${encodeURIComponent(id)}/reset-password`,
    { method: 'POST', body: JSON.stringify({ newPassword }) },
    token
  );
}

export async function fetchAuditLogsApi(
  token: string,
  filters?: { departmentId?: string; actorId?: string; limit?: number }
): Promise<{ logs: AuditLogEntry[] }> {
  const params = new URLSearchParams();
  if (filters?.departmentId) params.set('departmentId', filters.departmentId);
  if (filters?.actorId) params.set('actorId', filters.actorId);
  if (filters?.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return apiRequest(`/api/admin/audit-logs${qs ? `?${qs}` : ''}`, { method: 'GET' }, token);
}

export async function fetchDepartmentLogsApi(
  token: string,
  departmentId?: string
): Promise<{ logs: AuditLogEntry[] }> {
  const qs = departmentId ? `?departmentId=${encodeURIComponent(departmentId)}` : '';
  return apiRequest(`/api/admin/department-logs${qs}`, { method: 'GET' }, token);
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
  }
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    '/api/settings',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function generateTimetableApi(
  token: string,
  scope?: string | { departmentId?: string; classId?: string; sectionId?: string }
): Promise<{ version: number; state: AppState }> {
  const payload =
    typeof scope === 'string'
      ? scope
        ? { departmentId: scope }
        : {}
      : scope || {};
  return apiRequest(
    '/api/generate',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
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
  return apiRequest('/api/classes', { method: 'POST', body: JSON.stringify(payload) }, token);
}

export async function updateClassApi(
  token: string,
  payload: { id: string; name: string; program: string; semester: number; shift: ShiftType }
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/classes/${encodeURIComponent(payload.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        name: payload.name,
        program: payload.program,
        semester: payload.semester,
        shift: payload.shift,
      }),
    },
    token
  );
}

export async function deleteClassApi(
  token: string,
  classId: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest(`/api/classes/${encodeURIComponent(classId)}`, { method: 'DELETE' }, token);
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
  return apiRequest('/api/sections', { method: 'POST', body: JSON.stringify(payload) }, token);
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
  return apiRequest(
    `/api/sections/${encodeURIComponent(payload.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        name: payload.name,
        enrolledStudents: payload.enrolledStudents,
        students: payload.students,
      }),
    },
    token
  );
}

export async function deleteSectionApi(
  token: string,
  sectionId: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/sections/${encodeURIComponent(sectionId)}`,
    { method: 'DELETE' },
    token
  );
}

export async function addDepartmentApi(
  token: string,
  payload: { code: string; name: string; faculty: 'Science' | 'Arts'; adminPassword: string }
): Promise<{ department: Department; version: number; state: AppState }> {
  return apiRequest(
    '/api/departments',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function updateDepartmentApi(
  token: string,
  payload: { id: string; name: string; faculty: 'Science' | 'Arts' }
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/departments/${encodeURIComponent(payload.id)}`,
    { method: 'PUT', body: JSON.stringify({ name: payload.name, faculty: payload.faculty }) },
    token
  );
}

export async function deleteDepartmentApi(
  token: string,
  departmentId: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/departments/${encodeURIComponent(departmentId)}`,
    { method: 'DELETE' },
    token
  );
}

export async function addTeacherApi(
  token: string,
  teacher: Omit<Teacher, 'id'>
): Promise<{ teacher: Teacher; version: number; state: AppState }> {
  return apiRequest(
    '/api/teachers',
    { method: 'POST', body: JSON.stringify(teacher) },
    token
  );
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
  return apiRequest(
    '/api/teachers/bulk',
    { method: 'POST', body: JSON.stringify({ rows }) },
    token
  );
}

export async function updateTeacherApi(
  token: string,
  teacher: Teacher
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/teachers/${encodeURIComponent(teacher.id)}`,
    { method: 'PUT', body: JSON.stringify(teacher) },
    token
  );
}

export async function deleteTeacherApi(
  token: string,
  teacherId: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/teachers/${encodeURIComponent(teacherId)}`,
    { method: 'DELETE' },
    token
  );
}

export async function addSubjectApi(
  token: string,
  subject: Omit<Subject, 'id'>
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    '/api/subjects',
    { method: 'POST', body: JSON.stringify(subject) },
    token
  );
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
    teacherNameOrCode?: string;
  }>
): Promise<{ importedCount: number; version: number; state: AppState }> {
  return apiRequest(
    '/api/subjects/bulk',
    { method: 'POST', body: JSON.stringify({ rows }) },
    token
  );
}

export async function updateSubjectApi(
  token: string,
  subject: Subject
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/subjects/${encodeURIComponent(subject.id)}`,
    { method: 'PUT', body: JSON.stringify(subject) },
    token
  );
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
  return apiRequest(
    `/api/subjects/${encodeURIComponent(subjectId)}/reassign-teacher`,
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function deleteSubjectApi(
  token: string,
  subjectId: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/subjects/${encodeURIComponent(subjectId)}`,
    { method: 'DELETE' },
    token
  );
}

export async function addRoomApi(
  token: string,
  room: Omit<Room, 'id'>
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    '/api/rooms',
    { method: 'POST', body: JSON.stringify(room) },
    token
  );
}

export async function updateRoomApi(
  token: string,
  room: Room
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/rooms/${encodeURIComponent(room.id)}`,
    { method: 'PUT', body: JSON.stringify(room) },
    token
  );
}

export async function deleteRoomApi(
  token: string,
  roomId: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/rooms/${encodeURIComponent(roomId)}`,
    { method: 'DELETE' },
    token
  );
}

export async function markAbsentApi(
  token: string,
  payload: { teacherId: string; date: string; day: DayOfWeek; reason: string }
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    '/api/absent',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function removeAbsentApi(
  token: string,
  recordId: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    `/api/absent/${encodeURIComponent(recordId)}`,
    { method: 'DELETE' },
    token
  );
}

export async function assignSubstituteApi(
  token: string,
  entryId: string,
  substituteTeacherId: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    '/api/substitute',
    {
      method: 'POST',
      body: JSON.stringify({ entryId, substituteTeacherId }),
    },
    token
  );
}

export async function moveTimetableEntryApi(
  token: string,
  payload: { entryId: string; day: DayOfWeek; slotIndex: number; roomId: string }
): Promise<{ version: number; state: AppState }> {
  return apiRequest(
    '/api/timetable/move',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function resetDemoApi(
  token: string
): Promise<{ version: number; state: AppState }> {
  return apiRequest('/api/reset', { method: 'POST' }, token);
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
}): Promise<{ teacher: Teacher; version: number; state: AppState }> {
  return apiRequest('/api/public/teacher-intake', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------- 1. Email Notifications API ----------

export async function fetchNotificationsApi(
  token: string,
  filters?: { role?: NotificationRecipientRole; limit?: number }
): Promise<{
  smtp: SmtpStatusSummary;
  recipients: NotificationDirectoryRecipient[];
  logs: NotificationLogEntry[];
}> {
  const params = new URLSearchParams();
  if (filters?.role) params.set('role', filters.role);
  if (filters?.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return apiRequest(`/api/notifications${qs ? `?${qs}` : ''}`, { method: 'GET' }, token);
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
  return apiRequest(
    '/api/notifications/send',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

// ---------- 2. Backup & Recovery API (Super Admin) ----------

export async function fetchBackupsApi(
  token: string
): Promise<{ backups: BackupSnapshotMeta[] }> {
  return apiRequest('/api/backups', { method: 'GET' }, token);
}

export async function createBackupApi(
  token: string,
  label?: string
): Promise<{ backup: BackupSnapshotMeta }> {
  return apiRequest(
    '/api/backups/create',
    { method: 'POST', body: JSON.stringify({ label }) },
    token
  );
}

export async function downloadBackupJsonApi(
  token: string,
  backupId: string
): Promise<{ filename: string; content: string }> {
  const res = await fetch(`/api/backups/${encodeURIComponent(backupId)}/download`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-CampusGrid-Client': isMobileInterface() ? 'mobile' : 'desktop',
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || `Download failed (${res.status})`);
  }
  const content = await res.text();
  return { filename: `CampusGrid-Backup-${backupId}.json`, content };
}

export async function restoreBackupSnapshotApi(
  token: string,
  backupId: string
): Promise<{ version: number; state: AppState; preRestoreBackup: BackupSnapshotMeta }> {
  return apiRequest(
    `/api/backups/${encodeURIComponent(backupId)}/restore`,
    { method: 'POST' },
    token
  );
}

export async function restoreBackupUploadApi(
  token: string,
  backupPayload: unknown
): Promise<{ version: number; state: AppState; preRestoreBackup: BackupSnapshotMeta }> {
  return apiRequest(
    '/api/backups/restore-upload',
    { method: 'POST', body: JSON.stringify(backupPayload) },
    token
  );
}

export async function deleteBackupApi(
  token: string,
  backupId: string
): Promise<{ ok: boolean }> {
  return apiRequest(
    `/api/backups/${encodeURIComponent(backupId)}`,
    { method: 'DELETE' },
    token
  );
}

// ---------- 3. Student Feedback on Teachers API ----------

export async function fetchTeacherFeedbackApi(filters?: {
  departmentId?: string;
  teacherId?: string;
}): Promise<{
  feedback: TeacherFeedbackEntry[];
  summaries: TeacherRatingSummary[];
}> {
  const params = new URLSearchParams();
  if (filters?.departmentId) params.set('departmentId', filters.departmentId);
  if (filters?.teacherId) params.set('teacherId', filters.teacherId);
  const qs = params.toString();
  return apiRequest(`/api/feedback${qs ? `?${qs}` : ''}`, { method: 'GET' });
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
  isAnonymous?: boolean;
  semester?: number;
  section?: string;
}): Promise<{ feedback: TeacherFeedbackEntry }> {
  return apiRequest('/api/feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteTeacherFeedbackApi(
  token: string,
  feedbackId: string
): Promise<{ ok: boolean }> {
  return apiRequest(
    `/api/feedback/${encodeURIComponent(feedbackId)}`,
    { method: 'DELETE' },
    token
  );
}
