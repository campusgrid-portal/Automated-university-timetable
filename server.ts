import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  assignSubstituteInDb,
  autoGenerateExamDatesheetInDb,
  bootstrapSuperAdminInDb,
  bulkCreateSubjectsInDb,
  bulkCreateTeachersInDb,
  bulkOnboardContinuingStudentsInDb,
  changeDepartmentPasswordInDb,
  clearUniversityWorkspaceInDb,
  createBackupInDb,
  createClassInDb,
  createDepartmentAdminUserInDb,
  createDepartmentInDb,
  createExamNotificationInDb,
  createNoticeInDb,
  createQrSessionInDb,
  createRoomInDb,
  createSectionInDb,
  createStudentInDb,
  createSubjectInDb,
  createTeacherFeedbackInDb,
  createTeacherInDb,
  deleteAbsentRecordInDb,
  deleteBackupInDb,
  deleteCampusInDb,
  deleteClassInDb,
  deleteClassMediaDocumentInDb,
  deleteDepartmentInDb,
  deleteExamNotificationInDb,
  deleteNoticeInDb,
  deleteRoomInDb,
  deleteSectionInDb,
  deleteSubjectInDb,
  deleteTeacherFeedbackInDb,
  deleteTeacherInDb,
  getBackupFileInDb,
  getStudentPortalDataInDb,
  getSuperAdminStatusInDb,
  importAdmissionsPayloadInDb,
  importTimetableEntriesInDb,
  importUniversityDatasetInDb,
  generateRollPasswordsInDb,
  listAdminUsersInDb,
  listAdmissionsInDb,
  listAttendanceRecordsInDb,
  listBackupsInDb,
  listExamNotificationsAdminInDb,
  listNotificationLogsInDb,
  listNotificationRecipientDirectoryInDb,
  listNoticesInDb,
  listScopedStudentPasswordsInDb,
  listStudentsFeesInDb,
  listTeacherFeedbackInDb,
  loadFullState,
  loginAdminInDb,
  loginStudentInDb,
  logoutSessionInDb,
  markAdmissionPaidAndOnboardInDb,
  moveTimetableEntryInDb,
  normalizeSubjectShift,
  normalizeTeacherShift,
  performEmergencyActionInDb,
  queryAuditLogsInDb,
  reassignSubjectTeacherInDb,
  recordAuditLogInDb,
  recordNotificationLogsInDb,
  regenerateTimetableInDb,
  resetAdminUserPasswordInDb,
  resetSeedInDb,
  resolveStudentSessionInDb,
  restoreBackupPayloadInDb,
  restoreBackupSnapshotInDb,
  runMeritSelectionInDb,
  saveAttendanceRecordInDb,
  saveCampusInDb,
  saveClassMediaDocumentInDb,
  saveStudentCourseRegistrationInDb,
  scanQrAttendanceInDb,
  sendUnpaidFeeAlertsInDb,
  submitAdmissionApplicationInDb,
  updateClassInDb,
  updateDepartmentAdminUserInDb,
  updateDepartmentInDb,
  updateFeedbackWindowInDb,
  updateRoomInDb,
  updateSectionInDb,
  updateShiftSettingsInDb,
  updateStudentAcademicTagInDb,
  updateStudentFeeStatusInDb,
  updateSubjectInDb,
  updateTeacherInDb,
  updateTeacherSelfProfileInDb,
  updateUniversitySettingsInDb,
  upsertAbsentRecordInDb,
} from './src/db/repository.ts';
import { dispatchEmailMessage, getSmtpStatus } from './src/lib/mailer.ts';
import {
  canAccessDepartment,
  getAuthorizedDepartmentIds,
  isMobileRequest,
  MOBILE_ADMIN_BLOCK_MESSAGE,
  requireAdmin,
  requirePermission,
  requireSuperAdmin,
  resolveAdminContext,
  resolveAdminContextAllowMobile,
  type AdminContext,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  type AbsentRecord,
  type AppState,
  type AttendanceEntryItem,
  type Campus,
  type ClassMediaDocument,
  type CourseRegistrationTag,
  type DayOfWeek,
  type DepartmentAdminPermissions,
  type FeeStatus,
  type FeedbackWindowConfig,
  type NoticeAudience,
  type NoticeCategory,
  type NotificationDirectoryRecipient,
  type NotificationLogEntry,
  type NotificationRecipientRole,
  type Room,
  type SaasPlanConfig,
  type SectionStudent,
  type ShiftConfig,
  type ShiftType,
  type StudentAccount,
  type Subject,
  type SubjectCategory,
  type Teacher,
  type TimetableEntry,
} from './src/types/timetable.ts';
import type { DatasetEntityCategory } from './src/utils/datasetImporter.ts';

function normalizeSubjectCategory(value: unknown): SubjectCategory {
  if (typeof value !== 'string') return 'Core';
  const v = value.trim().toLowerCase();
  if (v === 'general education' || v === 'gen ed' || v === 'gened') return 'General Education';
  if (v === 'arts & humanities' || v === 'arts' || v === 'humanities') return 'Arts & Humanities';
  if (v === 'math & science' || v === 'math' || v === 'mathematics' || v === 'science' || v === 'quantitative') {
    return 'Math & Science';
  }
  if (v === 'interdisciplinary' || v === 'elective' || v === 'cross-department') {
    return 'Interdisciplinary';
  }
  return 'Core';
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

const sseClients = new Set<express.Response>();

function broadcastSseEvent(eventPayload: Record<string, unknown>) {
  const payload = JSON.stringify(eventPayload);
  for (const res of sseClients) {
    res.write(`data: ${payload}\n\n`);
  }
}

function broadcastState(version: number, state: AppState) {
  broadcastSseEvent({
    type: 'state_updated',
    version,
    state,
  });
}

function handleRouteError(res: express.Response, err: unknown, fallbackMessage: string) {
  console.error(fallbackMessage, err);
  const message = err instanceof Error && err.message ? err.message : fallbackMessage;
  res.status(500).json({ error: message });
}

function logAdminAction(
  admin: AdminContext,
  action: string,
  targetType: string,
  details: string,
  targetId?: string | null,
  departmentId?: string | null
) {
  return recordAuditLogInDb({
    actorId: admin.adminUserId,
    actorName: admin.fullName,
    actorEmail: admin.email || null,
    actorRole: admin.rbacRole,
    action,
    targetType,
    targetId: targetId || null,
    departmentId: departmentId || null,
    details,
  });
}

async function sendAndLogNotifications(params: {
  recipients: NotificationDirectoryRecipient[];
  eventType: string;
  subject: string;
  message: string;
  actorName?: string;
}): Promise<NotificationLogEntry[]> {
  if (params.recipients.length === 0) return [];
  const createdLogs: NotificationLogEntry[] = [];
  const now = new Date().toISOString();

  await Promise.all(
    params.recipients.map(async (recipient) => {
      const dispatch = await dispatchEmailMessage({
        to: recipient.email,
        subject: params.subject,
        text: params.message,
      });

      createdLogs.push({
        id: `ntf-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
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
        deliveryStatus: dispatch.deliveryStatus,
        deliveryMode: dispatch.deliveryMode,
        errorMessage: dispatch.errorMessage || null,
        actorName: params.actorName || null,
        createdAt: now,
      });
    })
  );

  await recordNotificationLogsInDb(createdLogs);
  broadcastSseEvent({ type: 'notifications_updated' });
  return createdLogs;
}

function triggerAutomatedAlert(params: {
  roles: NotificationRecipientRole[];
  departmentId?: string | null;
  teacherId?: string | null;
  extraTeacherIds?: string[];
  eventType: string;
  subject: string;
  message: string;
  actorName?: string;
}) {
  void (async () => {
    try {
      const directory = await listNotificationRecipientDirectoryInDb(null);
      const selected = directory.filter((r) => {
        if (!params.roles.includes(r.role)) return false;
        if (r.role === 'SUPER_ADMIN') return true;
        if (r.role === 'DEPARTMENT_ADMIN') {
          if (!params.departmentId || params.departmentId === 'all') return true;
          return r.departmentId === params.departmentId;
        }
        if (r.role === 'TEACHER') {
          if (params.teacherId || (params.extraTeacherIds && params.extraTeacherIds.length > 0)) {
            return (
              r.id === params.teacherId ||
              Boolean(params.extraTeacherIds?.includes(r.id))
            );
          }
          if (!params.departmentId || params.departmentId === 'all') return true;
          return r.departmentId === params.departmentId;
        }
        return false;
      });

      await sendAndLogNotifications({
        recipients: selected,
        eventType: params.eventType,
        subject: params.subject,
        message: params.message,
        actorName: params.actorName,
      });
    } catch (err) {
      console.error('Automated notification dispatch error:', err);
    }
  })();
}

function sanitizeSectionStudents(raw: unknown): SectionStudent[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: SectionStudent[] = [];
  for (let i = 0; i < Math.min(250, raw.length); i++) {
    const item = raw[i] as Partial<SectionStudent> | null;
    if (!item || typeof item !== 'object') continue;
    const rollNumber = typeof item.rollNumber === 'string' ? item.rollNumber.trim().slice(0, 40) : '';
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'campusgrid', smtp: getSmtpStatus() });
  });

  // SSE live sync endpoint
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);

    sseClients.add(res);
    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Public read-only state (Students, Teachers, Admins)
  app.get('/api/state', async (_req, res) => {
    try {
      const full = await loadFullState();
      res.json(full);
    } catch (err) {
      handleRouteError(res, err, 'Failed to fetch timetable state.');
    }
  });

  // Check whether central Super Admin credential is initialized
  app.get('/api/auth/super-admin-status', async (_req, res) => {
    try {
      const status = await getSuperAdminStatusInDb();
      res.json(status);
    } catch (err) {
      handleRouteError(res, err, 'Failed to check Super Admin status.');
    }
  });

  // One-time Super Admin first-run initialization (Website Only)
  app.post('/api/auth/super-admin/bootstrap', async (req, res) => {
    try {
      if (isMobileRequest(req)) {
        res.status(403).json({ error: MOBILE_ADMIN_BLOCK_MESSAGE, desktopOnly: true });
        return;
      }

      const { fullName, email, password } = req.body as {
        fullName?: string;
        email?: string;
        password?: string;
      };

      const cleanName = fullName?.trim() || '';
      const cleanEmail = email?.trim().toLowerCase() || '';
      if (cleanName.length < 2 || cleanName.length > 80) {
        res.status(400).json({ error: 'Full name must be 2–80 characters.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Enter a valid administrator email address.' });
        return;
      }
      if (!password || password.length < 6) {
        res.status(400).json({ error: 'Super Admin password must be at least 6 characters.' });
        return;
      }

      const result = await bootstrapSuperAdminInDb({
        fullName: cleanName,
        email: cleanEmail,
        password,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({
        token: result.token,
        adminUserId: result.adminUserId,
        rbacRole: result.rbacRole,
        fullName: result.fullName,
        userEmail: result.email,
        departmentId: result.departmentId,
        departmentName: result.departmentName,
        allowedDepartmentIds: result.allowedDepartmentIds,
        permissions: result.permissions,
        isRegistrar: true,
      });
    } catch (err) {
      handleRouteError(res, err, 'Super Admin setup failed.');
    }
  });

  // Individual Admin & Department Admin Authentication (Website Only)
  app.post('/api/auth/login', async (req, res) => {
    try {
      if (isMobileRequest(req)) {
        res.status(403).json({ error: MOBILE_ADMIN_BLOCK_MESSAGE, desktopOnly: true });
        return;
      }

      const { email, departmentId, password } = req.body as {
        email?: string;
        departmentId?: string;
        password?: string;
      };

      if ((!email?.trim() && !departmentId?.trim()) || !password) {
        res.status(400).json({ error: 'Administrator credentials and password are required.' });
        return;
      }

      const result = await loginAdminInDb({ email, departmentId, password });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({
        token: result.token,
        adminUserId: result.adminUserId,
        rbacRole: result.rbacRole,
        fullName: result.fullName,
        userEmail: result.email,
        departmentId: result.departmentId,
        departmentName: result.departmentName,
        allowedDepartmentIds: result.allowedDepartmentIds,
        permissions: result.permissions,
        isRegistrar: result.isRegistrar,
      });
    } catch (err) {
      handleRouteError(res, err, 'Admin login failed.');
    }
  });

  app.get('/api/auth/session', async (req, res) => {
    try {
      if (isMobileRequest(req)) {
        res.json({ authenticated: false, desktopOnly: true });
        return;
      }

      const ctx = await resolveAdminContext(req);
      if (!ctx) {
        res.json({ authenticated: false });
        return;
      }
      res.json({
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
      });
    } catch (err) {
      handleRouteError(res, err, 'Session check failed.');
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        if (token) {
          await logoutSessionInDb(token);
        }
      }
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Logout failed.');
    }
  });

  app.post('/api/auth/change-password', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const { currentPassword, newPassword, targetDepartmentId } = req.body as {
        currentPassword?: string;
        newPassword?: string;
        targetDepartmentId?: string;
      };

      if (!newPassword || newPassword.length < 4) {
        res.status(400).json({ error: 'New password must be at least 4 characters.' });
        return;
      }

      const isSuper = admin.rbacRole === 'SUPER_ADMIN';
      if (isSuper && targetDepartmentId) {
        const result = await changeDepartmentPasswordInDb(
          targetDepartmentId,
          '',
          newPassword,
          true
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        await logAdminAction(
          admin,
          'RESET_DEPT_PASSWORD',
          'department',
          `Reset default coordinator password for ${targetDepartmentId}.`,
          targetDepartmentId,
          targetDepartmentId
        );
        res.json({ ok: true });
        return;
      }

      if (!currentPassword) {
        res.status(400).json({ error: 'Current password is required.' });
        return;
      }

      const result = await changeDepartmentPasswordInDb(
        admin.departmentId,
        currentPassword,
        newPassword,
        false,
        admin.adminUserId
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await logAdminAction(
        admin,
        'CHANGE_PASSWORD',
        'admin',
        `${admin.fullName} updated their account password.`,
        admin.adminUserId,
        isSuper ? null : admin.departmentId
      );
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Could not change administrator password.');
    }
  });

  // ============================================================================
  // SUPER ADMIN ONLY: DEPARTMENT ADMINISTRATOR MANAGEMENT & UNIVERSITY AUDIT LOGS
  // ============================================================================
  app.get('/api/admin/users', requireSuperAdmin, async (_req, res) => {
    try {
      const users = await listAdminUsersInDb();
      res.json({ users });
    } catch (err) {
      handleRouteError(res, err, 'Could not list department administrators.');
    }
  });

  app.post('/api/admin/users', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        fullName?: string;
        email?: string;
        password?: string;
        role?: string;
        assignedDepartmentIds?: string[];
        permissions?: Partial<DepartmentAdminPermissions>;
      };

      if (body.role === 'SUPER_ADMIN') {
        res.status(403).json({ error: 'Additional Super Admin accounts cannot be created here.' });
        return;
      }

      const fullName = body.fullName?.trim() || '';
      const email = body.email?.trim().toLowerCase() || '';
      const password = body.password || '';
      const assignedDepartmentIds = Array.isArray(body.assignedDepartmentIds)
        ? body.assignedDepartmentIds
        : [];

      if (fullName.length < 2 || fullName.length > 80) {
        res.status(400).json({ error: 'Administrator full name must be 2–80 characters.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid administrator email address is required.' });
        return;
      }
      if (password.length < 4) {
        res.status(400).json({ error: 'Initial password must be at least 4 characters.' });
        return;
      }

      const result = await createDepartmentAdminUserInDb({
        fullName,
        email,
        password,
        assignedDepartmentIds,
        permissions: body.permissions,
        createdBy: admin.adminUserId,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await logAdminAction(
        admin,
        'CREATE_DEPARTMENT_ADMIN',
        'admin',
        `Created Department Admin "${fullName}" (${email}) assigned to [${result.adminUser.assignedDepartmentIds.join(', ')}].`,
        result.adminUser.id,
        result.adminUser.primaryDepartmentId
      );

      res.json({ adminUser: result.adminUser });
    } catch (err) {
      handleRouteError(res, err, 'Could not create department administrator.');
    }
  });

  app.put('/api/admin/users/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const { id } = req.params;
      const body = req.body as {
        fullName?: string;
        email?: string;
        assignedDepartmentIds?: string[];
        permissions?: Partial<DepartmentAdminPermissions>;
        isActive?: boolean;
      };

      if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim().toLowerCase())) {
        res.status(400).json({ error: 'Enter a valid administrator email address.' });
        return;
      }

      const result = await updateDepartmentAdminUserInDb(id, body);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      const actionName =
        typeof body.isActive === 'boolean' && Object.keys(body).length === 1
          ? body.isActive
            ? 'ACTIVATE_ADMIN'
            : 'DEACTIVATE_ADMIN'
          : 'UPDATE_DEPARTMENT_ADMIN';

      await logAdminAction(
        admin,
        actionName,
        'admin',
        `Updated administrator "${result.adminUser.fullName}" (${result.adminUser.email}) — Active: ${result.adminUser.isActive}, Departments: [${result.adminUser.assignedDepartmentIds.join(', ')}].`,
        result.adminUser.id,
        result.adminUser.primaryDepartmentId
      );

      res.json({ adminUser: result.adminUser });
    } catch (err) {
      handleRouteError(res, err, 'Could not update department administrator.');
    }
  });

  app.post('/api/admin/users/:id/reset-password', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const { id } = req.params;
      const { newPassword, autoGenerate } = (req.body || {}) as { newPassword?: string; autoGenerate?: boolean };

      if (!autoGenerate && newPassword !== undefined && newPassword.trim().length > 0 && newPassword.trim().length < 4) {
        res.status(400).json({ error: 'New password must be at least 4 characters.' });
        return;
      }

      const result = await resetAdminUserPasswordInDb(id, autoGenerate ? undefined : newPassword);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await logAdminAction(
        admin,
        'RESET_ADMIN_PASSWORD',
        'admin',
        `Reset login credential (v${result.passwordVersion}) for administrator "${result.adminUser.fullName}" (${result.adminUser.email}).`,
        result.adminUser.id,
        result.adminUser.primaryDepartmentId
      );

      res.json({
        ok: true,
        password: result.password,
        passwordVersion: result.passwordVersion,
        adminUser: result.adminUser,
      });
    } catch (err) {
      handleRouteError(res, err, 'Could not reset administrator password.');
    }
  });

  app.get('/api/students/passwords', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const credentials = await listScopedStudentPasswordsInDb({
        isSuperAdmin: admin.rbacRole === 'SUPER_ADMIN',
        allowedDepartmentIds: admin.allowedDepartmentIds || [admin.departmentId],
      });
      res.json({ credentials });
    } catch (err) {
      handleRouteError(res, err, 'Could not load student credentials.');
    }
  });

  app.post('/api/students/passwords/generate', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = (req.body || {}) as {
        departmentId?: string;
        studentIds?: string[];
        forceIncrement?: boolean;
      };
      const isSuperAdmin = admin.rbacRole === 'SUPER_ADMIN';
      const allowedDepartmentIds = admin.allowedDepartmentIds || [admin.departmentId];
      if (!isSuperAdmin && body.departmentId && body.departmentId !== 'all' && !canAccessDepartment(admin, body.departmentId)) {
        res.status(403).json({
          error: 'Department Admins can only generate roll-number passwords for their own department.',
        });
        return;
      }
      const result = await generateRollPasswordsInDb({
        isSuperAdmin,
        allowedDepartmentIds,
        departmentId: isSuperAdmin ? body.departmentId : body.departmentId || admin.departmentId,
        studentIds: Array.isArray(body.studentIds) ? body.studentIds : undefined,
        forceIncrement: Boolean(body.forceIncrement),
      });
      await logAdminAction(
        admin,
        body.forceIncrement ? 'RESET_STUDENT_PASSWORDS' : 'GENERATE_STUDENT_PASSWORDS',
        'student',
        `${body.forceIncrement ? 'Reset' : 'Generated/verified'} roll-number passwords for ${result.count} student(s).`,
        body.studentIds?.[0] || body.departmentId || admin.departmentId,
        body.departmentId && body.departmentId !== 'all' ? body.departmentId : admin.departmentId
      );
      res.json({ ok: true, count: result.count, credentials: result.credentials });
    } catch (err) {
      handleRouteError(res, err, 'Could not generate roll-number passwords.');
    }
  });

  app.get('/api/admin/audit-logs', requireSuperAdmin, async (req, res) => {
    try {
      const departmentId = typeof req.query.departmentId === 'string' ? req.query.departmentId.trim() : '';
      const actorId = typeof req.query.actorId === 'string' ? req.query.actorId.trim() : '';
      const limit = Number(req.query.limit) || 150;

      const logs = await queryAuditLogsInDb({
        departmentIds: departmentId && departmentId !== 'all' ? [departmentId] : undefined,
        actorId: actorId || undefined,
        limit,
      });

      res.json({ logs });
    } catch (err) {
      handleRouteError(res, err, 'Could not load university audit logs.');
    }
  });

  app.get('/api/admin/department-logs', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const requestedDept =
        typeof req.query.departmentId === 'string' ? req.query.departmentId.trim() : '';

      if (admin.rbacRole === 'SUPER_ADMIN') {
        const logs = await queryAuditLogsInDb({
          departmentIds: requestedDept && requestedDept !== 'all' ? [requestedDept] : undefined,
          limit: 60,
        });
        res.json({ logs });
        return;
      }

      if (requestedDept && !canAccessDepartment(admin, requestedDept)) {
        res.status(403).json({
          error: 'You are not authorized to inspect activity logs for another department.',
        });
        return;
      }

      const logs = await queryAuditLogsInDb({
        departmentIds: requestedDept ? [requestedDept] : admin.allowedDepartmentIds,
        limit: 50,
      });
      res.json({ logs });
    } catch (err) {
      handleRouteError(res, err, 'Could not load department activity logs.');
    }
  });

  // ============================================================================
  // FEATURE 1: EMAIL NOTIFICATION SYSTEM (Super Admin, Dept Admins & Teachers)
  // ============================================================================
  app.get('/api/notifications', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const authorizedDepts = getAuthorizedDepartmentIds(admin);
      const roleFilter =
        req.query.role === 'SUPER_ADMIN' ||
        req.query.role === 'DEPARTMENT_ADMIN' ||
        req.query.role === 'TEACHER'
          ? (req.query.role as NotificationRecipientRole)
          : undefined;
      const limit = Number(req.query.limit) || 120;

      const [recipients, logs] = await Promise.all([
        listNotificationRecipientDirectoryInDb(authorizedDepts),
        listNotificationLogsInDb({
          departmentIds: authorizedDepts,
          role: roleFilter,
          limit,
        }),
      ]);

      res.json({
        smtp: getSmtpStatus(),
        recipients,
        logs,
      });
    } catch (err) {
      handleRouteError(res, err, 'Could not load notification center.');
    }
  });

  app.post('/api/notifications/send', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const authorizedDepts = getAuthorizedDepartmentIds(admin);
      const body = req.body as {
        targetRoles?: NotificationRecipientRole[];
        departmentId?: string;
        teacherIds?: string[];
        subject?: string;
        message?: string;
      };

      const targetRoles = Array.isArray(body.targetRoles)
        ? body.targetRoles.filter(
            (r): r is NotificationRecipientRole =>
              r === 'SUPER_ADMIN' || r === 'DEPARTMENT_ADMIN' || r === 'TEACHER'
          )
        : [];
      if (targetRoles.length === 0) {
        res.status(400).json({ error: 'Select at least one recipient group (Super Admin, Dept Admin, or Teachers).' });
        return;
      }

      const subject = body.subject?.trim() || '';
      const message = body.message?.trim() || '';
      if (subject.length < 3 || subject.length > 140) {
        res.status(400).json({ error: 'Email subject must be 3–140 characters.' });
        return;
      }
      if (message.length < 5 || message.length > 4000) {
        res.status(400).json({ error: 'Email message must be 5–4000 characters.' });
        return;
      }

      const deptFilter = body.departmentId?.trim();
      if (deptFilter && deptFilter !== 'all' && !canAccessDepartment(admin, deptFilter)) {
        res.status(403).json({ error: 'You cannot send notifications to an unauthorized department.' });
        return;
      }

      const directory = await listNotificationRecipientDirectoryInDb(authorizedDepts);
      const explicitTeacherSet =
        Array.isArray(body.teacherIds) && body.teacherIds.length > 0
          ? new Set(body.teacherIds)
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
        res.status(400).json({ error: 'No matching recipients found for the selected audience.' });
        return;
      }

      const logs = await sendAndLogNotifications({
        recipients,
        eventType: 'MANUAL_BROADCAST',
        subject,
        message,
        actorName: admin.fullName,
      });

      await logAdminAction(
        admin,
        'SEND_EMAIL_NOTIFICATION',
        'notification',
        `Dispatched notification "${subject}" to ${logs.length} recipient(s) [${targetRoles.join(', ')}].`,
        null,
        deptFilter && deptFilter !== 'all' ? deptFilter : admin.rbacRole === 'SUPER_ADMIN' ? null : admin.departmentId
      );

      const sentCount = logs.filter((l) => l.deliveryStatus === 'sent').length;
      const queuedCount = logs.filter((l) => l.deliveryStatus === 'queued_no_smtp').length;
      const failedCount = logs.filter((l) => l.deliveryStatus === 'failed').length;

      res.json({ sentCount, queuedCount, failedCount, logs });
    } catch (err) {
      handleRouteError(res, err, 'Could not dispatch notifications.');
    }
  });

  // ============================================================================
  // FEATURE 2: BACKUP & RECOVERY SYSTEM (Super Admin Only)
  // ============================================================================
  app.get('/api/backups', requireSuperAdmin, async (_req, res) => {
    try {
      const backups = await listBackupsInDb();
      res.json({ backups });
    } catch (err) {
      handleRouteError(res, err, 'Could not load backup snapshots.');
    }
  });

  app.post('/api/backups/create', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const label = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
      const backup = await createBackupInDb({
        label: label || undefined,
        reason: 'manual',
        createdBy: admin.fullName,
      });

      await logAdminAction(
        admin,
        'CREATE_BACKUP',
        'backup',
        `Created recovery snapshot "${backup.label}" (${backup.id}).`,
        backup.id
      );

      res.json({ backup });
    } catch (err) {
      handleRouteError(res, err, 'Could not create backup snapshot.');
    }
  });

  app.get('/api/backups/:id/download', requireSuperAdmin, async (req, res) => {
    try {
      const file = await getBackupFileInDb(req.params.id);
      if (!file) {
        res.status(404).json({ error: 'Backup snapshot not found.' });
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.send(file.content);
    } catch (err) {
      handleRouteError(res, err, 'Could not download backup snapshot.');
    }
  });

  app.post('/api/backups/:id/restore', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const result = await restoreBackupSnapshotInDb(req.params.id, admin.fullName);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await logAdminAction(
        admin,
        'RESTORE_BACKUP',
        'backup',
        `Restored system state from snapshot ${req.params.id}. Auto safety checkpoint: ${result.preRestoreBackup.id}.`,
        req.params.id
      );

      triggerAutomatedAlert({
        roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN'],
        eventType: 'RESTORE_BACKUP',
        subject: `[CampusGrid] System Backup Restored by ${admin.fullName}`,
        message: `University timetable data was restored from snapshot ${req.params.id}. An automatic pre-restore checkpoint (${result.preRestoreBackup.id}) was created.`,
        actorName: admin.fullName,
      });

      broadcastState(result.version, result.state);
      res.json({
        version: result.version,
        state: result.state,
        preRestoreBackup: result.preRestoreBackup,
      });
    } catch (err) {
      handleRouteError(res, err, 'Could not restore backup snapshot.');
    }
  });

  app.post('/api/backups/restore-upload', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const result = await restoreBackupPayloadInDb(req.body, admin.fullName);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await logAdminAction(
        admin,
        'RESTORE_BACKUP_UPLOAD',
        'backup',
        `Restored system state from uploaded backup file. Auto safety checkpoint: ${result.preRestoreBackup.id}.`,
        result.preRestoreBackup.id
      );

      triggerAutomatedAlert({
        roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN'],
        eventType: 'RESTORE_BACKUP',
        subject: `[CampusGrid] Uploaded Backup Restored by ${admin.fullName}`,
        message: `University timetable data was restored from an uploaded JSON backup file. Auto safety checkpoint: ${result.preRestoreBackup.id}.`,
        actorName: admin.fullName,
      });

      broadcastState(result.version, result.state);
      res.json({
        version: result.version,
        state: result.state,
        preRestoreBackup: result.preRestoreBackup,
      });
    } catch (err) {
      handleRouteError(res, err, 'Could not restore uploaded backup file.');
    }
  });

  app.delete('/api/backups/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const deleted = await deleteBackupInDb(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Backup snapshot not found.' });
        return;
      }
      await logAdminAction(
        admin,
        'DELETE_BACKUP',
        'backup',
        `Deleted backup snapshot ${req.params.id}.`,
        req.params.id
      );
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Could not delete backup snapshot.');
    }
  });

  // ============================================================================
  // FEATURE 3: STUDENT FEEDBACK ON TEACHERS
  // ============================================================================
  app.get('/api/feedback', async (req, res) => {
    try {
      const departmentId =
        typeof req.query.departmentId === 'string' && req.query.departmentId !== 'all'
          ? req.query.departmentId.trim()
          : undefined;
      const teacherId =
        typeof req.query.teacherId === 'string' ? req.query.teacherId.trim() : undefined;
      const data = await listTeacherFeedbackInDb({ departmentId, teacherId });
      res.json(data);
    } catch (err) {
      handleRouteError(res, err, 'Could not load teacher feedback.');
    }
  });

  app.post('/api/feedback', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const studentCtx = bearerToken ? await resolveStudentSessionInDb(bearerToken) : null;

      const body = req.body as {
        teacherId?: string;
        subjectId?: string;
        rating?: number;
        clarityRating?: number;
        punctualityRating?: number;
        comment?: string;
        studentName?: string;
        studentRollNumber?: string;
        isAnonymous?: boolean;
        semester?: number;
        section?: string;
        academicTerm?: string;
      };

      const teacherId = body.teacherId?.trim() || '';
      const rating = Number(body.rating);
      const comment = body.comment?.trim() || '';

      if (!teacherId) {
        res.status(400).json({ error: 'Please select a teacher to review.' });
        return;
      }
      if (Number.isNaN(rating) || rating < 1 || rating > 5) {
        res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
        return;
      }
      if (comment.length < 3 || comment.length > 800) {
        res.status(400).json({ error: 'Feedback comment must be 3–800 characters.' });
        return;
      }

      const result = await createTeacherFeedbackInDb({
        teacherId,
        subjectId: body.subjectId?.trim() || undefined,
        rating,
        clarityRating: body.clarityRating ? Number(body.clarityRating) : undefined,
        punctualityRating: body.punctualityRating ? Number(body.punctualityRating) : undefined,
        comment,
        studentName: studentCtx?.name || body.studentName?.trim().slice(0, 80),
        studentRollNumber: studentCtx?.rollNumber || body.studentRollNumber?.trim().slice(0, 40),
        submittedByStudentId: studentCtx?.id || undefined,
        isAnonymous: body.isAnonymous,
        semester: studentCtx?.semester || (body.semester ? Number(body.semester) : undefined),
        section: studentCtx?.section || body.section?.trim().slice(0, 20),
        academicTerm: body.academicTerm?.trim() || undefined,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      broadcastSseEvent({ type: 'feedback_updated', teacherId });
      res.json({ feedback: result.feedback });
    } catch (err) {
      handleRouteError(res, err, 'Could not submit teacher feedback.');
    }
  });

  app.delete('/api/feedback/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const existingData = await listTeacherFeedbackInDb();
      const target = existingData.feedback.find((f) => f.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Feedback entry not found.' });
        return;
      }
      if (!canAccessDepartment(admin, target.departmentId)) {
        res.status(403).json({
          error: 'You can only moderate feedback for teachers in your authorized department(s).',
        });
        return;
      }

      const result = await deleteTeacherFeedbackInDb(req.params.id);
      if (!result.ok) {
        res.status(404).json({ error: 'Feedback entry not found.' });
        return;
      }

      await logAdminAction(
        admin,
        'DELETE_TEACHER_FEEDBACK',
        'feedback',
        `Removed student feedback #${req.params.id} for ${target.teacherName}.`,
        req.params.id,
        target.departmentId
      );

      broadcastSseEvent({ type: 'feedback_updated', teacherId: target.teacherId });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Could not remove teacher feedback.');
    }
  });

  // University Branding & Academic Term Settings (Super Admin Only)
  app.put('/api/settings', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        universityName?: string;
        universityShortName?: string;
        universityTagline?: string;
        logoDataUrl?: string;
        brandPrimaryColor?: string;
        brandAccentColor?: string;
        academicTerm?: string;
        semestersCount?: number;
        maxSectionCapacity?: number;
        admissionsOpen?: boolean;
        admissionPortalUrl?: string;
        meritListUrl?: string;
        semesterStartDate?: string;
        semesterEndDate?: string;
        saasPlan?: SaasPlanConfig;
      };
      const validateOptionalHttpUrl = (raw?: string): string | undefined => {
        if (raw === undefined) return undefined;
        const t = raw.trim();
        if (!t) return '';
        try {
          const u = new URL(t);
          if (u.protocol !== 'http:' && u.protocol !== 'https:') {
            throw new Error('Only http/https allowed.');
          }
          return t;
        } catch {
          throw new Error('External portal/merit URL must start with http:// or https://');
        }
      };
      const safeAdmPortalUrl = validateOptionalHttpUrl(body?.admissionPortalUrl);
      const safeMeritListUrl = validateOptionalHttpUrl(body?.meritListUrl);
      const universityName = body?.universityName?.trim() || '';
      const rawShort = (body?.universityShortName ?? '').trim();
      const derivedShort = universityName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 3)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('')
        .slice(0, 8);
      const universityShortName = (rawShort || derivedShort || 'CG').slice(0, 8);
      const universityTagline =
        typeof body?.universityTagline === 'string'
          ? body.universityTagline.trim().slice(0, 100)
          : 'University Academic Scheduling ERP';
      const logoDataUrl = typeof body?.logoDataUrl === 'string' ? body.logoDataUrl.trim() : '';
      const brandPrimaryColor =
        typeof body?.brandPrimaryColor === 'string' &&
        /^#[0-9A-Fa-f]{6}$/.test(body.brandPrimaryColor.trim())
          ? body.brandPrimaryColor.trim().toUpperCase()
          : '#0F294A';
      const brandAccentColor =
        typeof body?.brandAccentColor === 'string' &&
        /^#[0-9A-Fa-f]{6}$/.test(body.brandAccentColor.trim())
          ? body.brandAccentColor.trim().toUpperCase()
          : '#D97706';
      const academicTerm = body?.academicTerm?.trim() || '';
      const semestersCount = Math.max(2, Math.min(12, Number(body?.semestersCount) || 8));

      if (universityName.length < 2 || universityName.length > 80) {
        res.status(400).json({ error: 'University name must be 2–80 characters.' });
        return;
      }
      if (universityShortName.length < 2 || universityShortName.length > 8) {
        res.status(400).json({ error: 'Short badge code must be 2–8 characters (e.g. NUST).' });
        return;
      }
      if (academicTerm.length < 2 || academicTerm.length > 40) {
        res.status(400).json({ error: 'Academic term must be 2–40 characters (e.g. Fall 2026).' });
        return;
      }
      if (logoDataUrl.length > 0) {
        const isSafeBase64Raster =
          /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(logoDataUrl) &&
          logoDataUrl.length <= 450_000;
        let isSafeHttps = false;
        if (!isSafeBase64Raster && logoDataUrl.length <= 500) {
          try {
            const parsed = new URL(logoDataUrl);
            isSafeHttps = parsed.protocol === 'https:';
          } catch {
            isSafeHttps = false;
          }
        }
        if (!isSafeBase64Raster && !isSafeHttps) {
          res.status(400).json({
            error:
              'Logo must be a valid PNG/JPG/WEBP upload (under 300KB) or an HTTPS image URL.',
          });
          return;
        }
      }

      const full = await updateUniversitySettingsInDb({
        universityName,
        universityShortName,
        universityTagline: universityTagline || 'University Academic Scheduling ERP',
        logoDataUrl,
        brandPrimaryColor,
        brandAccentColor,
        academicTerm,
        semestersCount,
        maxSectionCapacity: body?.maxSectionCapacity,
        admissionsOpen: body?.admissionsOpen,
        admissionPortalUrl: safeAdmPortalUrl,
        meritListUrl: safeMeritListUrl,
        semesterStartDate: body?.semesterStartDate,
        semesterEndDate: body?.semesterEndDate,
        saasPlan: body?.saasPlan,
      });

      await logAdminAction(
        admin,
        'UPDATE_UNIVERSITY_SETTINGS',
        'settings',
        `Updated branding to "${universityName}" (${universityShortName}) · ${academicTerm} · ${semestersCount} semesters.`
      );

      broadcastState(full.version, full.state);
      res.json(full);
    } catch (err) {
      handleRouteError(res, err, 'Could not save university settings.');
    }
  });

  // Departments CRUD (Super Admin Only)
  app.post('/api/departments', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        code?: string;
        name?: string;
        faculty?: string;
        adminPassword?: string;
      };

      const rawName = body?.name?.trim() || '';
      const rawCode = (body?.code?.trim() || '').toUpperCase();
      const faculty = body?.faculty === 'Arts' ? 'Arts' : 'Science';
      const adminPassword = body?.adminPassword || '';

      if (rawName.length < 2 || rawName.length > 60) {
        res.status(400).json({ error: 'Department name must be between 2 and 60 characters.' });
        return;
      }
      if (!/^[A-Z0-9]{2,8}$/.test(rawCode)) {
        res.status(400).json({ error: 'Department code must be 2–8 letters or numbers (e.g. MATH, BBA).' });
        return;
      }
      if (adminPassword.length < 4) {
        res.status(400).json({ error: 'Department admin password must be at least 4 characters.' });
        return;
      }

      const result = await createDepartmentInDb({
        code: rawCode,
        name: rawName,
        faculty,
        adminPassword,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await logAdminAction(
        admin,
        'CREATE_DEPARTMENT',
        'department',
        `Created department "${rawName}" (${rawCode}, ${faculty} Faculty) with dedicated administrator account.`,
        result.department.id,
        result.department.id
      );

      broadcastState(result.version, result.state);
      res.json({
        department: result.department,
        version: result.version,
        state: result.state,
      });
    } catch (err) {
      handleRouteError(res, err, 'Could not create department.');
    }
  });

  app.put('/api/departments/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const { id } = req.params;
      const body = req.body as { name?: string; faculty?: string };
      const nextName = body?.name?.trim() || '';
      const nextFaculty = body?.faculty === 'Arts' ? 'Arts' : 'Science';

      if (nextName.length < 2 || nextName.length > 60) {
        res.status(400).json({ error: 'Department name must be between 2 and 60 characters.' });
        return;
      }

      const result = await updateDepartmentInDb(id, {
        name: nextName,
        faculty: nextFaculty,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await logAdminAction(
        admin,
        'UPDATE_DEPARTMENT',
        'department',
        `Updated department "${nextName}" (${nextFaculty} Faculty).`,
        id,
        id
      );

      broadcastState(result.version, result.state);
      res.json({ version: result.version, state: result.state });
    } catch (err) {
      handleRouteError(res, err, 'Could not update department.');
    }
  });

  app.delete('/api/departments/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const { id } = req.params;
      const result = await deleteDepartmentInDb(id, '');
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await logAdminAction(
        admin,
        'DELETE_DEPARTMENT',
        'department',
        `Deleted department ID "${id}".`,
        id,
        null
      );

      broadcastState(result.version, result.state);
      res.json({ version: result.version, state: result.state });
    } catch (err) {
      handleRouteError(res, err, 'Could not delete department.');
    }
  });

  // Classes & Sections CRUD
  app.post(
    '/api/classes',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const body = req.body as {
          departmentId?: string;
          name?: string;
          program?: string;
          semester?: number;
          shift?: string;
          initialSections?: string[];
        };

        const rawName = body?.name?.trim() || '';
        if (rawName.length < 2 || rawName.length > 80) {
          res.status(400).json({ error: 'Class name must be 2–80 characters (e.g., BS IT 5th Semester).' });
          return;
        }

        const requestedDept = body?.departmentId?.trim() || admin.departmentId;
        const targetDeptId =
          admin.rbacRole === 'SUPER_ADMIN'
            ? requestedDept && requestedDept !== 'all'
              ? requestedDept
              : 'dept-cs'
            : requestedDept;

        if (!canAccessDepartment(admin, targetDeptId)) {
          res.status(403).json({
            error: 'You are not authorized to create classes in this department.',
          });
          return;
        }

        const semester = Math.max(1, Math.min(12, Number(body?.semester) || 1));
        const shift = normalizeSubjectShift(body?.shift);
        const program = body?.program?.trim().slice(0, 40) || '';
        const initialSections = Array.isArray(body?.initialSections)
          ? body.initialSections.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
          : ['A'];

        const result = await createClassInDb({
          departmentId: targetDeptId,
          name: rawName,
          program,
          semester,
          shift,
          initialSections,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        await logAdminAction(
          admin,
          'CREATE_CLASS',
          'class',
          `Created class "${result.academicClass.name}" (${shift} Shift) in ${targetDeptId}.`,
          result.academicClass.id,
          targetDeptId
        );

        broadcastState(result.version, result.state);
        res.json({
          academicClass: result.academicClass,
          version: result.version,
          state: result.state,
        });
      } catch (err) {
        handleRouteError(res, err, 'Could not create class.');
      }
    }
  );

  app.put(
    '/api/classes/:id',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = (current.state.classes || []).find((c) => c.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Class not found.' });
          return;
        }
        if (!canAccessDepartment(admin, existing.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to edit classes in another department.',
          });
          return;
        }

        const body = req.body as {
          name?: string;
          program?: string;
          semester?: number;
          shift?: string;
        };
        const nextName = body?.name?.trim() || existing.name;
        if (nextName.length < 2 || nextName.length > 80) {
          res.status(400).json({ error: 'Class name must be 2–80 characters.' });
          return;
        }

        const nextProgram = body?.program?.trim() || existing.program;
        const nextSem = body?.semester ? Math.max(1, Math.min(12, Number(body.semester))) : existing.semester;
        const nextShift = body?.shift ? normalizeSubjectShift(body.shift) : existing.shift;

        const result = await updateClassInDb(id, {
          name: nextName,
          program: nextProgram,
          semester: nextSem,
          shift: nextShift,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        await logAdminAction(
          admin,
          'UPDATE_CLASS',
          'class',
          `Updated class "${nextName}" (Sem ${nextSem}, ${nextShift} Shift).`,
          id,
          existing.departmentId
        );

        broadcastState(result.version, result.state);
        res.json({ version: result.version, state: result.state });
      } catch (err) {
        handleRouteError(res, err, 'Could not update class.');
      }
    }
  );

  app.delete(
    '/api/classes/:id',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = (current.state.classes || []).find((c) => c.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Class not found.' });
          return;
        }
        if (!canAccessDepartment(admin, existing.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to delete classes from another department.',
          });
          return;
        }

        const result = await deleteClassInDb(id);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        await logAdminAction(
          admin,
          'DELETE_CLASS',
          'class',
          `Deleted class "${existing.name}" and its sections.`,
          id,
          existing.departmentId
        );

        broadcastState(result.version, result.state);
        res.json({ version: result.version, state: result.state });
      } catch (err) {
        handleRouteError(res, err, 'Could not delete class.');
      }
    }
  );

  app.post(
    '/api/sections',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const body = req.body as {
          classId?: string;
          name?: string;
          enrolledStudents?: number;
          students?: unknown;
        };

        const classId = body?.classId?.trim() || '';
        const rawName = body?.name?.trim() || '';
        if (!classId || !rawName || rawName.length > 30) {
          res.status(400).json({ error: 'Valid classId and section name (1–30 chars) are required.' });
          return;
        }

        const current = await loadFullState();
        const parentClass = (current.state.classes || []).find((c) => c.id === classId);
        if (!parentClass) {
          res.status(404).json({ error: 'Parent class not found.' });
          return;
        }
        if (!canAccessDepartment(admin, parentClass.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to create sections in another department.',
          });
          return;
        }

        const students = sanitizeSectionStudents(body?.students);
        const enrolledStudents =
          body?.enrolledStudents !== undefined
            ? Math.max(5, Math.min(250, Number(body.enrolledStudents) || 45))
            : students.length > 0
            ? Math.max(5, students.length)
            : 45;

        const result = await createSectionInDb({
          classId,
          name: rawName,
          enrolledStudents,
          students,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        await logAdminAction(
          admin,
          'CREATE_SECTION',
          'section',
          `Added Section "${result.section.name}" under ${parentClass.name}.`,
          result.section.id,
          parentClass.departmentId
        );

        broadcastState(result.version, result.state);
        res.json({
          section: result.section,
          version: result.version,
          state: result.state,
        });
      } catch (err) {
        handleRouteError(res, err, 'Could not create section.');
      }
    }
  );

  app.put(
    '/api/sections/:id',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = (current.state.sections || []).find((s) => s.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Section not found.' });
          return;
        }
        if (!canAccessDepartment(admin, existing.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to edit sections in another department.',
          });
          return;
        }

        const body = req.body as {
          name?: string;
          enrolledStudents?: number;
          students?: unknown;
        };
        if (body?.name !== undefined && (!body.name.trim() || body.name.trim().length > 30)) {
          res.status(400).json({ error: 'Section name must be 1–30 characters.' });
          return;
        }

        const students = body?.students !== undefined ? sanitizeSectionStudents(body.students) : undefined;
        const enrolledStudents =
          body?.enrolledStudents !== undefined
            ? Math.max(5, Math.min(250, Number(body.enrolledStudents) || existing.enrolledStudents))
            : undefined;

        const result = await updateSectionInDb(id, {
          name: body?.name?.trim(),
          enrolledStudents,
          students,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        await logAdminAction(
          admin,
          'UPDATE_SECTION',
          'section',
          `Updated Section "${body?.name?.trim() || existing.name}" (${enrolledStudents ?? existing.enrolledStudents} seats).`,
          id,
          existing.departmentId
        );

        broadcastState(result.version, result.state);
        res.json({ version: result.version, state: result.state });
      } catch (err) {
        handleRouteError(res, err, 'Could not update section.');
      }
    }
  );

  app.delete(
    '/api/sections/:id',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = (current.state.sections || []).find((s) => s.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Section not found.' });
          return;
        }
        if (!canAccessDepartment(admin, existing.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to delete sections from another department.',
          });
          return;
        }

        const result = await deleteSectionInDb(id);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        await logAdminAction(
          admin,
          'DELETE_SECTION',
          'section',
          `Deleted Section "${existing.name}".`,
          id,
          existing.departmentId
        );

        broadcastState(result.version, result.state);
        res.json({ version: result.version, state: result.state });
      } catch (err) {
        handleRouteError(res, err, 'Could not delete section.');
      }
    }
  );

  // Generate Clash-Free Timetable
  app.post(
    '/api/generate',
    requirePermission('generateTimetable'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const requestedDept =
          typeof req.body?.departmentId === 'string' ? req.body.departmentId.trim() : '';
        const requestedClassId =
          typeof req.body?.classId === 'string' ? req.body.classId.trim() : '';
        const requestedSectionId =
          typeof req.body?.sectionId === 'string' ? req.body.sectionId.trim() : '';

        let targetDepartmentIds: string[] | undefined;
        let resolvedDeptForScope: string | undefined;

        if (requestedSectionId || requestedClassId) {
          const current = await loadFullState();
          if (requestedSectionId) {
            const sec = (current.state.sections || []).find((s) => s.id === requestedSectionId);
            if (!sec) {
              res.status(404).json({ error: 'Target section not found.' });
              return;
            }
            resolvedDeptForScope = sec.departmentId;
          } else if (requestedClassId) {
            const cls = (current.state.classes || []).find((c) => c.id === requestedClassId);
            if (!cls) {
              res.status(404).json({ error: 'Target class not found.' });
              return;
            }
            resolvedDeptForScope = cls.departmentId;
          }

          if (resolvedDeptForScope && !canAccessDepartment(admin, resolvedDeptForScope)) {
            res.status(403).json({
              error: 'You can only generate timetables for classes and sections in your authorized department(s).',
            });
            return;
          }
          if (resolvedDeptForScope) {
            targetDepartmentIds = [resolvedDeptForScope];
          }
        } else if (admin.rbacRole === 'SUPER_ADMIN') {
          if (requestedDept && requestedDept !== 'all') {
            targetDepartmentIds = [requestedDept];
          }
        } else {
          if (requestedDept && requestedDept !== 'all') {
            if (!canAccessDepartment(admin, requestedDept)) {
              res.status(403).json({
                error: 'You can only generate timetables for your authorized department(s).',
              });
              return;
            }
            targetDepartmentIds = [requestedDept];
          } else {
            targetDepartmentIds = admin.allowedDepartmentIds;
          }
        }

        const full = await regenerateTimetableInDb({
          departmentIds: targetDepartmentIds,
          classId: requestedClassId || undefined,
          sectionId: requestedSectionId || undefined,
        });

        await logAdminAction(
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
          requestedSectionId || requestedClassId || (targetDepartmentIds?.length === 1 ? targetDepartmentIds[0] : 'all'),
          targetDepartmentIds?.length === 1 ? targetDepartmentIds[0] : null
        );

        const scopedDept = targetDepartmentIds?.length === 1 ? targetDepartmentIds[0] : null;
        triggerAutomatedAlert({
          roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'],
          departmentId: scopedDept,
          eventType: 'GENERATE_TIMETABLE',
          subject: `[CampusGrid] Timetable Updated (${full.state.academicTerm || 'Current Term'})`,
          message: `${admin.fullName} published a newly generated clash-free timetable (${full.state.timetable.length} total scheduled sessions). Check CampusGrid for updated class timings and rooms.`,
          actorName: admin.fullName,
        });

        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Timetable generation failed.');
      }
    }
  );

  // Teachers CRUD
  app.post(
    '/api/teachers',
    requirePermission('manageTeachers'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const body = req.body as Omit<Teacher, 'id'>;

        if (!body?.name?.trim() || !body?.employeeCode?.trim()) {
          res.status(400).json({ error: 'Teacher name and employee code are required.' });
          return;
        }

        const requestedDeptId = body.departmentId?.trim() || admin.departmentId;
        const targetDeptId =
          admin.rbacRole === 'SUPER_ADMIN'
            ? requestedDeptId && requestedDeptId !== 'all'
              ? requestedDeptId
              : 'dept-cs'
            : requestedDeptId;

        if (!canAccessDepartment(admin, targetDeptId)) {
          res.status(403).json({
            error: 'You are not authorized to add teachers to this department.',
          });
          return;
        }

        const shift = normalizeTeacherShift(body.shift);
        const newTeacher: Teacher = {
          id: `tch-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          employeeCode: body.employeeCode.trim(),
          name: body.name.trim(),
          email: body.email?.trim().toLowerCase() || undefined,
          qualification: body.qualification?.trim() || 'MS / MPhil',
          departmentId: targetDeptId,
          shift,
          maxLecturesPerDay: Math.max(
            1,
            Math.min(8, Number(body.maxLecturesPerDay) || (shift === 'Both' ? 4 : 3))
          ),
          maxLecturesPerWeek: Math.max(
            2,
            Math.min(30, Number(body.maxLecturesPerWeek) || (shift === 'Both' ? 16 : 12))
          ),
          maxCreditHoursPerSemester:
            body.maxCreditHoursPerSemester !== undefined
              ? Math.max(3, Math.min(24, Number(body.maxCreditHoursPerSemester)))
              : undefined,
          unavailableDays: Array.isArray(body.unavailableDays) ? body.unavailableDays : [],
          unavailableSlots: Array.isArray(body.unavailableSlots)
            ? body.unavailableSlots.map(Number).filter((n) => !Number.isNaN(n))
            : [],
          preferredDays: Array.isArray(body.preferredDays) ? body.preferredDays : [],
          preferredSlots: Array.isArray(body.preferredSlots)
            ? body.preferredSlots.map(Number).filter((n) => !Number.isNaN(n))
            : [],
          preferenceNotes: body.preferenceNotes?.trim() || undefined,
          preferredSubjects: Array.isArray(body.preferredSubjects)
            ? Array.from(new Set(body.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
            : [],
        };

        const result = await createTeacherInDb(newTeacher);

        await logAdminAction(
          admin,
          'CREATE_TEACHER',
          'teacher',
          `Added teacher "${newTeacher.name}" (${newTeacher.employeeCode}) to ${targetDeptId}.`,
          newTeacher.id,
          targetDeptId
        );

        broadcastState(result.version, result.state);
        res.json(result);
      } catch (err) {
        handleRouteError(res, err, 'Could not add teacher.');
      }
    }
  );

  // Bulk CSV Teacher Import
  app.post(
    '/api/teachers/bulk',
    requirePermission('manageTeachers'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { rows } = req.body as {
          rows?: Array<{
            employeeCode?: string;
            name?: string;
            email?: string;
            qualification?: string;
            department?: string;
            shift?: string;
            maxLecturesPerDay?: number;
            maxLecturesPerWeek?: number;
          }>;
        };

        if (!Array.isArray(rows) || rows.length === 0) {
          res.status(400).json({ error: 'Provide at least one teacher row to import.' });
          return;
        }
        if (rows.length > 250) {
          res.status(400).json({ error: 'Maximum 250 rows can be imported per batch.' });
          return;
        }

        const current = await loadFullState();
        const toInsert: Teacher[] = [];

        for (let idx = 0; idx < rows.length; idx++) {
          const row = rows[idx];
          const name = row?.name?.trim();
          if (!name) continue;

          let deptId =
            admin.rbacRole === 'SUPER_ADMIN'
              ? current.state.departments[0]?.id || 'dept-cs'
              : admin.departmentId;

          if (row.department?.trim()) {
            const q = row.department.trim().toLowerCase();
            const matched = current.state.departments.find(
              (d) =>
                d.id.toLowerCase() === q ||
                d.code.toLowerCase() === q ||
                d.name.toLowerCase() === q
            );
            if (matched) {
              deptId = matched.id;
            } else if (admin.rbacRole !== 'SUPER_ADMIN') {
              res.status(403).json({
                error: `CSV row ${idx + 1} references unknown or unauthorized department "${row.department}".`,
              });
              return;
            }
          }

          if (!canAccessDepartment(admin, deptId)) {
            res.status(403).json({
              error: `CSV row ${idx + 1} targets department "${deptId}", which is outside your assigned access.`,
            });
            return;
          }

          const deptCode =
            current.state.departments.find((d) => d.id === deptId)?.code || 'FAC';
          const shift = normalizeTeacherShift(row.shift);
          const seq = current.state.teachers.length + toInsert.length + 1;
          toInsert.push({
            id: `tch-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
            employeeCode:
              row.employeeCode?.trim() || `TCH-${deptCode}-${String(seq).padStart(2, '0')}`,
            name,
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
          res.status(400).json({ error: 'No valid teacher names found in CSV rows.' });
          return;
        }

        const full = await bulkCreateTeachersInDb(toInsert);
        await logAdminAction(
          admin,
          'BULK_IMPORT_TEACHERS',
          'teacher',
          `Bulk imported ${toInsert.length} teacher(s) via CSV.`,
          null,
          admin.rbacRole === 'SUPER_ADMIN' ? null : admin.departmentId
        );
        broadcastState(full.version, full.state);
        res.json({ importedCount: toInsert.length, ...full });
      } catch (err) {
        handleRouteError(res, err, 'Bulk teacher import failed.');
      }
    }
  );

  // Public Teacher Onboarding Form Submission
  app.post('/api/public/teacher-intake', async (req, res) => {
    try {
      const body = req.body as {
        name?: string;
        email?: string;
        qualification?: string;
        departmentId?: string;
        department?: string;
        shift?: string;
        maxLecturesPerDay?: number;
        maxLecturesPerWeek?: number;
        unavailableDays?: DayOfWeek[];
        preferredDays?: DayOfWeek[];
        preferredSlots?: number[];
        preferenceNotes?: string;
        preferredSubjects?: string[];
      };

      const rawName = body?.name?.trim();
      const rawQual = body?.qualification?.trim();
      if (!rawName || !rawQual) {
        res.status(400).json({ error: 'Teacher name and qualification are required.' });
        return;
      }

      const current = await loadFullState();
      const deptInput = (body.departmentId || body.department || 'dept-cs').trim().toLowerCase();
      const matchedDept =
        current.state.departments.find(
          (d) =>
            d.id.toLowerCase() === deptInput ||
            d.code.toLowerCase() === deptInput ||
            d.name.toLowerCase().includes(deptInput)
        ) || current.state.departments[0];

      const shift = normalizeTeacherShift(body.shift);
      const deptCount =
        current.state.teachers.filter((t) => t.departmentId === matchedDept.id).length + 1;
      const employeeCode = `TCH-${matchedDept.code}-${String(deptCount).padStart(2, '0')}`;

      const newTeacher: Teacher = {
        id: `tch-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        employeeCode,
        name: rawName,
        email: body.email?.trim().toLowerCase() || undefined,
        qualification: rawQual,
        departmentId: matchedDept.id,
        shift,
        maxLecturesPerDay: Math.max(
          1,
          Math.min(8, Number(body.maxLecturesPerDay) || (shift === 'Both' ? 4 : 3))
        ),
        maxLecturesPerWeek: Math.max(
          2,
          Math.min(30, Number(body.maxLecturesPerWeek) || (shift === 'Both' ? 16 : 12))
        ),
        unavailableDays: Array.isArray(body.unavailableDays) ? body.unavailableDays : [],
        unavailableSlots: [],
        preferredDays: Array.isArray(body.preferredDays) ? body.preferredDays : [],
        preferredSlots: Array.isArray(body.preferredSlots)
          ? body.preferredSlots.map(Number).filter((n) => !Number.isNaN(n))
          : [],
        preferenceNotes: body.preferenceNotes?.trim() || undefined,
        preferredSubjects: Array.isArray(body.preferredSubjects)
          ? Array.from(new Set(body.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
          : [],
      };

      const result = await createTeacherInDb(newTeacher);

      triggerAutomatedAlert({
        roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'],
        departmentId: matchedDept.id,
        teacherId: newTeacher.id,
        eventType: 'PUBLIC_TEACHER_INTAKE',
        subject: `[CampusGrid] New Faculty Registration: ${newTeacher.name}`,
        message: `${newTeacher.name} (${newTeacher.employeeCode}, ${newTeacher.qualification}) registered under ${matchedDept.name} (${newTeacher.shift} Shift).`,
        actorName: newTeacher.name,
      });

      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Teacher onboarding failed.');
    }
  });

  app.put(
    '/api/teachers/:id',
    requirePermission('manageTeachers'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = current.state.teachers.find((t) => t.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Teacher not found.' });
          return;
        }
        if (!canAccessDepartment(admin, existing.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to edit teachers in another department.',
          });
          return;
        }

        const body = req.body as Partial<Teacher>;
        const nextDeptId = body.departmentId?.trim() || existing.departmentId;
        if (!canAccessDepartment(admin, nextDeptId)) {
          res.status(403).json({
            error: 'You cannot reassign a teacher to an unauthorized department.',
          });
          return;
        }

        const updated: Teacher = {
          ...existing,
          employeeCode: body.employeeCode?.trim() || existing.employeeCode,
          name: body.name?.trim() || existing.name,
          email:
            body.email !== undefined
              ? body.email.trim().toLowerCase() || undefined
              : existing.email,
          qualification:
            body.qualification !== undefined
              ? body.qualification.trim() || existing.qualification
              : existing.qualification,
          departmentId: nextDeptId,
          shift: body.shift ? normalizeTeacherShift(body.shift) : existing.shift,
          maxLecturesPerDay: Math.max(
            1,
            Math.min(8, Number(body.maxLecturesPerDay) || existing.maxLecturesPerDay)
          ),
          maxLecturesPerWeek:
            body.maxLecturesPerWeek !== undefined
              ? Math.max(2, Math.min(30, Number(body.maxLecturesPerWeek) || 12))
              : existing.maxLecturesPerWeek ?? (existing.shift === 'Both' ? 16 : 12),
          maxCreditHoursPerSemester:
            body.maxCreditHoursPerSemester !== undefined
              ? Math.max(3, Math.min(24, Number(body.maxCreditHoursPerSemester)))
              : existing.maxCreditHoursPerSemester,
          unavailableDays: Array.isArray(body.unavailableDays)
            ? body.unavailableDays
            : existing.unavailableDays ?? [],
          unavailableSlots: Array.isArray(body.unavailableSlots)
            ? body.unavailableSlots.map(Number).filter((n) => !Number.isNaN(n))
            : existing.unavailableSlots ?? [],
          preferredDays: Array.isArray(body.preferredDays)
            ? body.preferredDays
            : existing.preferredDays ?? [],
          preferredSlots: Array.isArray(body.preferredSlots)
            ? body.preferredSlots.map(Number).filter((n) => !Number.isNaN(n))
            : existing.preferredSlots ?? [],
          preferenceNotes:
            body.preferenceNotes !== undefined
              ? body.preferenceNotes.trim() || undefined
              : existing.preferenceNotes,
          preferredSubjects: Array.isArray(body.preferredSubjects)
            ? Array.from(new Set(body.preferredSubjects.map((s) => String(s).trim()).filter(Boolean)))
            : existing.preferredSubjects ?? [],
        };

        const full = await updateTeacherInDb(id, updated);
        await logAdminAction(
          admin,
          'UPDATE_TEACHER',
          'teacher',
          `Updated teacher "${updated.name}" (${updated.employeeCode}).`,
          updated.id,
          updated.departmentId
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not update teacher.');
      }
    }
  );

  // Teacher Self-Service Profile (Max Credit Hours & Unavailability Days/Slots)
  app.put('/api/teachers/:id/self-profile', async (req, res) => {
    try {
      const { id } = req.params;
      if (!id || id === '__proto__' || id === 'constructor' || id === 'prototype') {
        res.status(400).json({ error: 'Invalid teacher identifier.' });
        return;
      }
      const body = req.body as {
        maxCreditHoursPerSemester?: number;
        unavailableDays?: DayOfWeek[];
        unavailableSlots?: number[];
        preferenceNotes?: string;
      };
      const result = await updateTeacherSelfProfileInDb(id, {
        maxCreditHoursPerSemester: body?.maxCreditHoursPerSemester,
        unavailableDays: body?.unavailableDays,
        unavailableSlots: body?.unavailableSlots,
        preferenceNotes: body?.preferenceNotes,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not update faculty workload and unavailability settings.');
    }
  });

  app.delete(
    '/api/teachers/:id',
    requirePermission('manageTeachers'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = current.state.teachers.find((t) => t.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Teacher not found.' });
          return;
        }
        if (!canAccessDepartment(admin, existing.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to delete teachers from another department.',
          });
          return;
        }

        const full = await deleteTeacherInDb(id);
        await logAdminAction(
          admin,
          'DELETE_TEACHER',
          'teacher',
          `Deleted teacher "${existing.name}" (${existing.employeeCode}).`,
          id,
          existing.departmentId
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not delete teacher.');
      }
    }
  );

  // Subjects CRUD & Bulk CSV
  app.post(
    '/api/subjects',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const body = req.body as Omit<Subject, 'id'>;
        if (!body?.name?.trim() || !body?.code?.trim()) {
          res.status(400).json({ error: 'Subject code and title are required.' });
          return;
        }

        const requestedDept = body.departmentId?.trim() || admin.departmentId;
        const targetDeptId =
          admin.rbacRole === 'SUPER_ADMIN'
            ? requestedDept && requestedDept !== 'all'
              ? requestedDept
              : 'dept-cs'
            : requestedDept;

        if (!canAccessDepartment(admin, targetDeptId)) {
          res.status(403).json({
            error: 'You are not authorized to add subjects to this department.',
          });
          return;
        }

        const current = await loadFullState();
        const rawTeacherId = typeof body.teacherId === 'string' ? body.teacherId.trim() : '';
        const normalizedTeacherId = rawTeacherId === '__TBA__' ? '' : rawTeacherId;
        if (normalizedTeacherId) {
          const assignedTeacher = current.state.teachers.find((t) => t.id === normalizedTeacherId);
          if (!assignedTeacher) {
            res.status(400).json({ error: 'Selected teacher does not exist.' });
            return;
          }
        }

        const resolvedSection = body.sectionId
          ? (current.state.sections || []).find((s) => s.id === body.sectionId)
          : undefined;
        if (body.sectionId && !resolvedSection) {
          res.status(400).json({ error: 'Selected section does not exist.' });
          return;
        }
        if (resolvedSection && !canAccessDepartment(admin, resolvedSection.departmentId)) {
          res.status(403).json({ error: 'Selected section belongs to an unauthorized department.' });
          return;
        }

        const effectiveClassId = resolvedSection?.classId || body.classId;
        const resolvedClass = effectiveClassId
          ? (current.state.classes || []).find((c) => c.id === effectiveClassId)
          : undefined;
        if (effectiveClassId && !resolvedClass) {
          res.status(400).json({ error: 'Selected class does not exist.' });
          return;
        }
        if (resolvedClass && !canAccessDepartment(admin, resolvedClass.departmentId)) {
          res.status(403).json({ error: 'Selected class belongs to an unauthorized department.' });
          return;
        }

        const totalLectures = Math.max(1, Math.min(6, Number(body.lecturesPerWeek) || 3));
        const isLab = Boolean(body.isLab);
        const labHoursPerWeek = isLab
          ? Math.max(
              1,
              Math.min(
                totalLectures,
                body.labHoursPerWeek !== undefined ? Number(body.labHoursPerWeek) : totalLectures
              )
            )
          : undefined;

        const newSubject: Subject = {
          id: `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          code: body.code.trim(),
          name: body.name.trim(),
          departmentId: resolvedClass?.departmentId || targetDeptId,
          classId: resolvedClass?.id,
          sectionId: resolvedSection?.id,
          semester: resolvedClass?.semester || Math.max(1, Math.min(12, Number(body.semester) || 1)),
          section: resolvedSection?.name || body.section?.trim() || 'A',
          enrolledStudents: Math.max(
            5,
            Math.min(
              250,
              Number(body.enrolledStudents) ||
                resolvedSection?.enrolledStudents ||
                (isLab ? 32 : 40)
            )
          ),
          shift: resolvedClass?.shift || normalizeSubjectShift(body.shift),
          subjectCategory: normalizeSubjectCategory(body.subjectCategory),
          isLab,
          labHoursPerWeek,
          preferredLabType: isLab ? body.preferredLabType || 'Computer Lab' : undefined,
          requiredEquipment: isLab ? body.requiredEquipment?.trim() || undefined : undefined,
          hecCreditFormat: body.hecCreditFormat,
          theoryCredits: body.theoryCredits,
          labCredits: body.labCredits,
          creditHours: body.creditHours,
          lecturesPerWeek: totalLectures,
          teacherId: normalizedTeacherId,
        };

        const full = await createSubjectInDb(newSubject);
        await logAdminAction(
          admin,
          'CREATE_SUBJECT',
          'subject',
          `Added subject "${newSubject.code} ${newSubject.name}" to ${newSubject.departmentId}.`,
          newSubject.id,
          newSubject.departmentId
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not create subject.');
      }
    }
  );

  app.post(
    '/api/subjects/bulk',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { rows } = req.body as {
          rows?: Array<{
            code?: string;
            name?: string;
            department?: string;
            semester?: number;
            section?: string;
            shift?: string;
            enrolledStudents?: number;
            lecturesPerWeek?: number;
            isLab?: boolean;
            labHoursPerWeek?: number;
            subjectCategory?: string;
            category?: string;
            teacherNameOrCode?: string;
          }>;
        };

        if (!Array.isArray(rows) || rows.length === 0) {
          res.status(400).json({ error: 'Provide at least one subject row to import.' });
          return;
        }
        if (rows.length > 250) {
          res.status(400).json({ error: 'Maximum 250 rows can be imported per batch.' });
          return;
        }

        const current = await loadFullState();
        const toInsert: Subject[] = [];

        for (let idx = 0; idx < rows.length; idx++) {
          const row = rows[idx];
          const code = row?.code?.trim();
          const name = row?.name?.trim();
          if (!code || !name) continue;

          let deptId =
            admin.rbacRole === 'SUPER_ADMIN'
              ? current.state.departments[0]?.id || 'dept-cs'
              : admin.departmentId;

          if (row.department?.trim()) {
            const q = row.department.trim().toLowerCase();
            const matchedDept = current.state.departments.find(
              (d) =>
                d.id.toLowerCase() === q ||
                d.code.toLowerCase() === q ||
                d.name.toLowerCase() === q
            );
            if (matchedDept) {
              deptId = matchedDept.id;
            } else if (admin.rbacRole !== 'SUPER_ADMIN') {
              res.status(403).json({
                error: `CSV row ${idx + 1} references unknown or unauthorized department "${row.department}".`,
              });
              return;
            }
          }

          if (!canAccessDepartment(admin, deptId)) {
            res.status(403).json({
              error: `CSV row ${idx + 1} targets department "${deptId}", which is outside your assigned access.`,
            });
            return;
          }

          const deptTeachers = current.state.teachers.filter((t) => t.departmentId === deptId);
          const teacherQ = (row.teacherNameOrCode || '').trim().toLowerCase();
          const matchedTeacher =
            (teacherQ && teacherQ !== 'tba' && teacherQ !== 'unassigned'
              ? deptTeachers.find(
                  (t) =>
                    t.employeeCode.toLowerCase() === teacherQ ||
                    t.name.toLowerCase().includes(teacherQ)
                ) ||
                current.state.teachers.find(
                  (t) =>
                    t.employeeCode.toLowerCase() === teacherQ ||
                    t.name.toLowerCase().includes(teacherQ)
                )
              : undefined) ||
            deptTeachers[0] ||
            undefined;

          const lecturesPerWeek = Math.max(1, Math.min(6, Number(row.lecturesPerWeek) || 3));
          const parsedLabHours =
            row.labHoursPerWeek !== undefined ? Number(row.labHoursPerWeek) : undefined;
          const isLab =
            Boolean(row.isLab) || (parsedLabHours !== undefined && parsedLabHours > 0);
          const labHoursPerWeek = isLab
            ? Math.max(
                1,
                Math.min(
                  lecturesPerWeek,
                  parsedLabHours && parsedLabHours > 0 ? parsedLabHours : lecturesPerWeek
                )
              )
            : undefined;

          toInsert.push({
            id: `sub-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
            code,
            name,
            departmentId: deptId,
            semester: Math.max(1, Math.min(12, Number(row.semester) || 1)),
            section: (row.section?.trim() || 'A').toUpperCase(),
            enrolledStudents: Math.max(
              5,
              Math.min(250, Number(row.enrolledStudents) || (isLab ? 32 : 40))
            ),
            shift: normalizeSubjectShift(row.shift),
            subjectCategory: normalizeSubjectCategory(row.subjectCategory ?? row.category),
            isLab,
            labHoursPerWeek,
            preferredLabType: isLab
              ? deptId === 'dept-phy'
                ? 'Physics Lab'
                : 'Computer Lab'
              : undefined,
            hecCreditFormat: (row as { hecCreditFormat?: string }).hecCreditFormat,
            theoryCredits: (row as { theoryCredits?: number }).theoryCredits,
            labCredits: (row as { labCredits?: number }).labCredits,
            creditHours: (row as { creditHours?: number }).creditHours,
            lecturesPerWeek,
            teacherId: matchedTeacher?.id || '',
          });
        }

        if (toInsert.length === 0) {
          res.status(400).json({ error: 'No valid subject rows (Code + Title) found to import.' });
          return;
        }

        const full = await bulkCreateSubjectsInDb(toInsert);
        await logAdminAction(
          admin,
          'BULK_IMPORT_SUBJECTS',
          'subject',
          `Bulk imported ${toInsert.length} subject(s) via CSV.`,
          null,
          admin.rbacRole === 'SUPER_ADMIN' ? null : admin.departmentId
        );
        broadcastState(full.version, full.state);
        res.json({ importedCount: toInsert.length, ...full });
      } catch (err) {
        handleRouteError(res, err, 'Bulk subject import failed.');
      }
    }
  );

  app.put(
    '/api/subjects/:id',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = current.state.subjects.find((s) => s.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Subject not found.' });
          return;
        }
        if (!canAccessDepartment(admin, existing.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to modify subjects belonging to another department.',
          });
          return;
        }

        const body = req.body as Partial<Subject>;
        const nextDeptId = body.departmentId?.trim() || existing.departmentId;
        if (!canAccessDepartment(admin, nextDeptId)) {
          res.status(403).json({
            error: 'You cannot move a subject into an unauthorized department.',
          });
          return;
        }

        const resolvedSection = body.sectionId
          ? (current.state.sections || []).find((s) => s.id === body.sectionId)
          : undefined;
        if (body.sectionId && !resolvedSection) {
          res.status(400).json({ error: 'Selected section does not exist.' });
          return;
        }
        if (resolvedSection && !canAccessDepartment(admin, resolvedSection.departmentId)) {
          res.status(403).json({ error: 'Selected section belongs to an unauthorized department.' });
          return;
        }

        const requestedClassId = resolvedSection?.classId || body.classId;
        const resolvedClass = requestedClassId
          ? (current.state.classes || []).find((c) => c.id === requestedClassId)
          : undefined;
        if (requestedClassId && !resolvedClass) {
          res.status(400).json({ error: 'Selected class does not exist.' });
          return;
        }
        if (resolvedClass && !canAccessDepartment(admin, resolvedClass.departmentId)) {
          res.status(403).json({ error: 'Selected class belongs to an unauthorized department.' });
          return;
        }

        const nextTeacherId =
          body.teacherId === undefined
            ? existing.teacherId
            : body.teacherId.trim() === '__TBA__'
            ? ''
            : body.teacherId.trim();
        if (nextTeacherId) {
          const teacherExists = current.state.teachers.some((t) => t.id === nextTeacherId);
          if (!teacherExists) {
            res.status(400).json({ error: 'Selected teacher does not exist.' });
            return;
          }
        }

        const nextLectures = body.lecturesPerWeek
          ? Math.max(1, Math.min(6, Number(body.lecturesPerWeek)))
          : existing.lecturesPerWeek;
        const nextIsLab = typeof body.isLab === 'boolean' ? body.isLab : existing.isLab;
        const nextLabHours = nextIsLab
          ? Math.max(
              1,
              Math.min(
                nextLectures,
                body.labHoursPerWeek !== undefined
                  ? Number(body.labHoursPerWeek)
                  : existing.labHoursPerWeek ?? nextLectures
              )
            )
          : undefined;

        const updated: Subject = {
          ...existing,
          code: body.code?.trim() || existing.code,
          name: body.name?.trim() || existing.name,
          departmentId: resolvedClass?.departmentId || nextDeptId,
          classId: resolvedClass?.id || (body.classId === undefined ? existing.classId : undefined),
          sectionId: resolvedSection?.id || (body.sectionId === undefined ? existing.sectionId : undefined),
          semester:
            resolvedClass?.semester ||
            (body.semester ? Math.max(1, Math.min(12, Number(body.semester))) : existing.semester),
          section: resolvedSection?.name || body.section?.trim() || existing.section || 'A',
          enrolledStudents:
            body.enrolledStudents !== undefined
              ? Math.max(5, Math.min(250, Number(body.enrolledStudents) || 40))
              : existing.enrolledStudents ?? (nextIsLab ? 32 : 40),
          shift: resolvedClass?.shift || (body.shift ? normalizeSubjectShift(body.shift) : existing.shift),
          subjectCategory:
            body.subjectCategory !== undefined
              ? normalizeSubjectCategory(body.subjectCategory)
              : existing.subjectCategory || 'Core',
          isLab: nextIsLab,
          labHoursPerWeek: nextLabHours,
          preferredLabType:
            typeof body.isLab === 'boolean'
              ? body.isLab
                ? body.preferredLabType || 'Computer Lab'
                : undefined
              : existing.preferredLabType,
          requiredEquipment:
            typeof body.isLab === 'boolean'
              ? body.isLab
                ? body.requiredEquipment?.trim() || undefined
                : undefined
              : body.requiredEquipment !== undefined
              ? body.requiredEquipment.trim() || undefined
              : existing.requiredEquipment,
          hecCreditFormat: body.hecCreditFormat ?? existing.hecCreditFormat,
          theoryCredits: body.theoryCredits ?? existing.theoryCredits,
          labCredits: body.labCredits ?? existing.labCredits,
          creditHours: body.creditHours ?? existing.creditHours,
          lecturesPerWeek: nextLectures,
          teacherId: nextTeacherId,
        };

        const full = await updateSubjectInDb(id, updated);
        await logAdminAction(
          admin,
          'UPDATE_SUBJECT',
          'subject',
          `Updated subject "${updated.code} ${updated.name}".`,
          updated.id,
          updated.departmentId
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not update subject.');
      }
    }
  );

  // Manual Teacher Reassignment for a Specific Class (e.g. due to student feedback)
  app.post(
    '/api/subjects/:id/reassign-teacher',
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const canReassign =
          admin.rbacRole === 'SUPER_ADMIN' ||
          admin.isRegistrar ||
          admin.permissions.manageSubjects ||
          admin.permissions.manageTeachers ||
          admin.permissions.manageSubstitutes;

        if (!canReassign) {
          res.status(403).json({
            error: 'Your administrator account does not have permission to reassign class teachers.',
          });
          return;
        }

        const { id } = req.params;
        const body = req.body as {
          newTeacherId?: string;
          reason?: string;
          autoResolveClashes?: boolean;
        };

        const newTeacherId = body?.newTeacherId?.trim() || '';
        const reason = body?.reason?.trim() || 'Department Admin manual teacher reassignment';
        const autoResolveClashes = Boolean(body?.autoResolveClashes);

        if (!newTeacherId) {
          res.status(400).json({ error: 'Please select a replacement teacher.' });
          return;
        }

        const current = await loadFullState();
        const subject = current.state.subjects.find((s) => s.id === id);
        if (!subject) {
          res.status(404).json({ error: 'Target class / subject not found.' });
          return;
        }
        if (!canAccessDepartment(admin, subject.departmentId)) {
          res.status(403).json({
            error: 'You can only change teachers for classes in your authorized department(s).',
          });
          return;
        }

        const newTeacher = current.state.teachers.find((t) => t.id === newTeacherId);
        if (!newTeacher) {
          res.status(404).json({ error: 'Selected replacement teacher does not exist.' });
          return;
        }

        const result = await reassignSubjectTeacherInDb({
          subjectId: id,
          newTeacherId,
          autoResolveClashes,
        });

        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }

        const prevName = result.previousTeacher?.name || 'Previous Teacher';
        const extraTeachers = [newTeacher.id];
        if (result.previousTeacher?.id) extraTeachers.push(result.previousTeacher.id);

        await logAdminAction(
          admin,
          'REASSIGN_CLASS_TEACHER',
          'subject',
          `Changed teacher for ${subject.code} ${subject.name} (Sem ${subject.semester} Sec ${subject.section || 'A'}) from ${prevName} to ${newTeacher.name}. Reason: ${reason}${
            result.rescheduledCount > 0
              ? ` (${result.rescheduledCount} conflicting slot(s) auto-rescheduled)`
              : ''
          }`,
          subject.id,
          subject.departmentId
        );

        triggerAutomatedAlert({
          roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'],
          departmentId: subject.departmentId,
          extraTeacherIds: extraTeachers,
          eventType: 'REASSIGN_CLASS_TEACHER',
          subject: `[CampusGrid] Class Teacher Updated: ${subject.code} (Sem ${subject.semester} Sec ${subject.section || 'A'})`,
          message: `${admin.fullName} reassigned ${subject.code} ${subject.name} (Semester ${subject.semester}, Section ${subject.section || 'A'}, ${subject.shift} Shift) from ${prevName} to ${newTeacher.name}. Reason: ${reason}.`,
          actorName: admin.fullName,
        });

        broadcastState(result.version, result.state);
        res.json({
          version: result.version,
          state: result.state,
          updatedEntriesCount: result.updatedEntriesCount,
          rescheduledCount: result.rescheduledCount,
        });
      } catch (err) {
        handleRouteError(res, err, 'Could not reassign class teacher.');
      }
    }
  );

  app.delete(
    '/api/subjects/:id',
    requirePermission('manageSubjects'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = current.state.subjects.find((s) => s.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Subject not found.' });
          return;
        }
        if (!canAccessDepartment(admin, existing.departmentId)) {
          res.status(403).json({
            error: 'You are not authorized to delete subjects from another department.',
          });
          return;
        }

        const full = await deleteSubjectInDb(id);
        await logAdminAction(
          admin,
          'DELETE_SUBJECT',
          'subject',
          `Deleted subject "${existing.code} ${existing.name}".`,
          id,
          existing.departmentId
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not delete subject.');
      }
    }
  );

  // Rooms & Labs CRUD
  app.post(
    '/api/rooms',
    requirePermission('manageRooms'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const body = req.body as Omit<Room, 'id'>;
        if (!body?.code?.trim() || !body?.name?.trim()) {
          res.status(400).json({ error: 'Room code and name are required.' });
          return;
        }

        let targetDeptId: string | null = null;
        if (admin.rbacRole === 'SUPER_ADMIN') {
          targetDeptId =
            body.departmentId && body.departmentId !== 'shared' && body.departmentId !== 'all'
              ? body.departmentId
              : null;
        } else {
          const requestedDept = body.departmentId?.trim() || admin.departmentId;
          if (!canAccessDepartment(admin, requestedDept)) {
            res.status(403).json({
              error: 'Department Admins can only create rooms or laboratories assigned to their own department.',
            });
            return;
          }
          targetDeptId = requestedDept;
        }

        const newRoom: Room = {
          id: `room-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          code: body.code.trim(),
          name: body.name.trim(),
          type: body.type || 'Lecture Hall',
          capacity: Math.max(10, Number(body.capacity) || 40),
          building: body.building?.trim() || 'Academic Block A',
          floor: body.floor?.trim() || 'Ground Floor',
          departmentId: targetDeptId,
          equipment: Array.isArray(body.equipment) ? body.equipment : [],
          unavailableDays: Array.isArray(body.unavailableDays) ? body.unavailableDays : [],
          isOperational: typeof body.isOperational === 'boolean' ? body.isOperational : true,
        };
        const full = await createRoomInDb(newRoom);
        await logAdminAction(
          admin,
          'CREATE_ROOM',
          'room',
          `Added room/lab "${newRoom.code} ${newRoom.name}" (${targetDeptId || 'University Shared'}).`,
          newRoom.id,
          targetDeptId
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not create room.');
      }
    }
  );

  app.put(
    '/api/rooms/:id',
    requirePermission('manageRooms'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = current.state.rooms.find((r) => r.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Room not found.' });
          return;
        }

        if (
          admin.rbacRole !== 'SUPER_ADMIN' &&
          (!existing.departmentId || !canAccessDepartment(admin, existing.departmentId))
        ) {
          res.status(403).json({
            error: 'Shared university rooms and other departments’ laboratories can only be edited by the Super Admin.',
          });
          return;
        }

        const body = req.body as Partial<Room>;
        let nextDeptId = existing.departmentId ?? null;
        if (admin.rbacRole === 'SUPER_ADMIN' && body.departmentId !== undefined) {
          nextDeptId =
            body.departmentId && body.departmentId !== 'shared' && body.departmentId !== 'all'
              ? body.departmentId
              : null;
        } else if (body.departmentId && !canAccessDepartment(admin, body.departmentId)) {
          res.status(403).json({
            error: 'You cannot reassign this room to an unauthorized department.',
          });
          return;
        }

        const updated: Room = {
          ...existing,
          code: body.code?.trim() || existing.code,
          name: body.name?.trim() || existing.name,
          type: body.type || existing.type,
          capacity: body.capacity ? Math.max(10, Number(body.capacity)) : existing.capacity,
          building: body.building?.trim() || existing.building,
          floor: body.floor?.trim() || existing.floor || 'Ground Floor',
          departmentId: nextDeptId,
          equipment: Array.isArray(body.equipment) ? body.equipment : existing.equipment ?? [],
          unavailableDays: Array.isArray(body.unavailableDays)
            ? body.unavailableDays
            : existing.unavailableDays ?? [],
          isOperational:
            typeof body.isOperational === 'boolean'
              ? body.isOperational
              : existing.isOperational ?? true,
        };
        const full = await updateRoomInDb(id, updated);
        await logAdminAction(
          admin,
          'UPDATE_ROOM',
          'room',
          `Updated room/lab "${updated.code} ${updated.name}".`,
          updated.id,
          updated.departmentId || null
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not update room.');
      }
    }
  );

  app.delete(
    '/api/rooms/:id',
    requirePermission('manageRooms'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const existing = current.state.rooms.find((r) => r.id === id);
        if (!existing) {
          res.status(404).json({ error: 'Room not found.' });
          return;
        }

        if (
          admin.rbacRole !== 'SUPER_ADMIN' &&
          (!existing.departmentId || !canAccessDepartment(admin, existing.departmentId))
        ) {
          res.status(403).json({
            error: 'Shared university rooms and other departments’ laboratories can only be removed by the Super Admin.',
          });
          return;
        }

        const full = await deleteRoomInDb(id);
        await logAdminAction(
          admin,
          'DELETE_ROOM',
          'room',
          `Deleted room/lab "${existing.code} ${existing.name}".`,
          id,
          existing.departmentId || null
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not delete room.');
      }
    }
  );

  // Absent Teachers Log
  app.post(
    '/api/absent',
    requirePermission('manageSubstitutes'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { teacherId, date, day, reason } = req.body as {
          teacherId?: string;
          date?: string;
          day?: DayOfWeek;
          reason?: string;
        };

        const current = await loadFullState();
        const teacher = current.state.teachers.find((t) => t.id === teacherId);
        if (!teacher) {
          res.status(404).json({ error: 'Teacher not found.' });
          return;
        }
        if (!canAccessDepartment(admin, teacher.departmentId)) {
          res.status(403).json({
            error: 'You can only mark teachers absent within your authorized department(s).',
          });
          return;
        }
        if (!date || !day) {
          res.status(400).json({ error: 'Date and day are required.' });
          return;
        }

        const record: AbsentRecord = {
          id: `abs-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          teacherId: teacher.id,
          date,
          day,
          reason: reason?.trim() || 'Leave / Absent',
          createdAt: new Date().toISOString(),
        };
        const full = await upsertAbsentRecordInDb(record);
        await logAdminAction(
          admin,
          'MARK_TEACHER_ABSENT',
          'substitute',
          `Marked ${teacher.name} absent on ${date} (${day}) — ${record.reason}.`,
          record.id,
          teacher.departmentId
        );

        triggerAutomatedAlert({
          roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'],
          departmentId: teacher.departmentId,
          teacherId: teacher.id,
          eventType: 'MARK_TEACHER_ABSENT',
          subject: `[CampusGrid] Faculty Absence Notice: ${teacher.name} (${day})`,
          message: `${teacher.name} (${teacher.employeeCode}) has been logged absent for ${day}, ${date} (${record.reason}). Please review substitute coverage in Substitute Finder.`,
          actorName: admin.fullName,
        });

        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not log absent teacher.');
      }
    }
  );

  app.delete(
    '/api/absent/:id',
    requirePermission('manageSubstitutes'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { id } = req.params;
        const current = await loadFullState();
        const record = current.state.absentRecords.find((r) => r.id === id);
        if (!record) {
          res.status(404).json({ error: 'Absent record not found.' });
          return;
        }
        const teacher = current.state.teachers.find((t) => t.id === record.teacherId);
        if (teacher && !canAccessDepartment(admin, teacher.departmentId)) {
          res.status(403).json({
            error: 'You can only remove absent records belonging to your authorized department(s).',
          });
          return;
        }

        const full = await deleteAbsentRecordInDb(id);
        await logAdminAction(
          admin,
          'REMOVE_ABSENT_RECORD',
          'substitute',
          `Cleared absent record for ${teacher?.name || record.teacherId} on ${record.date}.`,
          id,
          teacher?.departmentId || null
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not remove absent record.');
      }
    }
  );

  // Assign Substitute
  app.post(
    '/api/substitute',
    requirePermission('manageSubstitutes'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { entryId, substituteTeacherId } = req.body as {
          entryId?: string;
          substituteTeacherId?: string;
        };

        const current = await loadFullState();
        const entry = current.state.timetable.find((e) => e.id === entryId);
        if (!entry) {
          res.status(404).json({ error: 'Timetable entry not found.' });
          return;
        }
        if (!canAccessDepartment(admin, entry.departmentId)) {
          res.status(403).json({
            error: 'You can only assign substitutes for classes in your authorized department(s).',
          });
          return;
        }

        const subTeacher = current.state.teachers.find((t) => t.id === substituteTeacherId);
        if (!subTeacher || subTeacher.departmentId !== entry.departmentId) {
          res.status(400).json({ error: 'Substitute teacher must belong to the same department.' });
          return;
        }

        const originalTeacherId = entry.originalTeacherId ?? entry.teacherId;
        const originalTeacher = current.state.teachers.find((t) => t.id === originalTeacherId);
        const subject = current.state.subjects.find((s) => s.id === entry.subjectId);

        const full = await assignSubstituteInDb(
          entry.id,
          substituteTeacherId!,
          originalTeacherId
        );
        await logAdminAction(
          admin,
          'ASSIGN_SUBSTITUTE',
          'substitute',
          `Assigned substitute ${subTeacher.name} for entry ${entry.id} (${entry.day} slot ${entry.slotIndex}).`,
          entry.id,
          entry.departmentId
        );

        triggerAutomatedAlert({
          roles: ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'],
          departmentId: entry.departmentId,
          extraTeacherIds: [subTeacher.id, originalTeacherId],
          eventType: 'ASSIGN_SUBSTITUTE',
          subject: `[CampusGrid] Substitute Assigned: ${subject?.code || 'Class'} on ${entry.day}`,
          message: `${subTeacher.name} has been assigned as substitute for ${subject?.code || ''} ${subject?.name || ''} (Sem ${entry.semester} Sec ${entry.section || 'A'}) on ${entry.day}, Slot #${entry.slotIndex + 1}, covering for ${originalTeacher?.name || 'faculty'}.`,
          actorName: admin.fullName,
        });

        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not assign substitute.');
      }
    }
  );

  // Reschedule / Move Timetable Entry
  app.post(
    '/api/timetable/move',
    requirePermission('rescheduleTimetable'),
    async (req: AuthRequest, res) => {
      try {
        const admin = req.adminContext!;
        const { entryId, day, slotIndex, roomId } = req.body as {
          entryId?: string;
          day?: DayOfWeek;
          slotIndex?: number;
          roomId?: string;
        };

        const current = await loadFullState();
        const entry = current.state.timetable.find((e) => e.id === entryId);
        if (!entry) {
          res.status(404).json({ error: 'Timetable entry not found.' });
          return;
        }
        if (!canAccessDepartment(admin, entry.departmentId)) {
          res.status(403).json({
            error: 'You can only reschedule classes belonging to your authorized department(s).',
          });
          return;
        }
        if (!day || slotIndex === undefined || !roomId) {
          res.status(400).json({ error: 'Target day, slotIndex, and roomId are required.' });
          return;
        }

        const room = current.state.rooms.find((r) => r.id === roomId);
        if (!room) {
          res.status(400).json({ error: 'Target room or laboratory does not exist.' });
          return;
        }

        const full = await moveTimetableEntryInDb(entry.id, day, Number(slotIndex), roomId);
        await logAdminAction(
          admin,
          'RESCHEDULE_CLASS',
          'timetable',
          `Rescheduled class ${entry.id} to ${day} slot ${slotIndex} in ${room.code}.`,
          entry.id,
          entry.departmentId
        );
        broadcastState(full.version, full.state);
        res.json(full);
      } catch (err) {
        handleRouteError(res, err, 'Could not reschedule class.');
      }
    }
  );

  // Reset Demo Data (Super Admin Only)
  app.post('/api/reset', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const full = await resetSeedInDb();
      await logAdminAction(
        admin,
        'RESET_UNIVERSITY_SEED',
        'settings',
        'Restored default academic seed dataset across departments.'
      );
      broadcastState(full.version, full.state);
      res.json(full);
    } catch (err) {
      handleRouteError(res, err, 'Could not reset demo data.');
    }
  });

  // ============================================================================
  // FEATURE 4: UNIVERSITY ERP MODULES
  // ============================================================================

  // Dynamic Shifts & Lecture Duration Settings (Admin / Super Admin)
  app.put('/api/settings/shifts', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = (req.body || {}) as Partial<ShiftConfig> & { regenerate?: boolean };
      const full = await updateShiftSettingsInDb(body, Boolean(body.regenerate));
      await logAdminAction(
        admin,
        'UPDATE_SHIFT_SETTINGS',
        'settings',
        `Updated shift schedule (${full.state.shiftConfig?.lectureDurationMinutes || 50} min/lecture)${body.regenerate ? ' & regenerated timetable' : ''}.`
      );
      broadcastState(full.version, full.state);
      res.json(full);
    } catch (err) {
      handleRouteError(res, err, 'Could not update shift settings.');
    }
  });

  // Time-Bound Teacher Feedback Window Configuration (Admin)
  app.put('/api/feedback/window', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = (req.body || {}) as Partial<FeedbackWindowConfig>;
      const result = await updateFeedbackWindowInDb(body, admin.fullName);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'UPDATE_FEEDBACK_WINDOW',
        'feedback',
        `Updated teacher feedback window (${result.feedbackWindow.isOpen ? 'OPEN' : 'CLOSED'} until ${result.feedbackWindow.endsAt}).`
      );
      const full = await loadFullState();
      broadcastState(full.version, full.state);
      res.json({ feedbackWindow: result.feedbackWindow, ...full });
    } catch (err) {
      handleRouteError(res, err, 'Could not update feedback window.');
    }
  });

  // Automated Admission & Merit Selection Portal
  app.get('/api/admissions', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const all = await listAdmissionsInDb();
      const allowed = getAuthorizedDepartmentIds(admin);
      const filtered = allowed ? all.filter((a) => allowed.includes(a.departmentId)) : all;
      res.json({ admissions: filtered });
    } catch (err) {
      handleRouteError(res, err, 'Could not fetch admissions.');
    }
  });

  app.post('/api/public/admissions', async (req, res) => {
    try {
      const body = req.body as {
        fullName?: string;
        email?: string;
        phone?: string;
        cnicOrId?: string;
        departmentId?: string;
        preferredShift?: ShiftType;
        marksObtained?: number;
        totalMarks?: number;
        documentsSubmitted?: { transcript?: boolean; idCard?: boolean; photo?: boolean };
      };
      if (!body.fullName?.trim() || !body.email?.trim() || !body.departmentId?.trim()) {
        res.status(400).json({ error: 'Full name, email, and target department are required.' });
        return;
      }
      const result = await submitAdmissionApplicationInDb({
        fullName: body.fullName,
        email: body.email,
        phone: body.phone || '',
        cnicOrId: body.cnicOrId || '',
        departmentId: body.departmentId,
        preferredShift: body.preferredShift === 'Evening' ? 'Evening' : 'Morning',
        marksObtained: Number(body.marksObtained) || 0,
        totalMarks: Number(body.totalMarks) || 1100,
        documentsSubmitted: {
          transcript: Boolean(body.documentsSubmitted?.transcript),
          idCard: Boolean(body.documentsSubmitted?.idCard),
          photo: Boolean(body.documentsSubmitted?.photo),
        },
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      const full = await loadFullState();
      broadcastState(full.version, full.state);
      res.json({ application: result.application, ...full });
    } catch (err) {
      handleRouteError(res, err, 'Could not submit admission application.');
    }
  });

  app.post('/api/admissions/run-merit', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = (req.body || {}) as { minRequiredPercentage?: number; defaultFeeAmount?: number };
      const result = await runMeritSelectionInDb({
        minRequiredPercentage: body.minRequiredPercentage,
        defaultFeeAmount: body.defaultFeeAmount,
      });
      await logAdminAction(
        admin,
        'RUN_MERIT_SELECTION',
        'admissions',
        `Automated merit run: ${result.summary.selectedCount} selected, ${result.summary.waitlistedCount} waitlisted, ${result.summary.rejectedCount} rejected.`
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not run automated merit selection.');
    }
  });

  // Student Authentication & Portal Snapshot (STRICT: Paid-only Exam Access)
  app.post('/api/auth/student/login', async (req, res) => {
    try {
      const { identifier, rollNumber, email, password } = req.body as {
        identifier?: string;
        rollNumber?: string;
        email?: string;
        password?: string;
      };
      const idVal = (identifier || rollNumber || email || '').trim();
      if (!idVal || !password) {
        res.status(400).json({ error: 'Roll Number (or Email) and password are required.' });
        return;
      }
      const result = await loginStudentInDb({ identifier: idVal, password });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        token: result.token,
        student: result.student,
        departmentName: result.departmentName,
      });
    } catch (err) {
      handleRouteError(res, err, 'Student login failed.');
    }
  });

  app.get('/api/student/portal', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const token =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const studentCtx = token ? await resolveStudentSessionInDb(token) : null;
      if (!studentCtx) {
        res.status(401).json({ error: 'Student sign-in is required to view student portal data.' });
        return;
      }
      const portal = await getStudentPortalDataInDb(studentCtx.id);
      if (!portal) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }
      res.json({ portal });
    } catch (err) {
      handleRouteError(res, err, 'Could not load student portal data.');
    }
  });

  // Fee Management & Conditional Paid-Only Exam Notifications (Admin)
  app.get('/api/fees/students', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const requestedDept =
        typeof req.query.departmentId === 'string' && req.query.departmentId !== 'all'
          ? req.query.departmentId
          : undefined;
      const students = await listStudentsFeesInDb({ departmentId: requestedDept });
      const allowed = getAuthorizedDepartmentIds(admin);
      const scoped = allowed ? students.filter((s) => allowed.includes(s.departmentId)) : students;
      res.json({ students: scoped });
    } catch (err) {
      handleRouteError(res, err, 'Could not load student fee records.');
    }
  });

  app.put('/api/fees/students/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const { feeStatus } = req.body as { feeStatus?: FeeStatus };
      if (feeStatus !== 'Paid' && feeStatus !== 'Unpaid') {
        res.status(400).json({ error: 'Fee status must be Paid or Unpaid.' });
        return;
      }
      const existing = (await listStudentsFeesInDb()).find((s) => s.id === req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }
      if (!canAccessDepartment(admin, existing.departmentId)) {
        res.status(403).json({ error: 'Unauthorized department access for fee update.' });
        return;
      }
      const result = await updateStudentFeeStatusInDb(req.params.id, feeStatus);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'UPDATE_FEE_STATUS',
        'fees',
        `Updated fee status for ${result.student.rollNumber} (${result.student.name}) to ${feeStatus}.`,
        result.student.id,
        result.student.departmentId
      );
      const full = await loadFullState();
      broadcastState(full.version, full.state);
      res.json({ student: result.student, ...full });
    } catch (err) {
      handleRouteError(res, err, 'Could not update student fee status.');
    }
  });

  app.post('/api/fees/send-alerts', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const result = await sendUnpaidFeeAlertsInDb(admin.fullName);
      await logAdminAction(
        admin,
        'SEND_UNPAID_FEE_ALERTS',
        'fees',
        `Dispatched automated Fee Alert notifications to ${result.sentCount} unpaid students.`
      );
      broadcastSseEvent({ type: 'notifications_updated' });
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not send fee alerts.');
    }
  });

  app.get('/api/exam-notifications', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const requestedDept =
        typeof req.query.departmentId === 'string' && req.query.departmentId !== 'all'
          ? req.query.departmentId
          : undefined;
      const list = await listExamNotificationsAdminInDb({ departmentId: requestedDept });
      const allowed = getAuthorizedDepartmentIds(admin);
      const scoped = allowed ? list.filter((e) => allowed.includes(e.departmentId)) : list;
      res.json({ examNotifications: scoped });
    } catch (err) {
      handleRouteError(res, err, 'Could not load exam notifications.');
    }
  });

  app.post('/api/exam-notifications', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        title?: string;
        examType?: 'Midterm' | 'Final' | 'Practical';
        departmentId?: string;
        semester?: number;
        subjectCode?: string;
        subjectName?: string;
        examDate?: string;
        examTime?: string;
        roomOrHall?: string;
        instructions?: string;
      };
      if (!body.title?.trim() || !body.departmentId || !body.subjectCode?.trim() || !body.examDate) {
        res.status(400).json({ error: 'Title, department, subject code, and exam date are required.' });
        return;
      }
      if (!canAccessDepartment(admin, body.departmentId)) {
        res.status(403).json({ error: 'Unauthorized department for exam scheduling.' });
        return;
      }
      const result = await createExamNotificationInDb(
        {
          title: body.title,
          examType: body.examType || 'Midterm',
          departmentId: body.departmentId,
          semester: Number(body.semester) || 1,
          subjectCode: body.subjectCode,
          subjectName: body.subjectName || body.subjectCode,
          examDate: body.examDate,
          examTime: body.examTime || '09:00 - 11:00',
          roomOrHall: body.roomOrHall || 'Main Exam Hall',
          instructions: body.instructions,
        },
        admin.fullName
      );
      await logAdminAction(
        admin,
        'CREATE_EXAM_NOTIFICATION',
        'exams',
        `Published exam notification ${result.exam.subjectCode} (${result.exam.examDate}); notified ${result.notifiedPaidCount} Paid students (${result.skippedUnpaidCount} Unpaid excluded).`,
        result.exam.id,
        result.exam.departmentId
      );
      broadcastSseEvent({ type: 'notifications_updated' });
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not publish exam notification.');
    }
  });

  app.delete('/api/exam-notifications/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const ok = await deleteExamNotificationInDb(req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Exam notification not found.' });
        return;
      }
      await logAdminAction(admin, 'DELETE_EXAM_NOTIFICATION', 'exams', `Deleted exam notification #${req.params.id}.`);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Could not delete exam notification.');
    }
  });

  // Attendance Tracking (Admin & Teacher)
  app.get('/api/attendance', async (req, res) => {
    try {
      const departmentId =
        typeof req.query.departmentId === 'string' && req.query.departmentId !== 'all'
          ? req.query.departmentId
          : undefined;
      const sectionId = typeof req.query.sectionId === 'string' ? req.query.sectionId : undefined;
      const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
      const records = await listAttendanceRecordsInDb({ departmentId, sectionId, subjectId });
      res.json({ attendanceRecords: records });
    } catch (err) {
      handleRouteError(res, err, 'Could not load attendance records.');
    }
  });

  app.post('/api/attendance', async (req, res) => {
    try {
      const adminCtx = await resolveAdminContext(req);
      const body = req.body as {
        date?: string;
        departmentId?: string;
        classId?: string;
        sectionId?: string;
        semester?: number;
        section?: string;
        subjectId?: string;
        teacherId?: string;
        slotIndex?: number;
        entries?: AttendanceEntryItem[];
        actorName?: string;
      };
      if (!body.date || !body.sectionId || !body.subjectId || !Array.isArray(body.entries)) {
        res.status(400).json({ error: 'Date, section, subject, and attendance entries are required.' });
        return;
      }
      const current = await loadFullState();
      const teacher = body.teacherId
        ? current.state.teachers.find((t) => t.id === body.teacherId)
        : undefined;
      if (!adminCtx && !teacher) {
        res.status(401).json({ error: 'Admin or valid Teacher identity is required to mark attendance.' });
        return;
      }
      const actorName = adminCtx?.fullName || teacher?.name || body.actorName || 'Faculty';
      const record = await saveAttendanceRecordInDb(
        {
          date: body.date,
          departmentId: body.departmentId || teacher?.departmentId || '',
          classId: body.classId || '',
          sectionId: body.sectionId,
          semester: Number(body.semester) || 1,
          section: body.section || 'A',
          subjectId: body.subjectId,
          teacherId: body.teacherId || '',
          slotIndex: Number(body.slotIndex) || 0,
          entries: body.entries,
        },
        actorName
      );
      const full = await loadFullState();
      broadcastState(full.version, full.state);
      res.json({ record, ...full });
    } catch (err) {
      handleRouteError(res, err, 'Could not save attendance record.');
    }
  });

  // Notice Board
  app.get('/api/notices', async (req, res) => {
    try {
      const departmentId =
        typeof req.query.departmentId === 'string' && req.query.departmentId !== 'all'
          ? req.query.departmentId
          : undefined;
      const notices = await listNoticesInDb({ departmentId });
      res.json({ notices });
    } catch (err) {
      handleRouteError(res, err, 'Could not load notices.');
    }
  });

  app.post('/api/notices', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        title?: string;
        body?: string;
        category?: NoticeCategory;
        audience?: NoticeAudience;
        departmentId?: string | null;
        isPinned?: boolean;
      };
      if (!body.title?.trim() || !body.body?.trim()) {
        res.status(400).json({ error: 'Notice title and content are required.' });
        return;
      }
      if (body.departmentId && !canAccessDepartment(admin, body.departmentId)) {
        res.status(403).json({ error: 'You can only post notices in your authorized department(s).' });
        return;
      }
      const notice = await createNoticeInDb(
        {
          title: body.title,
          body: body.body,
          category: body.category || 'General',
          audience: body.audience || 'All',
          departmentId: body.departmentId || null,
          isPinned: body.isPinned,
        },
        admin.fullName
      );
      await logAdminAction(
        admin,
        'CREATE_NOTICE',
        'notices',
        `Posted notice "${notice.title}" (${notice.category} · ${notice.audience}).`,
        notice.id,
        notice.departmentId || null
      );
      const full = await loadFullState();
      broadcastState(full.version, full.state);
      res.json({ notice, ...full });
    } catch (err) {
      handleRouteError(res, err, 'Could not create notice.');
    }
  });

  app.delete('/api/notices/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const ok = await deleteNoticeInDb(req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Notice not found.' });
        return;
      }
      await logAdminAction(admin, 'DELETE_NOTICE', 'notices', `Removed notice #${req.params.id}.`);
      const full = await loadFullState();
      broadcastState(full.version, full.state);
      res.json({ ok: true, ...full });
    } catch (err) {
      handleRouteError(res, err, 'Could not delete notice.');
    }
  });

  // Official University Dataset Importer (JSON / CSV) & Clear Workspace
  app.post('/api/admin/import-dataset', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        rawInput?: unknown;
        category?: DatasetEntityCategory;
        mode?: 'replace' | 'merge';
        autoGenerateTimetable?: boolean;
        autoRunMerit?: boolean;
      };
      if (body?.rawInput === undefined || body?.rawInput === null || body?.rawInput === '') {
        res.status(400).json({ error: 'Provide JSON or CSV dataset content to import.' });
        return;
      }
      const result = await importUniversityDatasetInDb(
        body.rawInput,
        {
          category: body.category || 'auto',
          mode: body.mode || 'merge',
          autoGenerateTimetable: body.autoGenerateTimetable !== false,
          autoRunMerit: body.autoRunMerit !== false,
        },
        admin.fullName
      );
      await logAdminAction(
        admin,
        'IMPORT_UNIVERSITY_DATASET',
        'dataset',
        `Imported official dataset (${body.mode || 'merge'}): ${result.counts.subjects} subjects, ${result.counts.teachers} teachers, ${result.counts.students} students, ${result.counts.scheduledSessions} timetable slots.`
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not import university dataset.');
    }
  });

  app.post('/api/admin/clear-workspace', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const result = await clearUniversityWorkspaceInDb();
      await logAdminAction(
        admin,
        'CLEAR_UNIVERSITY_WORKSPACE',
        'system',
        'Cleared sample data to empty workspace for official dataset import.'
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not clear university workspace.');
    }
  });

  app.post('/api/students', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        rollNumber?: string;
        name?: string;
        email?: string;
        departmentId?: string;
        semester?: number;
        section?: string;
        shift?: ShiftType;
        feeStatus?: FeeStatus;
        feeAmount?: number;
        password?: string;
      };
      if (!body.departmentId || !canAccessDepartment(admin, body.departmentId)) {
        res.status(403).json({ error: 'You can only enroll students in your authorized department(s).' });
        return;
      }
      const result = await createStudentInDb({
        rollNumber: body.rollNumber || '',
        name: body.name || '',
        email: body.email,
        departmentId: body.departmentId,
        semester: Number(body.semester) || 1,
        section: body.section,
        shift: body.shift,
        feeStatus: body.feeStatus,
        feeAmount: body.feeAmount,
        password: body.password,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'CREATE_STUDENT',
        'students',
        `Enrolled student ${result.student.name} (${result.student.rollNumber}) · Fee: ${result.student.feeStatus}.`,
        result.student.id,
        result.student.departmentId
      );
      broadcastState(result.version, result.state);
      res.json({ student: result.student, version: result.version, state: result.state });
    } catch (err) {
      handleRouteError(res, err, 'Could not enroll student.');
    }
  });

  // Multi-Campus Management (Super Admin)
  app.post('/api/campuses', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        id?: string;
        code?: string;
        name?: string;
        city?: string;
        address?: string;
        isActive?: boolean;
      };
      if (!body.code?.trim() || !body.name?.trim()) {
        res.status(400).json({ error: 'Campus code and name are required.' });
        return;
      }
      const result = await saveCampusInDb({
        id: body.id,
        code: body.code,
        name: body.name,
        city: body.city || 'Main City',
        address: body.address,
        isActive: body.isActive,
      });
      await logAdminAction(
        admin,
        'SAVE_CAMPUS',
        'campuses',
        `Saved campus ${result.campus.name} (${result.campus.code}).`
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not save campus.');
    }
  });

  app.delete('/api/campuses/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const result = await deleteCampusInDb(req.params.id);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(admin, 'DELETE_CAMPUS', 'campuses', `Removed campus #${req.params.id}.`);
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not delete campus.');
    }
  });

  // Admission Portal Open/Close, Portal & Merit URLs Fetch & Paid Onboarding
  app.put('/api/admissions/portal-settings', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        admissionsOpen?: boolean;
        admissionPortalUrl?: string;
        meritListUrl?: string;
      };
      const validateUrl = (raw?: string): string | undefined => {
        if (raw === undefined) return undefined;
        const t = raw.trim();
        if (!t) return '';
        const u = new URL(t);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
          throw new Error('Only http:// or https:// URLs are allowed.');
        }
        return t;
      };
      const safeAdm = validateUrl(body.admissionPortalUrl);
      const safeMerit = validateUrl(body.meritListUrl);
      const current = await loadFullState();
      const s = current.state;
      const full = await updateUniversitySettingsInDb({
        universityName: s.universityName || 'CampusGrid University',
        universityShortName: s.universityShortName || 'CG',
        universityTagline: s.universityTagline || 'University Academic Scheduling ERP',
        logoDataUrl: s.logoDataUrl || '',
        brandPrimaryColor: s.brandPrimaryColor || '#0F294A',
        brandAccentColor: s.brandAccentColor || '#D97706',
        academicTerm: s.academicTerm || 'Fall 2026',
        semestersCount: s.semestersCount || 8,
        admissionsOpen: body.admissionsOpen,
        admissionPortalUrl: safeAdm,
        meritListUrl: safeMerit,
      });
      await logAdminAction(
        admin,
        'UPDATE_ADMISSION_PORTAL',
        'admissions',
        `Admissions ${full.state.admissionsOpen ? 'OPENED' : 'CLOSED'} · Portal URL: ${full.state.admissionPortalUrl || 'Internal'} · Merit URL: ${full.state.meritListUrl || 'None'}.`
      );
      broadcastState(full.version, full.state);
      res.json(full);
    } catch (err) {
      handleRouteError(res, err, 'Could not update admission portal settings.');
    }
  });

  app.post('/api/admissions/fetch-url', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        url?: string;
        urlKind?: 'admission' | 'merit';
        rawPayload?: string;
        defaultDepartmentId?: string;
      };
      let rawTextOrJson: unknown = body.rawPayload?.trim() || '';
      const rawUrl = body.url?.trim() || '';
      if (!rawTextOrJson && rawUrl) {
        let parsedUrl: URL;
        try {
          parsedUrl = new URL(rawUrl);
        } catch {
          res.status(400).json({ error: 'Invalid Admission / Merit List URL.' });
          return;
        }
        const host = parsedUrl.hostname.toLowerCase();
        const isPrivateOrLoopback =
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host === '::1' ||
          host === '0.0.0.0' ||
          host.startsWith('10.') ||
          host.startsWith('192.168.') ||
          host.startsWith('169.254.') ||
          /^172\.(1[6-9]|2\d|3[01])\./.test(host);
        if ((parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') || isPrivateOrLoopback) {
          res.status(400).json({
            error: 'External Portal URL must use a public http/https host (local/private addresses are blocked).',
          });
          return;
        }
        const resp = await fetch(parsedUrl.toString());
        if (!resp.ok) {
          res.status(400).json({ error: `External URL responded with HTTP ${resp.status}.` });
          return;
        }
        rawTextOrJson = await resp.text();
      }
      const result = await importAdmissionsPayloadInDb({
        rawTextOrJson,
        url: rawUrl || undefined,
        urlKind: body.urlKind,
        defaultDepartmentId: body.defaultDepartmentId,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'IMPORT_ADMISSIONS_PORTAL',
        'admissions',
        `Imported ${result.importedCount} admission applicants from ${rawUrl || 'payload'}.`
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not fetch or import admission portal applicants.');
    }
  });

  app.post('/api/admissions/:id/mark-paid-onboard', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const result = await markAdmissionPaidAndOnboardInDb(req.params.id, admin.fullName);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'ONBOARD_PAID_ADMISSION',
        'admissions',
        `Marked Paid & onboarded ${result.student.name} (${result.student.rollNumber}, Sec ${result.student.section}).`,
        result.application.id,
        result.student.departmentId
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not complete paid student onboarding.');
    }
  });

  // Student Course & Credit Hour Registration (Regular / Repeater / Improver)
  app.put('/api/student/course-registration', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const token =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const studentCtx = token ? await resolveStudentSessionInDb(token) : null;
      const body = req.body as {
        studentId?: string;
        selectedCourses?: Array<{ subjectId: string; tag: CourseRegistrationTag }>;
        maxCreditHours?: number;
      };
      const targetStudentId = studentCtx?.id || body.studentId;
      if (!targetStudentId || !Array.isArray(body.selectedCourses)) {
        res.status(400).json({ error: 'Student identity and selected courses are required.' });
        return;
      }
      const result = await saveStudentCourseRegistrationInDb({
        studentId: targetStudentId,
        selectedCourses: body.selectedCourses,
        maxCreditHours: body.maxCreditHours,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not save course registration.');
    }
  });

  // Admin-Only Student Academic Tagging (Regular / Repeater / Improver + Retake Subjects)
  app.put('/api/students/:id/academic-tag', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const existing = (await listStudentsFeesInDb()).find((s) => s.id === req.params.id);
      if (!existing) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }
      if (!canAccessDepartment(admin, existing.departmentId)) {
        res.status(403).json({ error: 'Unauthorized department for updating student academic tag.' });
        return;
      }
      const body = req.body as {
        academicTag?: CourseRegistrationTag;
        retakeSubjectIds?: string[];
      };
      const result = await updateStudentAcademicTagInDb({
        studentId: existing.id,
        academicTag: body?.academicTag || 'Regular',
        retakeSubjectIds: Array.isArray(body?.retakeSubjectIds) ? body.retakeSubjectIds : [],
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'UPDATE_STUDENT_ACADEMIC_TAG',
        'students',
        `Tagged ${result.student.rollNumber} as ${result.student.academicTag}.`,
        result.student.id,
        result.student.departmentId
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not update student academic tag.');
    }
  });

  // Dynamic Anti-Proxy QR Attendance Sessions & Check-In
  app.post('/api/attendance/qr-session', async (req, res) => {
    try {
      const adminCtx = await resolveAdminContextAllowMobile(req);
      const body = req.body as {
        teacherId?: string;
        subjectId?: string;
        departmentId?: string;
        classId?: string;
        sectionId?: string;
        semester?: number;
        section?: string;
        slotIndex?: number;
        day?: DayOfWeek;
        date?: string;
        roomId?: string;
        rotationSeconds?: number;
      };
      const current = await loadFullState();
      const teacher = body.teacherId
        ? current.state.teachers.find((t) => t.id === body.teacherId)
        : undefined;
      if (!adminCtx && !teacher) {
        res.status(401).json({ error: 'Admin or Teacher identity required to issue QR attendance.' });
        return;
      }
      const result = await createQrSessionInDb({
        teacherId: body.teacherId || adminCtx?.adminUserId || '',
        subjectId: body.subjectId || '',
        departmentId: body.departmentId || teacher?.departmentId || '',
        classId: body.classId || '',
        sectionId: body.sectionId || '',
        semester: Number(body.semester) || 1,
        section: body.section || 'A',
        slotIndex: Number(body.slotIndex) || 0,
        day: body.day || 'Monday',
        date: body.date,
        roomId: body.roomId,
        rotationSeconds: body.rotationSeconds,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not create QR attendance session.');
    }
  });

  app.post('/api/attendance/qr-scan', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const token =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const studentCtx = token ? await resolveStudentSessionInDb(token) : null;
      const body = req.body as { token?: string; studentId?: string; rollNumber?: string };
      const normalizedToken = String(body.token || '').trim().toUpperCase();
      if (!normalizedToken) {
        res.status(400).json({ error: 'QR attendance token is required.' });
        return;
      }
      const result = await scanQrAttendanceInDb({
        token: normalizedToken,
        studentId: studentCtx?.id || body.studentId,
        rollNumber: body.rollNumber || studentCtx?.rollNumber,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not verify QR attendance check-in.');
    }
  });

  // Clash-Free Exam Datesheet & Room Seating Plan Auto-Generator
  app.post('/api/exams/auto-generate', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = (req.body || {}) as {
        examType?: 'Midterm' | 'Final' | 'Practical';
        startDate?: string;
        departmentId?: string;
        replaceExisting?: boolean;
      };
      const result = await autoGenerateExamDatesheetInDb(
        {
          examType: body.examType || 'Final',
          startDate: body.startDate || '2026-12-14',
          departmentId: body.departmentId,
          replaceExisting: body.replaceExisting,
        },
        admin.fullName
      );
      await logAdminAction(
        admin,
        'AUTO_GENERATE_EXAM_DATESHEET',
        'exams',
        `Auto-generated ${result.exams.length} clash-free exams & ${result.seatingPlan.length} Paid-student seating allocations.`
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not auto-generate exam datesheet & seating plan.');
    }
  });

  // Emergency Mobile Admin Schedule Actions (Cancel, Change Room, Substitute, Extra Class + Alert)
  app.post('/api/admin/emergency-action', async (req, res) => {
    try {
      const admin = await resolveAdminContextAllowMobile(req);
      if (!admin) {
        res.status(401).json({ error: 'Admin sign-in is required for emergency schedule actions.' });
        return;
      }
      const body = req.body as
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
          };
      const result = await performEmergencyActionInDb(body, admin.fullName);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'EMERGENCY_SCHEDULE_ACTION',
        'timetable',
        result.mobileAlert.message,
        null,
        result.mobileAlert.departmentId
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not apply emergency schedule action.');
    }
  });

  app.post('/api/students/bulk-onboard', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as Parameters<typeof bulkOnboardContinuingStudentsInDb>[0];
      if (!canAccessDepartment(admin, body.departmentId)) {
        res.status(403).json({ error: 'Unauthorized department access.' });
        return;
      }
      const result = await bulkOnboardContinuingStudentsInDb(body, admin.fullName);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'BULK_ONBOARD_CONTINUING_STUDENTS',
        'students',
        `Bulk-onboarded ${result.addedCount} continuing students (+${result.updatedCount} updated).`,
        null,
        body.departmentId
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not bulk-onboard continuing students.');
    }
  });

  app.post('/api/media/schedule', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as Omit<ClassMediaDocument, 'id' | 'uploadedBy' | 'createdAt'>;
      if (!canAccessDepartment(admin, body.departmentId)) {
        res.status(403).json({ error: 'Unauthorized department access.' });
        return;
      }
      const result = await saveClassMediaDocumentInDb(body, admin.fullName);
      await logAdminAction(
        admin,
        body.kind === 'timetable' ? 'UPLOAD_TIMETABLE_MEDIA' : 'UPLOAD_EXAM_DATESHEET_MEDIA',
        body.kind === 'timetable' ? 'timetable' : 'exams',
        `Uploaded ${body.fileType} "${body.title}" for Sem ${body.semester} Sec ${body.section || 'All'}.`,
        result.media.id,
        body.departmentId
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not upload class schedule media.');
    }
  });

  app.delete('/api/media/schedule/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const kind = req.query.kind === 'exam_datesheet' ? 'exam_datesheet' : 'timetable';
      const result = await deleteClassMediaDocumentInDb(req.params.id, kind);
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not remove class schedule media.');
    }
  });

  app.post('/api/timetable/import', requirePermission('generateTimetable'), async (req: AuthRequest, res) => {
    try {
      const admin = req.adminContext!;
      const body = req.body as {
        entries: TimetableEntry[];
        replaceMode: 'all' | 'scope';
        departmentId?: string;
        semester?: number;
        section?: string;
        sourceLabel?: string;
      };
      const result = await importTimetableEntriesInDb(body, admin.fullName);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      await logAdminAction(
        admin,
        'IMPORT_TIMETABLE',
        'timetable',
        `Imported ${result.importedCount} timetable sessions.`,
        null,
        body.departmentId || null
      );
      broadcastState(result.version, result.state);
      res.json(result);
    } catch (err) {
      handleRouteError(res, err, 'Could not import timetable entries.');
    }
  });

  // Vite Dev Middleware or Static Prod Serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get(['/@vite/client', '/Automated-university-timetable/@vite/client'], async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const safeCode = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(safeCode);
      } catch (err) {
        next(err);
      }
    });

    app.get(
      ['/@vite-plugin-pwa/pwa-entry-point-loaded', '/Automated-university-timetable/@vite-plugin-pwa/pwa-entry-point-loaded'],
      (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(
          'export default function registerDevSW() {\n  /* HMR WebSocket disabled; SW registration is handled in src/main.tsx */\n}\n'
        );
      }
    );

    app.get(['/sw.js', '/Automated-university-timetable/sw.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(__dirname, 'sw.js'));
    });

    app.get(['/manifest.json', '/Automated-university-timetable/manifest.json'], (_req, res) => {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(__dirname, 'public', 'manifest.json'));
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusGrid server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
