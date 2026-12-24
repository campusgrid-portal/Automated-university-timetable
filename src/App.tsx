import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Eye, EyeOff, KeyRound, X } from 'lucide-react';
import { AdminManagementTab } from './components/AdminManagementTab';
import { AdmissionsPortalTab } from './components/AdmissionsPortalTab';
import { AttendanceTab } from './components/AttendanceTab';
import { AuditLogsTab } from './components/AuditLogsTab';
import { BackupRecoveryTab } from './components/BackupRecoveryTab';
import { DashboardTab } from './components/DashboardTab';
import { DesktopShell } from './components/DesktopShell';
import { FeesAndExamsTab } from './components/FeesAndExamsTab';
import { LandingPage, PortalFocusTarget } from './components/LandingPage';
import { ManageDataTab } from './components/ManageDataTab';
import { MobileAdminBlockedScreen, MobileAppShell, type EmergencyScheduleActionPayload } from './components/MobileAppShell';
import { NoticeBoardTab } from './components/NoticeBoardTab';
import { NotificationsTab } from './components/NotificationsTab';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PromoteStudentsModal, type PromoteStudentsScope } from './components/PromoteStudentsModal';
import { RoleAccessScreen } from './components/RoleAccessScreen';
import { SelectiveClearDataModal } from './components/SelectiveClearDataModal';
import { StudentPortalDashboard } from './components/StudentPortalDashboard';
import { SubstituteFinderTab } from './components/SubstituteFinderTab';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';
import { TeacherFeedbackTab } from './components/TeacherFeedbackTab';
import { TeacherIntakeForm } from './components/TeacherIntakeForm';
import { TimetableJumpRequest, TimetableTab } from './components/TimetableTab';
import { UniversityDataImportModal } from './components/UniversityDataImportModal';
import { useIsMobileExperience } from './utils/device';
import type {
  ActiveTab,
  AdminAccountSummary,
  AppState,
  AttendanceEntryItem,
  AuditLogEntry,
  AuthSession,
  BackupSnapshotMeta,
  CourseRegistrationTag,
  DayOfWeek,
  DepartmentAdminPermissions,
  ExamNotification,
  FeeStatus,
  FeedbackWindowConfig,
  MobilePushAlert,
  NoticeAudience,
  NoticeCategory,
  NotificationDirectoryRecipient,
  NotificationLogEntry,
  NotificationRecipientRole,
  Room,
  SaasPlanConfig,
  SectionStudent,
  SelectiveDeleteOptions,
  ShiftConfig,
  ShiftType,
  SmtpStatusSummary,
  StudentPortalData,
  Subject,
  SubjectCategory,
  Teacher,
  TeacherFeedbackEntry,
  TeacherRatingSummary,
  TimetableEntry,
} from './types/timetable';
import {
  addClassApi,
  addDepartmentApi,
  addRoomApi,
  addSectionApi,
  addSubjectApi,
  addTeacherApi,
  assignSubstituteApi,
  autoGenerateExamDatesheetApi,
  bulkImportSubjectsApi,
  bulkImportTeachersApi,
  bulkOnboardContinuingStudentsApi,
  changeAdminPasswordApi,
  clearUniversityWorkspaceApi,
  createAdminUserApi,
  createBackupApi,
  createExamNotificationApi,
  createNoticeApi,
  createQrAttendanceSessionApi,
  createStudentApi,
  deleteBackupApi,
  deleteCampusApi,
  deleteClassApi,
  deleteClassMediaDocumentApi,
  deleteDepartmentApi,
  deleteExamNotificationApi,
  deleteNoticeApi,
  deleteRoomApi,
  deleteSectionApi,
  deleteSubjectApi,
  deleteTeacherApi,
  deleteTeacherFeedbackApi,
  downloadBackupJsonApi,
  fetchAdminUsersApi,
  fetchAuditLogsApi,
  fetchBackupsApi,
  fetchDepartmentLogsApi,
  fetchExamNotificationsAdminApi,
  fetchNotificationsApi,
  fetchServerState,
  fetchStudentPortalDataApi,
  fetchTeacherFeedbackApi,
  generateTimetableApi,
  importAdmissionsFromUrlOrTextApi,
  importTimetableEntriesApi,
  importUniversityDatasetApi,
  linkCrossDepartmentSubjectApi,
  LOCAL_DB_STORAGE_KEY,
  LOCAL_DB_UPDATED_EVENT,
  loadCachedState,
  loadSavedSession,
  logoutDepartmentAdmin,
  markAbsentApi,
  markAdmissionFeePaidAndOnboardApi,
  moveTimetableEntryApi,
  performEmergencyScheduleActionApi,
  promoteStudentsApi,
  reassignSubjectTeacherApi,
  removeAbsentApi,
  resetAdminUserPasswordApi,
  resetDemoApi,
  resolveBearerToken,
  selectiveDeleteDataApi,
  restoreBackupSnapshotApi,
  restoreBackupUploadApi,
  runMeritSelectionApi,
  saveAttendanceRecordApi,
  saveAuthSession,
  saveCachedState,
  saveCampusApi,
  saveClassMediaDocumentApi,
  scanQrAttendanceTokenApi,
  sendEmailNotificationApi,
  sendUnpaidFeeAlertsApi,
  submitTeacherFeedbackApi,
  syncCloudStateApi,
  toggleAdmissionsAndPortalUrlApi,
  updateAdminUserApi,
  updateClassApi,
  updateDepartmentApi,
  updateFeedbackWindowApi,
  updateRoomApi,
  updateSectionApi,
  updateShiftSettingsApi,
  updateStudentAcademicTagApi,
  updateStudentFeeStatusApi,
  updateSubjectApi,
  updateTeacherApi,
  updateTeacherSelfProfileApi,
  updateUniversitySettingsApi,
  verifyAdminSession,
} from './utils/api';
import type { DatasetEntityCategory } from './utils/datasetImporter';
import { createInitialDemoState } from './utils/storage';

type AppScreen = 'landing' | 'portals' | 'app';

interface CgHistoryState {
  cgView: AppScreen | 'teacher-form';
  tab?: ActiveTab;
  dept?: string;
}

export default function App() {
  const [state, setState] = useState<AppState>(
    () => loadCachedState() ?? createInitialDemoState()
  );
  const [session, setSession] = useState<AuthSession | null>(() => loadSavedSession());
  const isMobile = useIsMobileExperience();
  const [activeScreen, setActiveScreen] = useState<AppScreen>('landing');
  const [highlightedPortal, setHighlightedPortal] = useState<PortalFocusTarget | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const saved = loadSavedSession();
    if (saved?.role === 'teacher') return 'timetable';
    return 'dashboard';
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [needsRegeneration, setNeedsRegeneration] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [generationNotice, setGenerationNotice] = useState<{
    type: 'warning' | 'success';
    title: string;
    items?: string[];
  } | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminAccountSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [deptLogs, setDeptLogs] = useState<AuditLogEntry[]>([]);
  const [settingsTrigger, setSettingsTrigger] = useState(0);
  const [addDeptTrigger, setAddDeptTrigger] = useState(0);

  // Email Notifications State
  const [smtpStatus, setSmtpStatus] = useState<SmtpStatusSummary>({ configured: false });
  const [notificationRecipients, setNotificationRecipients] = useState<
    NotificationDirectoryRecipient[]
  >([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLogEntry[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  // Backup & Recovery State (Super Admin)
  const [backups, setBackups] = useState<BackupSnapshotMeta[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);

  // Student Feedback on Teachers State
  const [feedbackList, setFeedbackList] = useState<TeacherFeedbackEntry[]>([]);
  const [ratingSummaries, setRatingSummaries] = useState<TeacherRatingSummary[]>([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);

  // University ERP State (Student Portal, Paid-Only Exam List, Data Importer)
  const [studentPortalData, setStudentPortalData] = useState<StudentPortalData | null>(null);
  const [studentPortalLoading, setStudentPortalLoading] = useState(false);
  const [adminExamNotifications, setAdminExamNotifications] = useState<ExamNotification[]>([]);
  const [showDataImportModal, setShowDataImportModal] = useState(false);
  const [showSelectiveClearModal, setShowSelectiveClearModal] = useState(false);
  const [showPromoteStudentsModal, setShowPromoteStudentsModal] = useState(false);

  const [timetableJump, setTimetableJump] = useState<TimetableJumpRequest | null>(null);
  const [manageJump, setManageJump] = useState<{
    tab: 'classes' | 'teachers' | 'subjects' | 'rooms' | 'departments';
    key: number;
  } | null>(null);

  // Public Teacher Registration Form mode (?teacher-form=1 or ?teacher-form=dept-cs)
  const [teacherFormDept, setTeacherFormDept] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('teacher-form');
  });

  // Change Password modal state
  const [showChangePw, setShowChangePw] = useState(false);
  const [pwMode, setPwMode] = useState<'self' | 'reset_dept'>('self');
  const [targetPwDeptId, setTargetPwDeptId] = useState('');
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [showPwText, setShowPwText] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);

  const sessionRef = useRef<AuthSession | null>(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const uni = (state.universityName || '').trim() || 'CampusGrid';
      document.title = `${uni} — University Timetable Management System`;
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', state.brandPrimaryColor || '#0F294A');
      }
    }
  }, [state.universityName, state.brandPrimaryColor]);

  const isSuperAdmin = Boolean(
    session?.role === 'admin' && (session.rbacRole === 'SUPER_ADMIN' || session.isRegistrar)
  );

  const allowedDepartmentIds = useMemo(() => {
    if (!session || session.role !== 'admin' || isSuperAdmin) return undefined;
    if (
      session.allowedDepartmentIds &&
      session.allowedDepartmentIds.length > 0 &&
      !session.allowedDepartmentIds.includes('*')
    ) {
      return session.allowedDepartmentIds;
    }
    return session.departmentId && session.departmentId !== 'all'
      ? [session.departmentId]
      : [];
  }, [session, isSuperAdmin]);

  const deptLowRatedCount = useMemo(() => {
    return ratingSummaries.filter((item) => {
      if (item.reviewCount <= 0 || item.avgRating >= 3.5) return false;
      if (!allowedDepartmentIds) return true;
      return allowedDepartmentIds.includes(item.departmentId);
    }).length;
  }, [ratingSummaries, allowedDepartmentIds]);

  const loadFeedbackData = useCallback(async () => {
    setFeedbackLoading(true);
    try {
      const res = await fetchTeacherFeedbackApi();
      setFeedbackList(res.feedback);
      setRatingSummaries(res.summaries);
    } catch {
      // Ignore offline/transient error
    } finally {
      setFeedbackLoading(false);
    }
  }, []);

  const loadNotificationsData = useCallback(async (activeSession: AuthSession | null) => {
    if (!activeSession || activeSession.role !== 'admin') return;
    const token = await resolveBearerToken(activeSession);
    if (!token) return;
    setNotificationsLoading(true);
    try {
      const res = await fetchNotificationsApi(token, { limit: 120 });
      setSmtpStatus(res.smtp);
      setNotificationRecipients(res.recipients);
      setNotificationLogs(res.logs);
    } catch {
      // Ignore offline/transient error
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  const loadBackupsData = useCallback(async (activeSession: AuthSession | null) => {
    if (!activeSession || activeSession.role !== 'admin') return;
    const superFlag =
      activeSession.rbacRole === 'SUPER_ADMIN' || Boolean(activeSession.isRegistrar);
    if (!superFlag) return;
    const token = await resolveBearerToken(activeSession);
    if (!token) return;
    setBackupsLoading(true);
    try {
      const res = await fetchBackupsApi(token);
      setBackups(res.backups);
    } catch {
      // Ignore offline/transient error
    } finally {
      setBackupsLoading(false);
    }
  }, []);

  const loadStudentPortalData = useCallback(async (activeSession: AuthSession | null) => {
    if (
      !activeSession ||
      activeSession.role !== 'student' ||
      (!activeSession.studentId && !activeSession.rollNumber)
    ) {
      setStudentPortalData(null);
      return;
    }
    setStudentPortalLoading(true);
    try {
      const res = await fetchStudentPortalDataApi({
        studentId: activeSession.studentId,
        rollNumber: activeSession.rollNumber,
      });
      setStudentPortalData(res.portal);
    } catch {
      setStudentPortalData(null);
    } finally {
      setStudentPortalLoading(false);
    }
  }, []);

  const loadAdminSecurityData = useCallback(
    async (activeSession: AuthSession | null) => {
      if (!activeSession || activeSession.role !== 'admin') {
        setAdminUsers([]);
        setAuditLogs([]);
        setDeptLogs([]);
        setNotificationLogs([]);
        setNotificationRecipients([]);
        setBackups([]);
        setAdminExamNotifications([]);
        return;
      }
      const token = await resolveBearerToken(activeSession);
      if (!token) return;
      const superFlag =
        activeSession.rbacRole === 'SUPER_ADMIN' || Boolean(activeSession.isRegistrar);

      if (superFlag) {
        try {
          const [usersRes, logsRes] = await Promise.all([
            fetchAdminUsersApi(token),
            fetchAuditLogsApi(token, { limit: 150 }),
          ]);
          setAdminUsers(usersRes.users);
          setAuditLogs(logsRes.logs);
        } catch {
          // Ignore offline/transient fetch failure
        }
        void loadBackupsData(activeSession);
      } else {
        try {
          const logsRes = await fetchDepartmentLogsApi(token);
          setDeptLogs(logsRes.logs);
        } catch {
          // Ignore offline/transient fetch failure
        }
      }
      try {
        const examRes = await fetchExamNotificationsAdminApi(token);
        setAdminExamNotifications(examRes.examNotifications);
      } catch {
        // Ignore transient exam fetch error
      }
      void loadNotificationsData(activeSession);
    },
    [loadBackupsData, loadNotificationsData]
  );

  // Sync initial state, feedback, & verify saved admin session with server
  useEffect(() => {
    let active = true;

    fetchServerState()
      .then((res) => {
        if (!active) return;
        setState(res.state);
        saveCachedState(res.state);
      })
      .catch(() => {
        // Offline or unreachable: cached state already loaded
      });

    void loadFeedbackData();

    const saved = loadSavedSession();
    if (saved?.role === 'student' && (saved.studentId || saved.rollNumber)) {
      void loadStudentPortalData(saved);
    } else if (saved?.role === 'admin' && saved.token) {
      verifyAdminSession(saved.token)
        .then((res) => {
          if (!active) return;
          if (!res.authenticated) {
            saveAuthSession(null);
            setSession(null);
          } else {
            const hydrated: AuthSession = {
              ...saved,
              rbacRole: res.rbacRole ?? saved.rbacRole,
              adminUserId: res.adminUserId ?? saved.adminUserId,
              fullName: res.fullName ?? saved.fullName,
              departmentId: res.departmentId ?? saved.departmentId,
              departmentName: res.departmentName ?? saved.departmentName,
              allowedDepartmentIds: res.allowedDepartmentIds ?? saved.allowedDepartmentIds,
              permissions: res.permissions ?? saved.permissions,
              isRegistrar: res.isRegistrar ?? saved.isRegistrar,
              userEmail: res.userEmail ?? saved.userEmail,
            };
            saveAuthSession(hydrated);
            setSession(hydrated);
            void loadAdminSecurityData(hydrated);
          }
        })
        .catch(() => {
          // Offline: keep cached session cleanly
        });
    }

    return () => {
      active = false;
    };
  }, [loadAdminSecurityData, loadFeedbackData, loadStudentPortalData]);

  // Subscribe to localStorage & in-app DB update events so tabs and components stay synced
  useEffect(() => {
    const syncFromLocalDb = (kind?: 'state' | 'notifications' | 'feedback') => {
      if (!kind || kind === 'state') {
        void fetchServerState({ skipCloud: true })
          .then((res) => {
            setState(res.state);
            saveCachedState(res.state);
            setNeedsRegeneration(false);
          })
          .catch(() => undefined);
      }
      if (!kind || kind === 'state' || kind === 'feedback') {
        void loadFeedbackData();
      }
      if (!kind || kind === 'state' || kind === 'notifications') {
        if (sessionRef.current?.role === 'admin') {
          void loadNotificationsData(sessionRef.current);
        } else if (sessionRef.current?.role === 'student') {
          void loadStudentPortalData(sessionRef.current);
        }
      }
    };

    const handleCustomDbEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: 'state' | 'notifications' | 'feedback' }>)
        .detail;
      syncFromLocalDb(detail?.kind);
    };

    const handleStorageEvent = (event: StorageEvent) => {
      if (event.key === LOCAL_DB_STORAGE_KEY) {
        syncFromLocalDb('state');
      }
    };

    window.addEventListener(LOCAL_DB_UPDATED_EVENT, handleCustomDbEvent);
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      window.removeEventListener(LOCAL_DB_UPDATED_EVENT, handleCustomDbEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, [loadFeedbackData, loadNotificationsData, loadStudentPortalData]);

  // Automatic Cross-Device Cloud Sync: poll every 5 seconds + on window focus/online
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    let pollInFlight = false;

    const runCloudSync = async () => {
      if (!active || pollInFlight) return;
      pollInFlight = true;
      try {
        const res = await syncCloudStateApi();
        if (!active || !res.updated) return;
        setState(res.state);
        saveCachedState(res.state);
        setNeedsRegeneration(false);
        void loadFeedbackData();
        if (sessionRef.current?.role === 'admin') {
          void loadAdminSecurityData(sessionRef.current);
        } else if (sessionRef.current?.role === 'student') {
          void loadStudentPortalData(sessionRef.current);
        }
      } catch {
        // Offline or transient cloud failure: ignore silently
      } finally {
        pollInFlight = false;
      }
    };

    const intervalId = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void runCloudSync();
      }
    }, 5000);

    const handleFocus = () => {
      void runCloudSync();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runCloudSync();
      }
    };
    const handleOnline = () => {
      void runCloudSync();
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [loadAdminSecurityData, loadFeedbackData, loadStudentPortalData]);

  const pushHistoryView = (
    cgView: AppScreen | 'teacher-form',
    options?: { tab?: ActiveTab; dept?: string; replace?: boolean }
  ) => {
    if (typeof window === 'undefined') return;
    const nextState: CgHistoryState = {
      cgView,
      tab: options?.tab,
      dept: options?.dept,
    };
    const url = new URL(window.location.href);
    if (cgView === 'teacher-form') {
      url.searchParams.set('teacher-form', options?.dept ?? 'all');
      url.hash = '';
    } else {
      url.searchParams.delete('teacher-form');
      if (cgView === 'landing') {
        url.hash = '';
      } else if (cgView === 'portals') {
        url.hash = '#portals';
      } else {
        url.hash = `#${options?.tab ?? activeTab}`;
      }
    }
    if (options?.replace) {
      window.history.replaceState(nextState, '', url.toString());
    } else {
      window.history.pushState(nextState, '', url.toString());
    }
  };

  // Seed initial browser history entry and handle in-app Back/Forward navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const initialDept = params.get('teacher-form');
    if (initialDept !== null) {
      window.history.replaceState(
        { cgView: 'teacher-form', dept: initialDept } satisfies CgHistoryState,
        '',
        window.location.href
      );
    } else {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.hash = '';
      window.history.replaceState(
        { cgView: 'landing' } satisfies CgHistoryState,
        '',
        cleanUrl.toString()
      );
    }

    const handlePopState = (event: PopStateEvent) => {
      const historyState = event.state as CgHistoryState | null;
      if (!historyState || !historyState.cgView) {
        setTeacherFormDept(null);
        setHighlightedPortal(null);
        setActiveScreen('landing');
        return;
      }

      if (historyState.cgView === 'teacher-form') {
        setTeacherFormDept(historyState.dept ?? 'all');
        return;
      }

      setTeacherFormDept(null);
      if (historyState.cgView === 'landing') {
        setHighlightedPortal(null);
        setActiveScreen('landing');
      } else if (historyState.cgView === 'portals') {
        setActiveScreen('portals');
      } else if (historyState.cgView === 'app') {
        const currentSession = sessionRef.current ?? loadSavedSession();
        if (!currentSession) {
          setActiveScreen('portals');
          return;
        }
        if (historyState.tab) {
          setActiveTab(
            currentSession.role === 'teacher' &&
              historyState.tab !== 'timetable' &&
              historyState.tab !== 'attendance' &&
              historyState.tab !== 'notices' &&
              historyState.tab !== 'feedback'
              ? 'timetable'
              : historyState.tab
          );
        }
        setActiveScreen('app');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const showError = (err: unknown) => {
    const message = err instanceof Error ? err.message : 'Unable to save changes.';
    setActionError(message);
    window.setTimeout(() => setActionError(null), 5000);
  };

  const navigateToAppTab = (nextTab: ActiveTab) => {
    if (nextTab === activeTab && activeScreen === 'app') return;
    setActiveTab(nextTab);
    setActiveScreen('app');
    pushHistoryView('app', { tab: nextTab });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (nextTab === 'notifications') {
      void loadNotificationsData(sessionRef.current);
    } else if (nextTab === 'backup') {
      void loadBackupsData(sessionRef.current);
    } else if (nextTab === 'feedback') {
      void loadFeedbackData();
    } else if (nextTab === 'dashboard' && sessionRef.current?.role === 'student') {
      void loadStudentPortalData(sessionRef.current);
    }
  };

  const handleAuthenticated = (nextSession: AuthSession) => {
    saveAuthSession(nextSession);
    setSession(nextSession);
    setActionError(null);
    const nextTab: ActiveTab = nextSession.role === 'teacher' ? 'timetable' : 'dashboard';
    setActiveTab(nextTab);
    setActiveScreen('app');
    pushHistoryView('app', { tab: nextTab });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void loadAdminSecurityData(nextSession);
    void loadStudentPortalData(nextSession);
    void loadFeedbackData();
  };

  const handleSwitchRole = async () => {
    if (session?.role === 'admin') {
      await logoutDepartmentAdmin(session.token);
    }
    saveAuthSession(null);
    setSession(null);
    setStudentPortalData(null);
    setAdminUsers([]);
    setAuditLogs([]);
    setDeptLogs([]);
    setNotificationLogs([]);
    setNotificationRecipients([]);
    setAdminExamNotifications([]);
    setBackups([]);
    setActiveScreen('portals');
    setActionError(null);
    pushHistoryView('portals');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getFreshAdminToken = async (silent = false): Promise<string | null> => {
    const token = await resolveBearerToken(session);
    if (!token) {
      if (!silent) {
        showError(new Error('Admin sign-in is required to modify timetable data.'));
      }
      return null;
    }
    return token;
  };

  const openChangePasswordModal = () => {
    if (!session || session.role !== 'admin') return;
    setPwMode('self');
    setTargetPwDeptId(
      isSuperAdmin ? state.departments[0]?.id || '' : session.departmentId || ''
    );
    setCurrentPw('');
    setNewPw('');
    setConfirmNewPw('');
    setShowPwText(false);
    setPwFeedback(null);
    setShowChangePw(true);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getFreshAdminToken(true);
    if (!token) return;
    setPwFeedback(null);

    if (newPw.length < 4) {
      setPwFeedback({ type: 'error', text: 'New password must be at least 4 characters.' });
      return;
    }
    if (newPw !== confirmNewPw) {
      setPwFeedback({
        type: 'error',
        text: 'New password and confirm password do not match.',
      });
      return;
    }

    try {
      const deptTarget =
        isSuperAdmin && pwMode === 'reset_dept'
          ? targetPwDeptId || state.departments[0]?.id
          : undefined;
      await changeAdminPasswordApi(token, deptTarget ? '' : currentPw, newPw, deptTarget);
      setPwFeedback({
        type: 'ok',
        text: deptTarget
          ? 'Department default password updated.'
          : 'Your account password has been updated.',
      });
      setCurrentPw('');
      setNewPw('');
      setConfirmNewPw('');
      void loadAdminSecurityData(sessionRef.current);
      window.setTimeout(() => {
        setShowChangePw(false);
        setPwFeedback(null);
      }, 1100);
    } catch (err) {
      setPwFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Password update failed.',
      });
    }
  };

  // Notifications Handlers
  const handleSendNotification = async (payload: {
    targetRoles: NotificationRecipientRole[];
    departmentId?: string;
    teacherIds?: string[];
    subject: string;
    message: string;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await sendEmailNotificationApi(token, payload);
      await loadNotificationsData(sessionRef.current);
      void loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        sentCount: res.sentCount,
        queuedCount: res.queuedCount,
        failedCount: res.failedCount,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not send notifications.',
      };
    }
  };

  // Backup & Recovery Handlers (Super Admin)
  const handleCreateBackup = async (label?: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await createBackupApi(token, label);
      await loadBackupsData(sessionRef.current);
      void loadAdminSecurityData(sessionRef.current);
      return { ok: true, backup: res.backup };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not create backup snapshot.',
      };
    }
  };

  const handleDownloadBackup = async (backupId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const { filename, content } = await downloadBackupJsonApi(token, backupId);
      const blob = new Blob([content], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not download backup file.',
      };
    }
  };

  const handleRestoreSnapshot = async (backupId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await restoreBackupSnapshotApi(token, backupId);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
      await Promise.all([
        loadBackupsData(sessionRef.current),
        loadFeedbackData(),
        loadAdminSecurityData(sessionRef.current),
      ]);
      return { ok: true, preRestoreId: res.preRestoreBackup.id };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not restore snapshot.',
      };
    }
  };

  const handleRestoreUpload = async (payload: unknown) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await restoreBackupUploadApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
      await Promise.all([
        loadBackupsData(sessionRef.current),
        loadFeedbackData(),
        loadAdminSecurityData(sessionRef.current),
      ]);
      return { ok: true, preRestoreId: res.preRestoreBackup.id };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not restore uploaded backup.',
      };
    }
  };

  const handleDeleteBackup = async (backupId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      await deleteBackupApi(token, backupId);
      await loadBackupsData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not delete backup.',
      };
    }
  };

  // Teacher Feedback Handlers
  const handleSubmitTeacherFeedback = async (payload: {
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
  }) => {
    try {
      await submitTeacherFeedbackApi({
        ...payload,
        submittedByStudentId: payload.submittedByStudentId || session?.studentId,
        studentRollNumber: payload.studentRollNumber || session?.rollNumber,
        academicTerm:
          payload.academicTerm || state.feedbackWindow?.academicTerm || state.academicTerm,
      });
      await loadFeedbackData();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not submit teacher feedback.',
      };
    }
  };

  // University ERP Module Handlers
  const handleUpdateShiftSettings = async (
    config: Partial<ShiftConfig>,
    regenerate: boolean
  ): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await updateShiftSettingsApi(token, config, regenerate);
      setState(res.state);
      saveCachedState(res.state);
      if (regenerate) setNeedsRegeneration(false);
      void loadAdminSecurityData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save shift settings.',
      };
    }
  };

  const handleUpdateFeedbackWindow = async (
    input: Partial<FeedbackWindowConfig>
  ): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await updateFeedbackWindowApi(token, input);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update feedback timer window.',
      };
    }
  };

  const handleRunMeritSelection = async (options?: {
    minRequiredPercentage?: number;
    defaultFeeAmount?: number;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await runMeritSelectionApi(token, options);
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        summary: res.summary,
        createdStudents: res.createdStudents,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Merit selection run failed.',
      };
    }
  };

  const handleSaveCampus = async (payload: {
    id?: string;
    code: string;
    name: string;
    city: string;
    address?: string;
    isActive?: boolean;
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await saveCampusApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save campus.',
      };
    }
  };

  const handleDeleteCampus = async (campusId: string): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await deleteCampusApi(token, campusId);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to delete campus.',
      };
    }
  };

  const handleToggleAdmissionsPortal = async (payload: {
    admissionsOpen?: boolean;
    admissionPortalUrl?: string;
    meritListUrl?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await toggleAdmissionsAndPortalUrlApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update admission portal settings.',
      };
    }
  };

  const handleImportAdmissionsUrl = async (payload: {
    url?: string;
    urlKind?: 'admission' | 'merit' | 'portal' | 'merit_list';
    rawPayload?: string;
    defaultDepartmentId?: string;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const normalizedUrlKind =
        payload.urlKind === 'merit_list' || payload.urlKind === 'merit'
          ? 'merit'
          : payload.urlKind === 'portal' || payload.urlKind === 'admission'
          ? 'admission'
          : undefined;
      const res = await importAdmissionsFromUrlOrTextApi(token, {
        ...payload,
        urlKind: normalizedUrlKind,
      });
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true, importedCount: res.importedCount };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to import admission applicants.',
      };
    }
  };

  const handleMarkAdmissionPaidOnboard = async (applicationId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await markAdmissionFeePaidAndOnboardApi(token, applicationId);
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        student: res.student,
        semesterPackage: res.semesterPackage,
        mobileAlert: res.mobileAlert,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to complete paid onboarding.',
      };
    }
  };

  const handleCreateQrSession = async (payload: {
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
  }) => {
    try {
      const res = await createQrAttendanceSessionApi(payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true, qrSession: res.qrSession };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to start QR attendance session.',
      };
    }
  };

  const handleScanQrToken = async (payload: {
    token: string;
    studentId?: string;
    rollNumber?: string;
  }) => {
    try {
      const res = await scanQrAttendanceTokenApi(payload);
      setState(res.state);
      saveCachedState(res.state);
      if (sessionRef.current?.role === 'student') {
        void loadStudentPortalData(sessionRef.current);
      }
      return { ok: true, qrSession: res.qrSession };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'QR attendance verification failed.',
      };
    }
  };

  const handleAutoGenerateExamDatesheet = async (payload: {
    examType: 'Midterm' | 'Final' | 'Practical';
    startDate: string;
    departmentId?: string;
    replaceExisting?: boolean;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await autoGenerateExamDatesheetApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      await loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        exams: res.exams,
        seatingPlan: res.seatingPlan,
        notifiedPaidCount: res.notifiedPaidCount,
        skippedUnpaidCount: res.skippedUnpaidCount,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not auto-generate exam datesheet.',
      };
    }
  };

  const handleEmergencyScheduleAction = async (payload: EmergencyScheduleActionPayload) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await performEmergencyScheduleActionApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return { ok: true, mobileAlert: res.mobileAlert };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Emergency schedule action failed.',
      };
    }
  };

  const handleUpdateStudentFeeStatus = async (studentId: string, feeStatus: FeeStatus) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await updateStudentFeeStatusApi(token, studentId, feeStatus);
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update fee status.',
      };
    }
  };

  const handleUpdateStudentAcademicTag = async (payload: {
    studentId: string;
    academicTag: CourseRegistrationTag;
    retakeSubjectIds?: string[];
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await updateStudentAcademicTagApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update student academic tag.',
      };
    }
  };

  const handleSendUnpaidFeeAlerts = async () => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await sendUnpaidFeeAlertsApi(token);
      await loadNotificationsData(sessionRef.current);
      return { ok: true, sentCount: res.sentCount };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to send fee alerts.',
      };
    }
  };

  const handleCreateStudent = async (payload: {
    rollNumber: string;
    name: string;
    email?: string;
    departmentId: string;
    semester: number;
    section?: string;
    shift?: ShiftType;
    feeStatus: FeeStatus;
    feeAmount?: number;
    password?: string;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await createStudentApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to enroll student.',
      };
    }
  };

  const handleImportUniversityDataset = async (
    rawInput: unknown,
    options: {
      category: DatasetEntityCategory;
      mode: 'replace' | 'merge';
      autoGenerateTimetable: boolean;
      autoRunMerit: boolean;
    }
  ) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await importUniversityDatasetApi(token, rawInput, options);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
      await Promise.all([
        loadFeedbackData(),
        loadAdminSecurityData(sessionRef.current),
        loadNotificationsData(sessionRef.current),
      ]);
      return { ok: true, counts: res.counts };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to import dataset.',
      };
    }
  };

  const handleClearUniversityWorkspace = async () => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await clearUniversityWorkspaceApi(token);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
      setFeedbackList([]);
      setRatingSummaries([]);
      setAdminExamNotifications([]);
      void loadAdminSecurityData(sessionRef.current);
      void loadNotificationsData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to clear workspace.',
      };
    }
  };

  const handleSelectiveDeleteData = async (selection: SelectiveDeleteOptions) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await selectiveDeleteDataApi(token, selection);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
      if (selection.teachers) {
        setFeedbackList([]);
        setRatingSummaries([]);
      }
      if (selection.exams) {
        setAdminExamNotifications([]);
      }
      await Promise.all([
        loadAdminSecurityData(sessionRef.current),
        loadNotificationsData(sessionRef.current),
      ]);
      return { ok: true, summary: res.summary };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to delete selected data.',
      };
    }
  };

  const handlePromoteStudents = async (scope: PromoteStudentsScope) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await promoteStudentsApi(token, scope);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
      await Promise.all([
        loadAdminSecurityData(sessionRef.current),
        loadNotificationsData(sessionRef.current),
      ]);
      return {
        ok: true,
        promotedCount: res.promotedCount,
        graduatedCount: res.graduatedCount,
        notifiedCount: res.notifiedCount,
        scheduledCount: res.scheduledCount,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to promote students.',
      };
    }
  };

  const handleCreateExamNotification = async (input: {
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
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await createExamNotificationApi(token, input);
      if (res.state) {
        setState(res.state);
        saveCachedState(res.state);
      }
      await loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        notifiedPaidCount: res.notifiedPaidCount,
        skippedUnpaidCount: res.skippedUnpaidCount,
        mobileAlert: res.mobileAlert,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to publish exam notification.',
      };
    }
  };

  const handleBulkOnboardContinuingStudents = async (payload: {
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
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await bulkOnboardContinuingStudentsApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        addedCount: res.addedCount,
        updatedCount: res.updatedCount,
        skippedCount: res.skippedCount,
        mobileAlert: res.mobileAlert,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to bulk-onboard continuing students.',
      };
    }
  };

  const handleUploadTimetableMedia = async (payload: {
    title: string;
    departmentId: string;
    classId?: string;
    semester: number;
    section: string;
    shift: ShiftType | 'All';
    fileType: 'image' | 'pdf';
    mimeType: string;
    dataUrl: string;
    fileSizeBytes: number;
    notes?: string;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await saveClassMediaDocumentApi(token, {
        ...payload,
        kind: 'timetable',
      });
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        mobileAlert: res.mobileAlert,
        notifiedCount: res.notifiedCount,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to upload timetable media.',
      };
    }
  };

  const handleDeleteTimetableMedia = async (mediaId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await deleteClassMediaDocumentApi(token, mediaId, 'timetable');
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to delete timetable media.',
      };
    }
  };

  const handleImportTimetableEntries = async (payload: {
    entries: TimetableEntry[];
    replaceMode: 'all' | 'scope';
    departmentId?: string;
    semester?: number;
    section?: string;
    sourceLabel?: string;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await importTimetableEntriesApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
      void loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        importedCount: res.importedCount,
        mobileAlert: res.mobileAlert,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to import timetable entries.',
      };
    }
  };

  const handleUploadExamMedia = async (payload: {
    title: string;
    departmentId: string;
    classId?: string;
    semester: number;
    section: string;
    shift: ShiftType | 'All';
    examType?: 'Midterm' | 'Final' | 'Practical';
    fileType: 'image' | 'pdf';
    mimeType: string;
    dataUrl: string;
    fileSizeBytes: number;
    notes?: string;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await saveClassMediaDocumentApi(token, {
        ...payload,
        kind: 'exam_datesheet',
      });
      setState(res.state);
      saveCachedState(res.state);
      void loadAdminSecurityData(sessionRef.current);
      return {
        ok: true,
        mobileAlert: res.mobileAlert,
        notifiedCount: res.notifiedCount,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to upload exam date sheet.',
      };
    }
  };

  const handleDeleteExamMedia = async (mediaId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await deleteClassMediaDocumentApi(token, mediaId, 'exam_datesheet');
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to delete exam date sheet.',
      };
    }
  };

  const handleDeleteExamNotification = async (examId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      await deleteExamNotificationApi(token, examId);
      await loadAdminSecurityData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to delete exam notification.',
      };
    }
  };

  const handleSaveAttendance = async (payload: {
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
  }) => {
    const actorToken =
      session?.role === 'admin'
        ? (await getFreshAdminToken(true)) || session.fullName || 'Admin'
        : session?.teacherName || 'Faculty';
    try {
      const res = await saveAttendanceRecordApi(payload, actorToken);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save attendance.',
      };
    }
  };

  const handleCreateNotice = async (input: {
    title: string;
    body: string;
    category: NoticeCategory;
    audience: NoticeAudience;
    departmentId?: string | null;
    isPinned?: boolean;
  }) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await createNoticeApi(token, input);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to post notice.',
      };
    }
  };

  const handleDeleteNotice = async (noticeId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await deleteNoticeApi(token, noticeId);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to delete notice.',
      };
    }
  };

  const handleDeleteTeacherFeedback = async (feedbackId: string) => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      await deleteTeacherFeedbackApi(token, feedbackId);
      await loadFeedbackData();
      void loadAdminSecurityData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not remove feedback.',
      };
    }
  };

  const handleReassignClassTeacher = async (
    subjectId: string,
    newTeacherId: string,
    reason: string,
    autoResolveClashes: boolean
  ): Promise<{
    ok: boolean;
    error?: string;
    updatedEntriesCount?: number;
    rescheduledCount?: number;
  }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await reassignSubjectTeacherApi(token, subjectId, {
        newTeacherId,
        reason,
        autoResolveClashes,
      });
      setState(res.state);
      saveCachedState(res.state);
      void loadFeedbackData();
      void loadAdminSecurityData(sessionRef.current);
      void loadNotificationsData(sessionRef.current);
      return {
        ok: true,
        updatedEntriesCount: res.updatedEntriesCount,
        rescheduledCount: res.rescheduledCount,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not reassign class teacher.',
      };
    }
  };

  const handleCreateAdminUser = async (payload: {
    fullName: string;
    email: string;
    password: string;
    assignedDepartmentIds: string[];
    permissions: DepartmentAdminPermissions;
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      await createAdminUserApi(token, payload);
      await loadAdminSecurityData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to create administrator.',
      };
    }
  };

  const handleUpdateAdminUser = async (
    id: string,
    payload: {
      fullName?: string;
      email?: string;
      assignedDepartmentIds?: string[];
      permissions?: Partial<DepartmentAdminPermissions>;
      isActive?: boolean;
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      await updateAdminUserApi(token, id, payload);
      await loadAdminSecurityData(sessionRef.current);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update administrator.',
      };
    }
  };

  const handleResetAdminPassword = async (
    id: string,
    nextPassword?: string,
    autoGenerate?: boolean
  ): Promise<{ ok: boolean; password?: string; passwordVersion?: number; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Super Admin sign-in is required.' };
    try {
      const res = await resetAdminUserPasswordApi(token, id, nextPassword, autoGenerate);
      await loadAdminSecurityData(sessionRef.current);
      return { ok: true, password: res.password, passwordVersion: res.passwordVersion };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reset password.',
      };
    }
  };

  const handleGenerateTimetable = async (
    scope?: string | { departmentId?: string; classId?: string; sectionId?: string }
  ) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    setIsGenerating(true);
    setGenerationNotice(null);
    try {
      const normalizedScope =
        typeof scope === 'string' ? { departmentId: scope } : scope;
      const res = await generateTimetableApi(token, normalizedScope);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
      const unscheduled = res.state.verification?.unscheduledSubjects ?? [];
      if (unscheduled.length > 0) {
        const deptLookup = new Map(res.state.departments.map((d) => [d.id, d.code]));
        setGenerationNotice({
          type: 'warning',
          title: `Timetable generated with ${unscheduled.length} unscheduled/partial subject(s):`,
          items: unscheduled.map(
            (u) =>
              `${deptLookup.get(u.departmentId) || u.departmentId} · ${u.code} ${u.name} (Sem ${u.semester} Sec ${u.section} ${u.shift}, ${u.scheduledSessions}/${u.expectedSessions} hrs): ${u.reason}`
          ),
        });
      } else {
        setGenerationNotice({
          type: 'success',
          title: `Timetable generated successfully (${res.state.timetable.length} total weekly sessions · 0 skipped subjects).`,
        });
      }
      void loadAdminSecurityData(sessionRef.current);
    } catch (err) {
      showError(err);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUpdateUniversitySettings = async (payload: {
    universityName: string;
    universityShortName?: string;
    universityTagline?: string;
    logoDataUrl?: string;
    brandPrimaryColor?: string;
    brandAccentColor?: string;
    academicTerm: string;
    semestersCount: number;
    maxSectionCapacity?: number;
    semesterStartDate?: string;
    semesterEndDate?: string;
    saasPlan?: SaasPlanConfig;
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await updateUniversitySettingsApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save university settings.';
      return { ok: false, error: message };
    }
  };

  const handleBulkImportTeachers = async (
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
  ): Promise<{ ok: boolean; importedCount?: number; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await bulkImportTeachersApi(token, rows);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true, importedCount: res.importedCount };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bulk teacher import failed.';
      return { ok: false, error: message };
    }
  };

  const handleBulkImportSubjects = async (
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
  ): Promise<{ ok: boolean; importedCount?: number; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await bulkImportSubjectsApi(token, rows);
      setState(res.state);
      saveCachedState(res.state);
      const unscheduled = res.state.verification?.unscheduledSubjects ?? [];
      setNeedsRegeneration(unscheduled.length > 0);
      setGenerationNotice(
        unscheduled.length > 0
          ? {
              type: 'warning',
              title: `Imported ${res.importedCount} subject(s), with ${unscheduled.length} unscheduled/partial item(s):`,
              items: unscheduled.map(
                (u) =>
                  `${u.code} ${u.name} (Sem ${u.semester} Sec ${u.section} ${u.shift}, ${u.scheduledSessions}/${u.expectedSessions}): ${u.reason}`
              ),
            }
          : {
              type: 'success',
              title: `Imported & automatically scheduled ${res.importedCount} subject(s) into the timetable.`,
            }
      );
      return { ok: true, importedCount: res.importedCount };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bulk subject import failed.';
      return { ok: false, error: message };
    }
  };

  const handleAddDepartment = async (payload: {
    code: string;
    name: string;
    faculty: 'Science' | 'Arts';
    adminPassword: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await addDepartmentApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create department.';
      return { ok: false, error: message };
    }
  };

  const handleUpdateDepartment = async (payload: {
    id: string;
    name: string;
    faculty: 'Science' | 'Arts';
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await updateDepartmentApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update department.';
      return { ok: false, error: message };
    }
  };

  const handleDeleteDepartment = async (departmentId: string) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await deleteDepartmentApi(token, departmentId);
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleAddTeacher = async (payload: Omit<Teacher, 'id'>): Promise<Teacher | void> => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await addTeacherApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return res.teacher;
    } catch (err) {
      showError(err);
    }
  };

  const handleUpdateTeacher = async (updated: Teacher) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await updateTeacherApi(token, updated);
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleUpdateTeacherSelfProfile = async (payload: {
    teacherId: string;
    maxCreditHoursPerSemester?: number;
    unavailableDays?: DayOfWeek[];
    unavailableSlots?: number[];
    preferenceNotes?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await updateTeacherSelfProfileApi(payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update teacher workload preferences.',
      };
    }
  };

  const handleDeleteTeacher = async (teacherId: string) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await deleteTeacherApi(token, teacherId);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(true);
    } catch (err) {
      showError(err);
    }
  };

  const handleAddSubject = async (
    payload: Omit<Subject, 'id'>
  ): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await addSubjectApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      const unscheduled = res.state.verification?.unscheduledSubjects ?? [];
      const matchingWarnings = unscheduled.filter((u) => u.subjectId === res.subject.id);
      const placedCount = res.state.timetable.filter((e) => e.subjectId === res.subject.id).length;
      const teacherName =
        res.state.teachers.find((t) => t.id === res.subject.teacherId)?.name || 'TBA / Visiting';
      const deptCode =
        res.state.departments.find((d) => d.id === res.subject.departmentId)?.code ||
        res.subject.departmentId;
      setNeedsRegeneration(matchingWarnings.length > 0);
      if (matchingWarnings.length > 0) {
        setGenerationNotice({
          type: 'warning',
          title: `Saved "${res.subject.code} ${res.subject.name}", but ${matchingWarnings.length} cohort assignment could not be fully scheduled:`,
          items: matchingWarnings.map(
            (u) =>
              `${deptCode} Sem ${u.semester} Sec ${u.section} ${u.shift} (${u.scheduledSessions}/${u.expectedSessions} hrs): ${u.reason}`
          ),
        });
      } else {
        setGenerationNotice({
          type: 'success',
          title: `Added & scheduled "${res.subject.code} ${res.subject.name}" (${teacherName}) into ${deptCode} Sem ${res.subject.semester} Sec ${res.subject.section} (${res.subject.shift}) — ${placedCount} session(s) placed in timetable.`,
        });
      }
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not create subject.';
      showError(err);
      return { ok: false, error: message };
    }
  };

  const handleUpdateSubject = async (
    updated: Subject
  ): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await updateSubjectApi(token, updated);
      setState(res.state);
      saveCachedState(res.state);
      const unscheduled = res.state.verification?.unscheduledSubjects ?? [];
      const matchingWarnings = unscheduled.filter((u) => u.subjectId === res.subject.id);
      const placedCount = res.state.timetable.filter((e) => e.subjectId === res.subject.id).length;
      setNeedsRegeneration(matchingWarnings.length > 0);
      if (matchingWarnings.length > 0) {
        setGenerationNotice({
          type: 'warning',
          title: `Updated "${res.subject.code} ${res.subject.name}", with unscheduled slot warning:`,
          items: matchingWarnings.map(
            (u) =>
              `Sem ${u.semester} Sec ${u.section} ${u.shift} (${u.scheduledSessions}/${u.expectedSessions} hrs): ${u.reason}`
          ),
        });
      } else {
        setGenerationNotice({
          type: 'success',
          title: `Updated & synced "${res.subject.code} ${res.subject.name}" in timetable (${placedCount} active session(s)).`,
        });
      }
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not update subject.';
      showError(err);
      return { ok: false, error: message };
    }
  };

  const handleDeleteSubject = async (subjectId: string) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await deleteSubjectApi(token, subjectId);
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleLinkCrossDepartmentSubject = async (payload: {
    sourceSubjectId: string;
    targetDepartmentId: string;
    semester: number;
    shift: ShiftType;
    section?: string;
    classId?: string;
    sectionId?: string;
    teacherId?: string;
    customCode?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await linkCrossDepartmentSubjectApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      const unscheduled = res.state.verification?.unscheduledSubjects ?? [];
      const matchingWarnings = unscheduled.filter((u) => u.subjectId === res.subject.id);
      const placedCount = res.state.timetable.filter((e) => e.subjectId === res.subject.id).length;
      setNeedsRegeneration(matchingWarnings.length > 0);
      if (matchingWarnings.length > 0) {
        setGenerationNotice({
          type: 'warning',
          title: `Linked "${res.subject.code} ${res.subject.name}", but could not schedule all slots:`,
          items: matchingWarnings.map(
            (u) =>
              `Sem ${u.semester} Sec ${u.section} ${u.shift} (${u.scheduledSessions}/${u.expectedSessions} hrs): ${u.reason}`
          ),
        });
      } else {
        setGenerationNotice({
          type: 'success',
          title: `Linked & scheduled "${res.subject.code} ${res.subject.name}" into target timetable (${placedCount} session(s) placed).`,
        });
      }
      return { ok: true };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not link cross-department course.';
      showError(err);
      return { ok: false, error: message };
    }
  };

  const handleAddRoom = async (payload: Omit<Room, 'id'>) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await addRoomApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleUpdateRoom = async (updated: Room) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await updateRoomApi(token, updated);
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await deleteRoomApi(token, roomId);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(true);
    } catch (err) {
      showError(err);
    }
  };

  const handleAddClass = async (payload: {
    departmentId: string;
    name: string;
    program: string;
    semester: number;
    shift: ShiftType;
    initialSections?: string[];
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await addClassApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to create class.',
      };
    }
  };

  const handleUpdateClass = async (payload: {
    id: string;
    name: string;
    program: string;
    semester: number;
    shift: ShiftType;
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await updateClassApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update class.',
      };
    }
  };

  const handleDeleteClass = async (classId: string) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await deleteClassApi(token, classId);
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleAddSection = async (payload: {
    classId: string;
    name: string;
    enrolledStudents?: number;
    students?: SectionStudent[];
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await addSectionApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to add section.',
      };
    }
  };

  const handleUpdateSection = async (payload: {
    id: string;
    name?: string;
    enrolledStudents?: number;
    students?: SectionStudent[];
  }): Promise<{ ok: boolean; error?: string }> => {
    const token = await getFreshAdminToken(true);
    if (!token) return { ok: false, error: 'Admin sign-in is required.' };
    try {
      const res = await updateSectionApi(token, payload);
      setState(res.state);
      saveCachedState(res.state);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update section.',
      };
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await deleteSectionApi(token, sectionId);
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleMarkTeacherAbsent = async (
    teacherId: string,
    date: string,
    day: DayOfWeek,
    reason: string
  ) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await markAbsentApi(token, { teacherId, date, day, reason });
      setState(res.state);
      saveCachedState(res.state);
      void loadNotificationsData(sessionRef.current);
    } catch (err) {
      showError(err);
    }
  };

  const handleRemoveAbsentRecord = async (recordId: string) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await removeAbsentApi(token, recordId);
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleAssignSubstitute = async (entryId: string, substituteTeacherId: string) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await assignSubstituteApi(token, entryId, substituteTeacherId);
      setState(res.state);
      saveCachedState(res.state);
      void loadNotificationsData(sessionRef.current);
    } catch (err) {
      showError(err);
    }
  };

  const handleMoveTimetableEntry = async (
    entryId: string,
    day: DayOfWeek,
    slotIndex: number,
    roomId: string
  ) => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await moveTimetableEntryApi(token, { entryId, day, slotIndex, roomId });
      setState(res.state);
      saveCachedState(res.state);
    } catch (err) {
      showError(err);
    }
  };

  const handleResetDemoData = async () => {
    const token = await getFreshAdminToken();
    if (!token) return;
    try {
      const res = await resetDemoApi(token);
      setState(res.state);
      saveCachedState(res.state);
      setNeedsRegeneration(false);
    } catch (err) {
      showError(err);
    }
  };

  const openTeacherIntakeForm = (deptId = 'all') => {
    setTeacherFormDept(deptId);
    pushHistoryView('teacher-form', { dept: deptId });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exitTeacherIntakeForm = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      const prevState = window.history.state as CgHistoryState | null;
      if (prevState?.cgView === 'teacher-form') {
        window.history.back();
        return;
      }
    }
    setTeacherFormDept(null);
    const fallbackView: AppScreen = session ? 'app' : 'portals';
    setActiveScreen(fallbackView);
    pushHistoryView(fallbackView, { tab: activeTab, replace: true });
  };

  if (teacherFormDept !== null) {
    return (
      <>
        <TeacherIntakeForm
          state={state}
          presetDepartmentId={
            teacherFormDept !== '1' && teacherFormDept !== 'all' ? teacherFormDept : undefined
          }
          onSubmitted={(updatedState) => {
            setState(updatedState);
            saveCachedState(updatedState);
          }}
          onExitForm={exitTeacherIntakeForm}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (activeScreen === 'landing') {
    return (
      <>
        <LandingPage
          state={state}
          onEnterPortals={(focus) => {
            if (focus === 'student') {
              handleAuthenticated({ role: 'student' });
              return;
            }
            if (session && !focus) {
              const targetTab: ActiveTab = session.role === 'teacher' ? 'timetable' : activeTab;
              setActiveTab(targetTab);
              setActiveScreen('app');
              pushHistoryView('app', { tab: targetTab });
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            setHighlightedPortal(focus ?? null);
            setActiveScreen('portals');
            pushHistoryView('portals');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenTeacherForm={() => openTeacherIntakeForm('all')}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (activeScreen === 'portals' || !session) {
    return (
      <>
        <RoleAccessScreen
          state={state}
          highlightedPortal={highlightedPortal}
          onAuthenticated={handleAuthenticated}
          onOpenTeacherForm={() => openTeacherIntakeForm('all')}
          onBackToHome={() => {
            setHighlightedPortal(null);
            setActiveScreen('landing');
            pushHistoryView('landing');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const handleOpenFrontPage = () => {
    setActiveScreen('landing');
    pushHistoryView('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (isMobile) {
    if (session.role === 'admin') {
      return (
        <>
          <MobileAdminBlockedScreen
            state={state}
            onSwitchRole={handleSwitchRole}
            onOpenFrontPage={handleOpenFrontPage}
            onEmergencyAction={handleEmergencyScheduleAction}
          />
          <OfflineIndicator />
        </>
      );
    }

    return (
      <>
        <MobileAppShell
          state={state}
          session={session}
          portalData={studentPortalData}
          onSwitchRole={handleSwitchRole}
          onOpenFrontPage={handleOpenFrontPage}
          feedbackList={feedbackList}
          ratingSummaries={ratingSummaries}
          onSubmitFeedback={handleSubmitTeacherFeedback}
          onCreateQrSession={session.role === 'teacher' ? handleCreateQrSession : undefined}
          onScanQrToken={session.role === 'student' ? handleScanQrToken : undefined}
          onUpdateTeacherSelfProfile={
            session.role === 'teacher' ? handleUpdateTeacherSelfProfile : undefined
          }
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      <DesktopShell
        state={state}
        session={session}
        activeTab={activeTab}
        onSelectTab={navigateToAppTab}
        onSwitchRole={handleSwitchRole}
        onOpenFrontPage={handleOpenFrontPage}
        onOpenChangePassword={openChangePasswordModal}
        onJumpToTeacherTimetable={(teacherId) => {
          setTimetableJump({ mode: 'teacher', teacherId, key: Date.now() });
          navigateToAppTab('timetable');
        }}
        onJumpToCohortTimetable={(deptId, semester, shift) => {
          setTimetableJump({ mode: 'student', deptId, semester, shift, key: Date.now() });
          navigateToAppTab('timetable');
        }}
        onJumpToManageRooms={() => {
          if (
            session.role === 'admin' &&
            (isSuperAdmin || !session.permissions || session.permissions.manageRooms)
          ) {
            setManageJump({ tab: 'rooms', key: Date.now() });
            navigateToAppTab('manage');
          }
        }}
        onJumpToDepartments={
          isSuperAdmin
            ? () => {
                setManageJump({ tab: 'departments', key: Date.now() });
                navigateToAppTab('manage');
              }
            : undefined
        }
      >
        {actionError && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="rounded-md p-1 text-rose-600 hover:bg-rose-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {generationNotice && (
          <div
            role="alert"
            className={`mb-5 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs shadow-sm ${
              generationNotice.type === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {generationNotice.type === 'warning' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              )}
              <div className="min-w-0 space-y-1">
                <p className="font-extrabold">{generationNotice.title}</p>
                {generationNotice.items && generationNotice.items.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 font-medium">
                    {generationNotice.items.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setGenerationNotice(null)}
              aria-label="Dismiss generation alert"
              className={`rounded-md p-1 cursor-pointer ${
                generationNotice.type === 'warning'
                  ? 'text-amber-700 hover:bg-amber-100'
                  : 'text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="space-y-6 pb-8">
          {activeTab === 'dashboard' && session.role === 'student' && (session.studentId || session.rollNumber) && (
            <StudentPortalDashboard
              state={state}
              portalData={studentPortalData}
              isLoading={studentPortalLoading}
              onNavigateTab={navigateToAppTab}
              onScanQrToken={handleScanQrToken}
            />
          )}

          {activeTab === 'dashboard' &&
            session.role !== 'teacher' &&
            !(session.role === 'student' && (session.studentId || session.rollNumber)) && (
              isSuperAdmin ? (
                <SuperAdminDashboard
                  state={state}
                  adminUsers={adminUsers}
                  auditLogs={auditLogs}
                  isGenerating={isGenerating}
                  needsRegeneration={needsRegeneration}
                  onGenerateTimetable={handleGenerateTimetable}
                  onMoveEntry={handleMoveTimetableEntry}
                  onNavigateTab={navigateToAppTab}
                  onNavigateManage={(subTab) => {
                    setManageJump({ tab: subTab, key: Date.now() });
                    navigateToAppTab('manage');
                  }}
                  onOpenUniversitySettings={() => {
                    setManageJump({ tab: 'teachers', key: Date.now() });
                    setSettingsTrigger((n) => n + 1);
                    navigateToAppTab('manage');
                  }}
                  onOpenAddDepartment={() => {
                    setManageJump({ tab: 'departments', key: Date.now() });
                    setAddDeptTrigger((n) => n + 1);
                    navigateToAppTab('manage');
                  }}
                  onOpenChangePassword={openChangePasswordModal}
                  onOpenImportDataset={() => setShowDataImportModal(true)}
                  onOpenSelectiveClearModal={() => setShowSelectiveClearModal(true)}
                  onOpenPromoteStudents={() => setShowPromoteStudentsModal(true)}
                  onQuickImportDataset={handleImportUniversityDataset}
                />
              ) : (
                <DashboardTab
                  state={state}
                  session={session}
                  departmentLogs={deptLogs}
                  lowRatedCount={deptLowRatedCount}
                  isGenerating={isGenerating}
                  needsRegeneration={needsRegeneration}
                  onGenerateTimetable={handleGenerateTimetable}
                  onMoveEntry={handleMoveTimetableEntry}
                  onNavigateTab={navigateToAppTab}
                  onNavigateManage={(subTab) => {
                    if (session.role === 'admin') {
                      setManageJump({ tab: subTab, key: Date.now() });
                      navigateToAppTab('manage');
                    }
                  }}
                  onOpenChangePassword={
                    session.role === 'admin' ? openChangePasswordModal : undefined
                  }
                  onOpenImportDataset={
                    session.role === 'admin' ? () => setShowDataImportModal(true) : undefined
                  }
                />
              )
            )}

          {activeTab === 'admissions' && session.role === 'admin' && (
            <AdmissionsPortalTab
              state={state}
              allowedDepartmentIds={allowedDepartmentIds}
              isSuperAdmin={isSuperAdmin}
              onRunMeritSelection={handleRunMeritSelection}
              onToggleAdmissionsPortal={handleToggleAdmissionsPortal}
              onImportAdmissionsUrl={handleImportAdmissionsUrl}
              onMarkAdmissionPaidOnboard={handleMarkAdmissionPaidOnboard}
              onBulkOnboardContinuingStudents={handleBulkOnboardContinuingStudents}
            />
          )}

          {activeTab === 'fees' && session.role === 'admin' && (
            <FeesAndExamsTab
              state={state}
              examNotifications={adminExamNotifications}
              allowedDepartmentIds={allowedDepartmentIds}
              isSuperAdmin={isSuperAdmin}
              onUpdateStudentFeeStatus={handleUpdateStudentFeeStatus}
              onUpdateStudentAcademicTag={handleUpdateStudentAcademicTag}
              onSendUnpaidFeeAlerts={handleSendUnpaidFeeAlerts}
              onCreateExamNotification={handleCreateExamNotification}
              onDeleteExamNotification={handleDeleteExamNotification}
              onCreateStudent={handleCreateStudent}
              onAutoGenerateExamDatesheet={handleAutoGenerateExamDatesheet}
              onUploadExamMedia={handleUploadExamMedia}
              onDeleteExamMedia={handleDeleteExamMedia}
              onOpenBulkContinuingStudents={() => navigateToAppTab('admissions')}
              onOpenPromoteStudents={() => setShowPromoteStudentsModal(true)}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceTab
              state={state}
              session={session}
              onSaveAttendance={
                session.role === 'admin' || session.role === 'teacher'
                  ? handleSaveAttendance
                  : undefined
              }
              onCreateQrSession={
                session.role === 'admin' || session.role === 'teacher'
                  ? handleCreateQrSession
                  : undefined
              }
              onScanQrToken={session.role === 'student' ? handleScanQrToken : undefined}
            />
          )}

          {activeTab === 'notices' && (
            <NoticeBoardTab
              state={state}
              session={session}
              onCreateNotice={session.role === 'admin' ? handleCreateNotice : undefined}
              onDeleteNotice={session.role === 'admin' ? handleDeleteNotice : undefined}
            />
          )}

          {activeTab === 'admins' && isSuperAdmin && (
            <AdminManagementTab
              departments={state.departments}
              adminUsers={adminUsers}
              auditLogs={auditLogs}
              onCreateAdminUser={handleCreateAdminUser}
              onUpdateAdminUser={handleUpdateAdminUser}
              onResetAdminPassword={handleResetAdminPassword}
              onOpenAddDepartment={() => {
                setManageJump({ tab: 'departments', key: Date.now() });
                setAddDeptTrigger((n) => n + 1);
                navigateToAppTab('manage');
              }}
            />
          )}

          {activeTab === 'notifications' && session.role === 'admin' && (
            <NotificationsTab
              state={state}
              session={session}
              smtpStatus={smtpStatus}
              recipients={notificationRecipients}
              logs={notificationLogs}
              isLoading={notificationsLoading}
              onRefresh={() => {
                void loadNotificationsData(session);
              }}
              onSendNotification={handleSendNotification}
            />
          )}

          {activeTab === 'backup' && isSuperAdmin && (
            <BackupRecoveryTab
              backups={backups}
              isLoading={backupsLoading}
              onRefresh={() => {
                void loadBackupsData(session);
              }}
              onCreateBackup={handleCreateBackup}
              onDownloadBackup={handleDownloadBackup}
              onRestoreSnapshot={handleRestoreSnapshot}
              onRestoreUpload={handleRestoreUpload}
              onDeleteBackup={handleDeleteBackup}
            />
          )}

          {activeTab === 'audit' && isSuperAdmin && (
            <AuditLogsTab
              departments={state.departments}
              adminUsers={adminUsers}
              logs={auditLogs}
              onRefresh={() => {
                void loadAdminSecurityData(session);
              }}
            />
          )}

          {(activeTab === 'timetable' ||
            (session.role === 'teacher' &&
              activeTab !== 'feedback' &&
              activeTab !== 'attendance' &&
              activeTab !== 'notices')) && (
            <TimetableTab
              state={state}
              session={session}
              isSuperAdmin={isSuperAdmin}
              allowedDepartmentIds={allowedDepartmentIds}
              canReschedule={
                isSuperAdmin ||
                !session.permissions ||
                session.permissions.rescheduleTimetable
              }
              isGenerating={isGenerating}
              jumpRequest={timetableJump}
              onMoveEntry={handleMoveTimetableEntry}
              onReassignClassTeacher={
                session.role === 'admin' ? handleReassignClassTeacher : undefined
              }
              onGenerateScopedTimetable={handleGenerateTimetable}
              onUpdateTeacherSelfProfile={
                session.role === 'teacher' ? handleUpdateTeacherSelfProfile : undefined
              }
              onUploadTimetableMedia={
                session.role === 'admin' ? handleUploadTimetableMedia : undefined
              }
              onDeleteTimetableMedia={
                session.role === 'admin' ? handleDeleteTimetableMedia : undefined
              }
              onImportTimetableEntries={
                session.role === 'admin' ? handleImportTimetableEntries : undefined
              }
            />
          )}

          {activeTab === 'manage' && session.role === 'admin' && (
            <ManageDataTab
              state={state}
              adminDepartmentId={
                isSuperAdmin ? undefined : allowedDepartmentIds?.[0] || session.departmentId
              }
              allowedDepartmentIds={allowedDepartmentIds}
              permissions={isSuperAdmin ? undefined : session.permissions}
              isRegistrar={isSuperAdmin}
              isGenerating={isGenerating}
              openSettingsTrigger={settingsTrigger}
              openAddDepartmentTrigger={addDeptTrigger}
              initialSubTab={manageJump}
              onUpdateUniversitySettings={handleUpdateUniversitySettings}
              onSaveCampus={isSuperAdmin ? handleSaveCampus : undefined}
              onDeleteCampus={isSuperAdmin ? handleDeleteCampus : undefined}
              onUpdateShiftSettings={isSuperAdmin ? handleUpdateShiftSettings : undefined}
              onBulkImportTeachers={handleBulkImportTeachers}
              onBulkImportSubjects={handleBulkImportSubjects}
              onAddDepartment={handleAddDepartment}
              onUpdateDepartment={handleUpdateDepartment}
              onDeleteDepartment={handleDeleteDepartment}
              onAddTeacher={handleAddTeacher}
              onUpdateTeacher={handleUpdateTeacher}
              onDeleteTeacher={handleDeleteTeacher}
              onAddSubject={handleAddSubject}
              onUpdateSubject={handleUpdateSubject}
              onDeleteSubject={handleDeleteSubject}
              onLinkCrossDepartmentSubject={handleLinkCrossDepartmentSubject}
              onAddRoom={handleAddRoom}
              onUpdateRoom={handleUpdateRoom}
              onDeleteRoom={handleDeleteRoom}
              onAddClass={handleAddClass}
              onUpdateClass={handleUpdateClass}
              onDeleteClass={handleDeleteClass}
              onAddSection={handleAddSection}
              onUpdateSection={handleUpdateSection}
              onDeleteSection={handleDeleteSection}
              onGenerateScopedTimetable={handleGenerateTimetable}
              onViewSectionTimetable={(cls, sec) => {
                setTimetableJump({
                  mode: 'student',
                  deptId: cls.departmentId,
                  classId: cls.id,
                  semester: cls.semester,
                  shift: cls.shift,
                  section: sec.name,
                  key: Date.now(),
                  onBack: () => {
                    setManageJump({ tab: 'classes', key: Date.now() });
                    navigateToAppTab('manage');
                  },
                });
                navigateToAppTab('timetable');
              }}
              onResetDemoData={handleResetDemoData}
              onOpenTeacherForm={(deptId) => openTeacherIntakeForm(deptId || 'all')}
              onOpenImportDataset={() => setShowDataImportModal(true)}
            />
          )}

          {activeTab === 'substitute' && session.role === 'admin' && (
            <SubstituteFinderTab
              state={state}
              adminDepartmentId={
                isSuperAdmin ? undefined : allowedDepartmentIds?.[0] || session.departmentId
              }
              allowedDepartmentIds={allowedDepartmentIds}
              onAddTeacher={handleAddTeacher}
              onMarkTeacherAbsent={handleMarkTeacherAbsent}
              onRemoveAbsentRecord={handleRemoveAbsentRecord}
              onAssignSubstitute={handleAssignSubstitute}
            />
          )}

          {activeTab === 'feedback' && (
            <TeacherFeedbackTab
              state={state}
              session={session}
              feedbackList={feedbackList}
              summaries={ratingSummaries}
              isLoading={feedbackLoading}
              onRefresh={() => {
                void loadFeedbackData();
              }}
              onSubmitFeedback={handleSubmitTeacherFeedback}
              onDeleteFeedback={
                session.role === 'admin' ? handleDeleteTeacherFeedback : undefined
              }
              onUpdateFeedbackWindow={
                session.role === 'admin' ? handleUpdateFeedbackWindow : undefined
              }
              onReassignClassTeacher={
                session.role === 'admin' ? handleReassignClassTeacher : undefined
              }
            />
          )}
        </main>
      </DesktopShell>

      {/* Change Admin Password Modal */}
      {showChangePw && session.role === 'admin' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl shadow-slate-900/20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-base font-extrabold text-[#0F294A]">
                  {isSuperAdmin && pwMode === 'reset_dept'
                    ? 'Reset Dept Default Password'
                    : 'Change My Password'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowChangePw(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isSuperAdmin && (
              <div className="mt-3 grid grid-cols-2 rounded-xl border border-slate-200 bg-[#F1F5F9] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPwMode('self');
                    setPwFeedback(null);
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    pwMode === 'self'
                      ? 'bg-[#0F294A] text-white font-extrabold'
                      : 'text-slate-600 hover:text-[#0F294A]'
                  }`}
                >
                  My Super Password
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPwMode('reset_dept');
                    setPwFeedback(null);
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    pwMode === 'reset_dept'
                      ? 'bg-[#0F294A] text-white font-extrabold'
                      : 'text-slate-600 hover:text-[#0F294A]'
                  }`}
                >
                  Dept Default Pw
                </button>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="mt-4 space-y-3.5">
              {isSuperAdmin && pwMode === 'reset_dept' ? (
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">
                    Target Department
                  </label>
                  <select
                    value={targetPwDeptId}
                    onChange={(e) => setTargetPwDeptId(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {state.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">
                    Current (Old) Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPwText ? 'text' : 'password'}
                      required
                      value={currentPw}
                      onChange={(e) => setCurrentPw(e.target.value)}
                      placeholder="Enter your existing password"
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-3 pr-9 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwText((v) => !v)}
                      aria-label={showPwText ? 'Hide passwords' : 'Show passwords'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0F294A] cursor-pointer"
                    >
                      {showPwText ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  New Password (min 4 characters)
                </label>
                <input
                  type={showPwText ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">
                  Confirm New Password
                </label>
                <input
                  type={showPwText ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={confirmNewPw}
                  onChange={(e) => setConfirmNewPw(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                />
              </div>

              {pwFeedback && (
                <p
                  className={`text-xs font-bold ${
                    pwFeedback.type === 'ok' ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {pwFeedback.text}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangePw(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] cursor-pointer"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <UniversityDataImportModal
        isOpen={showDataImportModal && session.role === 'admin'}
        isSuperAdmin={isSuperAdmin}
        onClose={() => setShowDataImportModal(false)}
        onImportDataset={handleImportUniversityDataset}
        onClearWorkspace={handleClearUniversityWorkspace}
        onOpenSelectiveClearModal={() => setShowSelectiveClearModal(true)}
      />

      <SelectiveClearDataModal
        isOpen={showSelectiveClearModal && isSuperAdmin}
        state={state}
        examCount={adminExamNotifications.length}
        onClose={() => setShowSelectiveClearModal(false)}
        onDeleteSelected={handleSelectiveDeleteData}
      />

      <PromoteStudentsModal
        isOpen={showPromoteStudentsModal && session.role === 'admin'}
        state={state}
        allowedDepartmentIds={allowedDepartmentIds}
        onClose={() => setShowPromoteStudentsModal(false)}
        onPromoteStudents={handlePromoteStudents}
      />

      <OfflineIndicator />
    </>
  );
}
