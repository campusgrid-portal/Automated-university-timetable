import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DAYS,
  DEFAULT_SHIFT_CONFIG,
  HEC_OFFERING_UNITS,
  computeDynamicTimeSlots,
  getEffectiveTimeSlots,
} from '../types/timetable';
import {
  BUILDING_BLOCK_PRESETS,
  FLOOR_OPTIONS,
  inferDefaultRoomBlock,
  inferDefaultRoomFloor,
} from '../utils/credentials';
import { StudentCredentialsPanel } from './StudentCredentialsPanel';
import type {
  AcademicClass,
  AppState,
  Campus,
  ClassSection,
  DayOfWeek,
  Department,
  DepartmentAdminPermissions,
  Room,
  RoomType,
  SaasPlanConfig,
  SectionStudent,
  ShiftConfig,
  ShiftType,
  Subject,
  SubjectCategory,
  Teacher,
  TeacherShift,
} from '../types/timetable';
import {
  BRAND_COLOR_PRESETS,
  deriveShortName,
  getBrandTheme,
  getHeaderGradientStyle,
  processLogoImageFile,
} from '../utils/branding';
import {
  getParentDepartmentLabel,
  isBreakLikeSubject,
  isEntryLabSession,
  isSubjectAssignedToDepartment,
} from '../utils/scheduler';
import { UniversityBrandMark } from './UniversityBrandMark';

interface ManageDataTabProps {
  state: AppState;
  adminDepartmentId?: string;
  allowedDepartmentIds?: string[];
  permissions?: DepartmentAdminPermissions;
  isRegistrar?: boolean;
  isGenerating?: boolean;
  openSettingsTrigger?: number;
  openAddDepartmentTrigger?: number;
  initialSubTab?: {
    tab: 'classes' | 'teachers' | 'subjects' | 'rooms' | 'departments';
    key: number;
  } | null;
  onUpdateUniversitySettings: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string }>;
  onSaveCampus?: (payload: {
    id?: string;
    code: string;
    name: string;
    city: string;
    address?: string;
    isActive?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteCampus?: (campusId: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateShiftSettings?: (
    config: Partial<ShiftConfig>,
    regenerate: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  onBulkImportTeachers: (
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
  ) => Promise<{ ok: boolean; importedCount?: number; error?: string }>;
  onBulkImportSubjects: (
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
  ) => Promise<{ ok: boolean; importedCount?: number; error?: string }>;
  onAddDepartment: (payload: {
    code: string;
    name: string;
    faculty: 'Science' | 'Arts';
    adminPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateDepartment: (payload: {
    id: string;
    name: string;
    faculty: 'Science' | 'Arts';
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteDepartment: (departmentId: string) => void;
  onAddTeacher: (teacher: Omit<Teacher, 'id'>) => void;
  onUpdateTeacher: (teacher: Teacher) => void;
  onDeleteTeacher: (teacherId: string) => void;
  onAddSubject: (subject: Omit<Subject, 'id'>) => Promise<{ ok: boolean; error?: string }> | void;
  onUpdateSubject: (subject: Subject) => Promise<{ ok: boolean; error?: string }> | void;
  onDeleteSubject: (subjectId: string) => void;
  onLinkCrossDepartmentSubject?: (payload: {
    sourceSubjectId: string;
    targetDepartmentId: string;
    semester: number;
    shift: ShiftType;
    section?: string;
    classId?: string;
    sectionId?: string;
    teacherId?: string;
    customCode?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onAddRoom: (room: Omit<Room, 'id'>) => void;
  onUpdateRoom: (room: Room) => void;
  onDeleteRoom: (roomId: string) => void;
  onAddClass?: (payload: {
    departmentId: string;
    name: string;
    program: string;
    semester: number;
    shift: ShiftType;
    initialSections?: string[];
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateClass?: (payload: {
    id: string;
    name: string;
    program: string;
    semester: number;
    shift: ShiftType;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteClass?: (classId: string) => Promise<void> | void;
  onAddSection?: (payload: {
    classId: string;
    name: string;
    enrolledStudents?: number;
    students?: SectionStudent[];
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateSection?: (payload: {
    id: string;
    name?: string;
    enrolledStudents?: number;
    students?: SectionStudent[];
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteSection?: (sectionId: string) => Promise<void> | void;
  onGenerateScopedTimetable?: (scope: {
    departmentId?: string;
    classId?: string;
    sectionId?: string;
  }) => Promise<void> | void;
  onViewSectionTimetable?: (cls: AcademicClass, sec: ClassSection) => void;
  onResetDemoData: () => void;
  onOpenTeacherForm?: (deptId?: string) => void;
  onOpenImportDataset?: () => void;
}

type EntityTab = 'classes' | 'teachers' | 'subjects' | 'rooms' | 'departments';

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseCsvObjects(text: string): Array<Record<string, string>> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const results: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    if (values.every((v) => !v)) continue;
    const obj: Record<string, string> = {};
    headers.forEach((key, idx) => {
      obj[key] = values[idx] ?? '';
    });
    results.push(obj);
  }
  return results;
}

function formatTeacherShiftText(shift: TeacherShift): string {
  if (shift === 'Both') return 'Morning & Evening';
  return `${shift} Shift`;
}

export const ManageDataTab: React.FC<ManageDataTabProps> = ({
  state,
  adminDepartmentId,
  allowedDepartmentIds,
  permissions,
  isRegistrar = false,
  isGenerating = false,
  openSettingsTrigger,
  openAddDepartmentTrigger,
  initialSubTab,
  onUpdateUniversitySettings,
  onBulkImportTeachers,
  onBulkImportSubjects,
  onAddDepartment,
  onUpdateDepartment,
  onDeleteDepartment,
  onAddTeacher,
  onUpdateTeacher,
  onDeleteTeacher,
  onAddSubject,
  onUpdateSubject,
  onDeleteSubject,
  onLinkCrossDepartmentSubject,
  onAddRoom,
  onUpdateRoom,
  onDeleteRoom,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
  onAddSection,
  onUpdateSection,
  onDeleteSection,
  onGenerateScopedTimetable,
  onViewSectionTimetable,
  onResetDemoData,
  onOpenTeacherForm,
  onUpdateShiftSettings,
  onOpenImportDataset,
  onSaveCampus,
  onDeleteCampus,
}) => {
  const { departments, semestersCount, teachers, subjects, rooms, timetable } = state;
  const campuses = state.campuses ?? [];
  const effectiveSlots = useMemo(() => getEffectiveTimeSlots(state), [state]);
  const classes = state.classes ?? [];
  const sections = state.sections ?? [];

  const isSuperAdmin = Boolean(isRegistrar);
  const scopedDeptIds = useMemo(() => {
    if (isSuperAdmin) return null;
    if (allowedDepartmentIds && allowedDepartmentIds.length > 0 && !allowedDepartmentIds.includes('*')) {
      return allowedDepartmentIds;
    }
    return adminDepartmentId && adminDepartmentId !== 'all' ? [adminDepartmentId] : null;
  }, [isSuperAdmin, allowedDepartmentIds, adminDepartmentId]);

  const visibleDepartments = useMemo(
    () => (scopedDeptIds ? departments.filter((d) => scopedDeptIds.includes(d.id)) : departments),
    [departments, scopedDeptIds]
  );

  const canManageTeachers = isSuperAdmin || !permissions || permissions.manageTeachers;
  const canManageSubjects = isSuperAdmin || !permissions || permissions.manageSubjects;
  const canManageRooms = isSuperAdmin || !permissions || permissions.manageRooms;
  const canGenerateTimetable = isSuperAdmin || !permissions || permissions.generateTimetable;

  const [entityTab, setEntityTab] = useState<EntityTab>(
    initialSubTab?.tab ??
      (canManageSubjects ? 'classes' : canManageTeachers ? 'teachers' : 'rooms')
  );
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState(
    scopedDeptIds?.length === 1 ? scopedDeptIds[0] : adminDepartmentId || 'all'
  );
  const [shiftFilter, setShiftFilter] = useState<string>('all');
  const [confirmReset, setConfirmReset] = useState(false);

  // Shareable Teacher Registration Form & Google Forms Link state
  const [copiedFormLink, setCopiedFormLink] = useState(false);
  const [copiedGoogleFormLink, setCopiedGoogleFormLink] = useState(false);
  const [showWebhookHelper, setShowWebhookHelper] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const googleFormStorageKey = `campusgrid_google_form_url_${scopedDeptIds?.[0] || adminDepartmentId || 'all'}`;
  const [googleFormInput, setGoogleFormInput] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem(googleFormStorageKey) || localStorage.getItem('campusgrid_google_form_url_all') || '';
    } catch {
      return '';
    }
  });
  const [savedGoogleFormUrl, setSavedGoogleFormUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem(googleFormStorageKey) || localStorage.getItem('campusgrid_google_form_url_all') || '';
    } catch {
      return '';
    }
  });
  const [googleFormStatus, setGoogleFormStatus] = useState<string | null>(null);

  React.useEffect(() => {
    if (initialSubTab) {
      if (initialSubTab.tab === 'departments' && !isSuperAdmin) return;
      setEntityTab(initialSubTab.tab);
      setShiftFilter('all');
    }
  }, [initialSubTab, isSuperAdmin]);

  React.useEffect(() => {
    if (!isSuperAdmin && entityTab === 'departments') {
      setEntityTab(canManageSubjects ? 'classes' : canManageTeachers ? 'teachers' : 'rooms');
    } else if (entityTab === 'teachers' && !canManageTeachers) {
      setEntityTab(canManageSubjects ? 'classes' : canManageRooms ? 'rooms' : 'teachers');
    } else if ((entityTab === 'subjects' || entityTab === 'classes') && !canManageSubjects) {
      setEntityTab(canManageTeachers ? 'teachers' : canManageRooms ? 'rooms' : 'subjects');
    } else if (entityTab === 'rooms' && !canManageRooms) {
      setEntityTab(canManageTeachers ? 'teachers' : canManageSubjects ? 'classes' : 'rooms');
    }
  }, [isSuperAdmin, entityTab, canManageTeachers, canManageSubjects, canManageRooms]);

  React.useEffect(() => {
    if (scopedDeptIds && scopedDeptIds.length === 1) {
      setDeptFilter(scopedDeptIds[0]);
    } else {
      setDeptFilter(adminDepartmentId || 'all');
    }
  }, [adminDepartmentId, scopedDeptIds]);

  // Modal state
  const [departmentModal, setDepartmentModal] = useState<{ open: boolean; editing?: Department }>({
    open: false,
  });
  const [teacherModal, setTeacherModal] = useState<{ open: boolean; editing?: Teacher }>({
    open: false,
  });
  const [subjectModal, setSubjectModal] = useState<{ open: boolean; editing?: Subject }>({
    open: false,
  });
  const [roomModal, setRoomModal] = useState<{ open: boolean; editing?: Room }>({
    open: false,
  });
  const [classModal, setClassModal] = useState<{ open: boolean; editing?: AcademicClass }>({
    open: false,
  });
  const [sectionModal, setSectionModal] = useState<{
    open: boolean;
    classId?: string;
    editing?: ClassSection;
  }>({ open: false });

  // Class Modal Fields
  const [cDept, setCDept] = useState(departments[0]?.id || 'dept-cs');
  const [cProgram, setCProgram] = useState('BS Computer Science');
  const [cName, setCName] = useState('');
  const [cSem, setCSem] = useState(1);
  const [cShift, setCShift] = useState<ShiftType>('Morning');
  const [cInitSections, setCInitSections] = useState('A, B');
  const [cSaving, setCSaving] = useState(false);
  const [cError, setCError] = useState<string | null>(null);

  // Section Modal Fields
  const [secName, setSecName] = useState('A');
  const [secSeats, setSecSeats] = useState(45);
  const [secSaving, setSecSaving] = useState(false);
  const [secError, setSecError] = useState<string | null>(null);

  // Section Student Roster quick-add inputs
  const [stuRollInput, setStuRollInput] = useState('');
  const [stuNameInput, setStuNameInput] = useState('');
  const [stuSaving, setStuSaving] = useState(false);

  // Department Form fields
  const [dCode, setDCode] = useState('');
  const [dName, setDName] = useState('');
  const [dFaculty, setDFaculty] = useState<'Science' | 'Arts'>('Science');
  const [dPassword, setDPassword] = useState('');
  const [showDPassword, setShowDPassword] = useState(false);
  const [dSaving, setDSaving] = useState(false);
  const [dError, setDError] = useState<string | null>(null);
  const [deptCreatedBanner, setDeptCreatedBanner] = useState<{
    name: string;
    code: string;
    isEdit?: boolean;
  } | null>(null);

  // University Branding & Academic Term Settings modal state
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [uName, setUName] = useState(state.universityName || 'CampusGrid University');
  const [uShortName, setUShortName] = useState(state.universityShortName || 'CG');
  const [uTagline, setUTagline] = useState(
    state.universityTagline || 'University Academic Scheduling ERP'
  );
  const [uLogoUrl, setULogoUrl] = useState(state.logoDataUrl || '');
  const [uPrimaryColor, setUPrimaryColor] = useState(state.brandPrimaryColor || '#0F294A');
  const [uAccentColor, setUAccentColor] = useState(state.brandAccentColor || '#D97706');
  const [uLogoBusy, setULogoBusy] = useState(false);
  const [uTerm, setUTerm] = useState(state.academicTerm || 'Fall 2026');
  const [uSemesters, setUSemesters] = useState(state.semestersCount || 8);
  const [uMaxCapacity, setUMaxCapacity] = useState(
    state.maxSectionCapacity ?? state.shiftConfig?.maxSectionCapacity ?? 40
  );
  const [uSemStart, setUSemStart] = useState(state.semesterStartDate || '2026-09-07');
  const [uSemEnd, setUSemEnd] = useState(state.semesterEndDate || '2027-01-15');
  const [uSaasTier, setUSaasTier] = useState<'Starter' | 'Pro' | 'Enterprise'>(
    state.saasPlan?.planTier || 'Pro'
  );
  const [uSaasStatus, setUSaasStatus] = useState<'Active' | 'Trial' | 'Suspended'>(
    state.saasPlan?.status || 'Active'
  );
  const [uSaving, setUSaving] = useState(false);
  const [uError, setUError] = useState<string | null>(null);
  const [settingsSavedBanner, setSettingsSavedBanner] = useState<string | null>(null);

  // Multi-Campus Form modal state
  const [campusModal, setCampusModal] = useState<{ open: boolean; editing?: Campus }>({
    open: false,
  });
  const [camCode, setCamCode] = useState('');
  const [camName, setCamName] = useState('');
  const [camCity, setCamCity] = useState('');
  const [camAddress, setCamAddress] = useState('');
  const [camSaving, setCamSaving] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);

  // Shift & Lecture Duration Configurator modal state (default 50 min/lecture)
  const currentShiftCfg = state.shiftConfig || DEFAULT_SHIFT_CONFIG;
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [sMorningStart, setSMorningStart] = useState(currentShiftCfg.morningStart);
  const [sMorningEnd, setSMorningEnd] = useState(currentShiftCfg.morningEnd);
  const [sEveningStart, setSEveningStart] = useState(currentShiftCfg.eveningStart);
  const [sEveningEnd, setSEveningEnd] = useState(currentShiftCfg.eveningEnd);
  const [sLectureDur, setSLectureDur] = useState(currentShiftCfg.lectureDurationMinutes || 50);
  const [sBreakMin, setSBreakMin] = useState(currentShiftCfg.breakMinutes || 0);
  const [sMaxCapacity, setSMaxCapacity] = useState(
    currentShiftCfg.maxSectionCapacity ?? state.maxSectionCapacity ?? 40
  );
  const [sRegenerateOnSave, setSRegenerateOnSave] = useState(true);
  const [sSavingShifts, setSSavingShifts] = useState(false);
  const [sShiftError, setSShiftError] = useState<string | null>(null);

  // Bulk CSV Import modal state
  const [bulkModal, setBulkModal] = useState<'teachers' | 'subjects' | null>(null);
  const [csvText, setCsvText] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [bulkBanner, setBulkBanner] = useState<string | null>(null);

  // Teacher Form fields
  const [tName, setTName] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tQualification, setTQualification] = useState('');
  const [tCode, setTCode] = useState('');
  const [tDept, setTDept] = useState(departments[0]?.id || 'dept-cs');
  const [tShift, setTShift] = useState<TeacherShift>('Morning');
  const [tMax, setTMax] = useState(3);
  const [tMaxWeek, setTMaxWeek] = useState(12);
  const [tMaxCreditHours, setTMaxCreditHours] = useState(12);
  const [tUnavailableDays, setTUnavailableDays] = useState<DayOfWeek[]>([]);
  const [tUnavailableSlots, setTUnavailableSlots] = useState<number[]>([]);
  const [tPreferredDays, setTPreferredDays] = useState<DayOfWeek[]>([]);
  const [tPreferredSlots, setTPreferredSlots] = useState<number[]>([]);
  const [tPreferredSubjects, setTPreferredSubjects] = useState<string[]>([]);
  const [tChoice1, setTChoice1] = useState('');
  const [tChoice2, setTChoice2] = useState('');
  const [tChoice3, setTChoice3] = useState('');
  const [tCustomSubjectInput, setTCustomSubjectInput] = useState('');
  const [tShowAllDeptSubjects, setTShowAllDeptSubjects] = useState(false);
  const [tPreferenceNotes, setTPreferenceNotes] = useState('');

  // Subject Form fields
  const [sCode, setSCode] = useState('');
  const [sName, setSName] = useState('');
  const [sDept, setSDept] = useState(departments[0]?.id || 'dept-cs');
  const [sParentDept, setSParentDept] = useState(departments[0]?.id || 'dept-cs');
  const [sAssignedDepts, setSAssignedDepts] = useState<string[]>([]);
  const [sClassId, setSClassId] = useState<string>('');
  const [sSectionId, setSSectionId] = useState<string>('');
  const [sSem, setSSem] = useState(1);
  const [sSection, setSSection] = useState('A');
  const [sStudents, setSStudents] = useState(40);
  const [sShift, setSShift] = useState<ShiftType>('Morning');
  const [sCategory, setSCategory] = useState<SubjectCategory>('Core');
  const [sHecFormat, setSHecFormat] = useState<string>('3+0');
  const [sFormatMode, setSFormatMode] = useState<'theory' | 'lab' | 'mixed'>('theory');
  const [sTheoryHours, setSTheoryHours] = useState(3);
  const [sLabHours, setSLabHours] = useState(0);
  const [sIsLab, setSIsLab] = useState(false);
  const [sLabType, setSLabType] = useState<'Lab' | 'Computer Lab' | 'Physics Lab'>('Lab');
  const [sReqEquip, setSReqEquip] = useState('');
  const [sLectures, setSLectures] = useState(3);
  const [sTeacherId, setSTeacherId] = useState('');
  const [sError, setSError] = useState<string | null>(null);
  const [sSaving, setSSaving] = useState(false);
  const [sTeacherDeptFilter, setSTeacherDeptFilter] = useState<string>('all');
  const [sTeacherSearch, setSTeacherSearch] = useState<string>('');
  const [showAllUniversityFaculty, setShowAllUniversityFaculty] = useState<boolean>(false);

  // Link Cross-Department / Compulsory Subject modal state
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkSourceId, setLinkSourceId] = useState('');
  const [linkTargetDept, setLinkTargetDept] = useState(departments[0]?.id || 'dept-it');
  const [linkClassId, setLinkClassId] = useState('');
  const [linkSectionId, setLinkSectionId] = useState('');
  const [linkSem, setLinkSem] = useState(1);
  const [linkShift, setLinkShift] = useState<ShiftType>('Morning');
  const [linkSection, setLinkSection] = useState('A');
  const [linkTeacherId, setLinkTeacherId] = useState('');
  const [linkTeacherDeptFilter, setLinkTeacherDeptFilter] = useState<string>('all');
  const [linkTeacherSearch, setLinkTeacherSearch] = useState<string>('');
  const [linkSaving, setLinkSaving] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Room Form fields
  const [rCode, setRCode] = useState('');
  const [rName, setRName] = useState('');
  const [rType, setRType] = useState<RoomType>('Lecture Hall');
  const [rCapacity, setRCapacity] = useState(60);
  const [rBuilding, setRBuilding] = useState('Academic Block A');
  const [rFloor, setRFloor] = useState('Ground Floor');
  const [rDepartmentId, setRDepartmentId] = useState<string>('');
  const [rEquipmentText, setREquipmentText] = useState('');
  const [rUnavailableDays, setRUnavailableDays] = useState<DayOfWeek[]>([]);
  const [rOperational, setROperational] = useState(true);

  React.useEffect(() => {
    if (isSuperAdmin && openSettingsTrigger && openSettingsTrigger > 0) {
      const brand = getBrandTheme(state);
      setUName(brand.name);
      setUShortName(brand.shortName);
      setUTagline(brand.tagline);
      setULogoUrl(brand.logoDataUrl);
      setUPrimaryColor(brand.primaryColor);
      setUAccentColor(brand.accentColor);
      setUTerm(state.academicTerm || 'Fall 2026');
      setUSemesters(state.semestersCount || 8);
      setUMaxCapacity(state.maxSectionCapacity ?? state.shiftConfig?.maxSectionCapacity ?? 40);
      setUSemStart(state.semesterStartDate || '2026-09-07');
      setUSemEnd(state.semesterEndDate || '2027-01-15');
      setUSaasTier(state.saasPlan?.planTier || 'Pro');
      setUSaasStatus(state.saasPlan?.status || 'Active');
      setUError(null);
      setSettingsModalOpen(true);
    }
  }, [
    openSettingsTrigger,
    isSuperAdmin,
    state,
  ]);

  React.useEffect(() => {
    if (isSuperAdmin && openAddDepartmentTrigger && openAddDepartmentTrigger > 0) {
      setEntityTab('departments');
      setDCode('');
      setDName('');
      setDFaculty('Science');
      setDPassword('');
      setShowDPassword(false);
      setDError(null);
      setDepartmentModal({ open: true });
    }
  }, [openAddDepartmentTrigger, isSuperAdmin]);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const teacherWeeklyHours = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of timetable) {
      counts.set(entry.teacherId, (counts.get(entry.teacherId) || 0) + 1);
    }
    return counts;
  }, [timetable]);

  const shareFormUrl = useMemo(() => {
    if (typeof window === 'undefined') return '?teacher-form=all';
    const targetParam = adminDepartmentId || 'all';
    return `${window.location.origin}/?teacher-form=${encodeURIComponent(targetParam)}`;
  }, [adminDepartmentId]);

  const appsScriptSnippet = useMemo(
    () => `// Shareable CampusGrid Teacher Onboarding Form URL:
// ${shareFormUrl}
//
// Faculty can also register directly in the app via "Teacher Registration Form"
// or via CSV Bulk Import under Manage Data -> Teachers.`,
    [shareFormUrl]
  );

  const handleCopyFormLink = async () => {
    try {
      await navigator.clipboard.writeText(shareFormUrl);
      setCopiedFormLink(true);
      window.setTimeout(() => setCopiedFormLink(false), 2200);
    } catch {
      // Fallback noop if clipboard denied
    }
  };

  const handleShareUrl = async (targetUrl: string, title: string, onFallbackCopy?: () => void) => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: 'Please fill out this CampusGrid Teacher Registration Form:',
          url: targetUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported in iframe -> fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(targetUrl);
      onFallbackCopy?.();
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveGoogleFormUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = googleFormInput.trim();
    if (!trimmed) {
      try {
        localStorage.removeItem(googleFormStorageKey);
        if (googleFormStorageKey === 'campusgrid_google_form_url_all') {
          localStorage.removeItem('campusgrid_google_form_url_all');
        }
      } catch {
        // Ignore storage errors
      }
      setSavedGoogleFormUrl('');
      setGoogleFormStatus('Google Form link cleared.');
      window.setTimeout(() => setGoogleFormStatus(null), 2200);
      return;
    }

    let normalized = trimmed;
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }

    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setGoogleFormStatus('Please enter a valid http/https Google Form URL.');
        return;
      }
      try {
        localStorage.setItem(googleFormStorageKey, parsed.toString());
        localStorage.setItem('campusgrid_google_form_url_all', parsed.toString());
      } catch {
        // Ignore storage quota/access errors
      }
      setGoogleFormInput(parsed.toString());
      setSavedGoogleFormUrl(parsed.toString());
      setGoogleFormStatus('Google Form link saved and ready to share!');
      window.setTimeout(() => setGoogleFormStatus(null), 2500);
    } catch {
      setGoogleFormStatus('Please enter a valid URL (e.g. https://docs.google.com/forms/...).');
    }
  };

  const handleCopyGoogleFormLink = async () => {
    if (!savedGoogleFormUrl) return;
    try {
      await navigator.clipboard.writeText(savedGoogleFormUrl);
      setCopiedGoogleFormLink(true);
      window.setTimeout(() => setCopiedGoogleFormLink(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptSnippet);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2200);
    } catch {
      // Fallback noop
    }
  };

  const scopedTeachersList = useMemo(
    () => (scopedDeptIds ? teachers.filter((t) => scopedDeptIds.includes(t.departmentId)) : teachers),
    [teachers, scopedDeptIds]
  );

  const scopedSubjectsList = useMemo(
    () =>
      (scopedDeptIds
        ? subjects.filter((s) =>
            scopedDeptIds.some((deptId) => isSubjectAssignedToDepartment(s, deptId))
          )
        : subjects
      ).filter((s) => !isBreakLikeSubject(s)),
    [subjects, scopedDeptIds]
  );

  const scopedRoomsList = useMemo(
    () =>
      scopedDeptIds
        ? rooms.filter((r) => !r.departmentId || scopedDeptIds.includes(r.departmentId))
        : rooms,
    [rooms, scopedDeptIds]
  );

  const scopedClassesList = useMemo(
    () => (scopedDeptIds ? classes.filter((c) => scopedDeptIds.includes(c.departmentId)) : classes),
    [classes, scopedDeptIds]
  );

  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedClassesList
      .filter((c) => {
        if (deptFilter !== 'all' && c.departmentId !== deptFilter) return false;
        if (shiftFilter !== 'all' && c.shift !== shiftFilter) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.program.toLowerCase().includes(q) ||
          c.shift.toLowerCase().includes(q) ||
          (deptMap.get(c.departmentId)?.name.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => a.departmentId.localeCompare(b.departmentId) || a.semester - b.semester || a.name.localeCompare(b.name));
  }, [scopedClassesList, deptFilter, shiftFilter, searchQuery, deptMap]);

  const activeClassObj = useMemo(
    () =>
      selectedClassId ? scopedClassesList.find((c) => c.id === selectedClassId) || null : null,
    [selectedClassId, scopedClassesList]
  );

  const sectionsForSelectedClass = useMemo(() => {
    if (!activeClassObj) return [];
    return sections
      .filter((sec) => sec.classId === activeClassObj.id)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [sections, activeClassObj]);

  const activeSectionObj = useMemo(() => {
    if (sectionsForSelectedClass.length === 0) return null;
    if (selectedSectionId) {
      const exact = sectionsForSelectedClass.find((s) => s.id === selectedSectionId);
      if (exact) return exact;
    }
    return sectionsForSelectedClass[0] || null;
  }, [sectionsForSelectedClass, selectedSectionId]);

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const slotMap = useMemo(() => new Map(effectiveSlots.map((s) => [s.index, s])), [effectiveSlots]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const baseList =
      showAllUniversityFaculty && !isSuperAdmin ? teachers : scopedTeachersList;
    return baseList.filter((t) => {
      if (deptFilter !== 'all' && t.departmentId !== deptFilter) return false;
      if (shiftFilter !== 'all' && t.shift !== shiftFilter) return false;
      if (!q) return true;
      const dName = deptMap.get(t.departmentId)?.name.toLowerCase() ?? '';
      const dCode = deptMap.get(t.departmentId)?.code.toLowerCase() ?? '';
      return (
        t.name.toLowerCase().includes(q) ||
        t.employeeCode.toLowerCase().includes(q) ||
        t.shift.toLowerCase().includes(q) ||
        dName.includes(q) ||
        dCode.includes(q) ||
        (t.qualification?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [
    scopedTeachersList,
    teachers,
    showAllUniversityFaculty,
    isSuperAdmin,
    deptFilter,
    shiftFilter,
    searchQuery,
    deptMap,
  ]);

  const filteredSubjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedSubjectsList.filter((s) => {
      if (deptFilter !== 'all' && !isSubjectAssignedToDepartment(s, deptFilter)) return false;
      if (shiftFilter !== 'all' && s.shift !== shiftFilter) return false;
      if (!q) return true;
      const parentLabel = getParentDepartmentLabel(
        s.parentDepartmentId,
        departments,
        s.departmentId
      ).toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.shift.toLowerCase().includes(q) ||
        (s.section || 'A').toLowerCase().includes(q) ||
        parentLabel.includes(q) ||
        (teacherMap.get(s.teacherId)?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [scopedSubjectsList, deptFilter, shiftFilter, searchQuery, teacherMap, departments]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedRoomsList.filter((r) => {
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        r.building.toLowerCase().includes(q) ||
        (r.equipment ?? []).some((eq) => eq.toLowerCase().includes(q))
      );
    });
  }, [scopedRoomsList, searchQuery]);

  const deptCounts = useMemo(() => {
    const map = new Map<string, { teachers: number; subjects: number }>();
    for (const d of departments) {
      map.set(d.id, { teachers: 0, subjects: 0 });
    }
    for (const t of teachers) {
      const curr = map.get(t.departmentId);
      if (curr) curr.teachers += 1;
    }
    for (const s of subjects) {
      for (const d of departments) {
        if (isSubjectAssignedToDepartment(s, d.id)) {
          const curr = map.get(d.id);
          if (curr) curr.subjects += 1;
        }
      }
    }
    return map;
  }, [departments, teachers, subjects]);

  const filteredDepartments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return departments.filter((d) => {
      if (!q) return true;
      return (
        d.code.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        d.faculty.toLowerCase().includes(q)
      );
    });
  }, [departments, searchQuery]);

  // Modal Openers
  const openAddDepartment = () => {
    setDCode('');
    setDName('');
    setDFaculty('Science');
    setDPassword('');
    setShowDPassword(false);
    setDError(null);
    setDepartmentModal({ open: true });
  };

  const openEditDepartment = (dept: Department) => {
    setDCode(dept.code);
    setDName(dept.name);
    setDFaculty(dept.faculty);
    setDPassword('');
    setShowDPassword(false);
    setDError(null);
    setDepartmentModal({ open: true, editing: dept });
  };
  const openAddTeacher = () => {
    const defaultDept =
      scopedDeptIds?.[0] ||
      adminDepartmentId ||
      (deptFilter !== 'all' ? deptFilter : visibleDepartments[0]?.id || 'dept-cs');
    const deptCode = deptMap.get(defaultDept)?.code || 'FAC';
    const nextNum = String(teachers.filter((t) => t.departmentId === defaultDept).length + 1).padStart(2, '0');
    setTName('');
    setTEmail('');
    setTQualification('MS / MPhil');
    setTCode(`TCH-${deptCode}-${nextNum}`);
    setTDept(defaultDept);
    setTShift('Both');
    setTMax(4);
    setTMaxWeek(16);
    setTMaxCreditHours(12);
    setTUnavailableDays([]);
    setTUnavailableSlots([]);
    setTPreferredDays([]);
    setTPreferredSlots([]);
    setTPreferredSubjects([]);
    setTChoice1('');
    setTChoice2('');
    setTChoice3('');
    setTCustomSubjectInput('');
    setTShowAllDeptSubjects(false);
    setTPreferenceNotes('');
    setTeacherModal({ open: true });
  };

  const openEditTeacher = (t: Teacher) => {
    setTName(t.name);
    setTEmail(t.email || '');
    setTQualification(t.qualification || 'MS / MPhil');
    setTCode(t.employeeCode);
    setTDept(t.departmentId);
    setTShift(t.shift);
    setTMax(t.maxLecturesPerDay);
    setTMaxWeek(t.maxLecturesPerWeek ?? (t.shift === 'Both' ? 16 : 12));
    setTMaxCreditHours(t.maxCreditHoursPerSemester ?? t.maxLecturesPerWeek ?? 12);
    setTUnavailableDays([...(t.unavailableDays ?? [])]);
    setTUnavailableSlots([...(t.unavailableSlots ?? [])]);
    setTPreferredDays([...(t.preferredDays ?? [])]);
    setTPreferredSlots([...(t.preferredSlots ?? [])]);
    const savedChoices =
      t.preferredSubjectChoices && t.preferredSubjectChoices.length > 0
        ? t.preferredSubjectChoices
        : (t.preferredSubjects ?? []).slice(0, 3);
    setTChoice1(savedChoices[0] || '');
    setTChoice2(savedChoices[1] || '');
    setTChoice3(savedChoices[2] || '');
    const choiceSet = new Set(savedChoices.map((s) => s.toLowerCase()));
    setTPreferredSubjects(
      (t.preferredSubjects ?? []).filter((s) => !choiceSet.has(s.toLowerCase()))
    );
    setTCustomSubjectInput('');
    setTShowAllDeptSubjects(false);
    setTPreferenceNotes(t.preferenceNotes || '');
    setTeacherModal({ open: true, editing: t });
  };

  const openAddClass = () => {
    const defaultDept =
      scopedDeptIds?.[0] ||
      adminDepartmentId ||
      (deptFilter !== 'all' ? deptFilter : visibleDepartments[0]?.id || 'dept-cs');
    const deptCode = deptMap.get(defaultDept)?.code || 'BS';
    const nextShift: ShiftType = shiftFilter === 'Evening' ? 'Evening' : 'Morning';
    setCDept(defaultDept);
    setCProgram(`BS ${deptCode}`);
    setCName(`BS ${deptCode} 1st Semester`);
    setCSem(1);
    setCShift(nextShift);
    setCInitSections('A, B');
    setCError(null);
    setClassModal({ open: true });
  };

  const openEditClass = (cls: AcademicClass) => {
    setCDept(cls.departmentId);
    setCProgram(cls.program);
    setCName(cls.name);
    setCSem(cls.semester);
    setCShift(cls.shift);
    setCInitSections('');
    setCError(null);
    setClassModal({ open: true, editing: cls });
  };

  const openAddSection = (cls: AcademicClass) => {
    const existing = sections.filter((s) => s.classId === cls.id).map((s) => s.name);
    const nextLetter =
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].find((ch) => !existing.includes(ch)) ||
      `S${existing.length + 1}`;
    setSecName(nextLetter);
    setSecSeats(45);
    setSecError(null);
    setSectionModal({ open: true, classId: cls.id });
  };

  const openEditSection = (sec: ClassSection) => {
    setSecName(sec.name);
    setSecSeats(sec.enrolledStudents);
    setSecError(null);
    setSectionModal({ open: true, classId: sec.classId, editing: sec });
  };

  const openAddSubject = (preset?: {
    departmentId?: string;
    classId?: string;
    sectionId?: string;
    semester?: number;
    section?: string;
    shift?: ShiftType;
    enrolledStudents?: number;
  }) => {
    const defaultDept =
      preset?.departmentId ||
      scopedDeptIds?.[0] ||
      adminDepartmentId ||
      (deptFilter !== 'all' ? deptFilter : visibleDepartments[0]?.id || 'dept-cs');
    const defaultShift: ShiftType =
      preset?.shift || (shiftFilter === 'Evening' ? 'Evening' : 'Morning');
    const eligibleTeacher =
      teachers.find(
        (t) => t.departmentId === defaultDept && (t.shift === 'Both' || t.shift === defaultShift)
      ) || teachers.find((t) => t.departmentId === defaultDept);
    const deptCode = deptMap.get(defaultDept)?.code || 'SUB';
    const matchingClass =
      (preset?.classId ? classes.find((c) => c.id === preset.classId) : undefined) ||
      classes.find(
        (c) =>
          c.departmentId === defaultDept &&
          c.semester === (preset?.semester ?? 1) &&
          c.shift === defaultShift
      );
    setSCode(`${deptCode}-${Math.floor(100 + Math.random() * 800)}${defaultShift === 'Evening' ? 'E' : ''}`);
    setSName('');
    setSDept(defaultDept);
    setSParentDept(defaultDept);
    setSAssignedDepts([defaultDept]);
    setSClassId(matchingClass?.id || '');
    setSSectionId(preset?.sectionId || '');
    setSSem(preset?.semester ?? matchingClass?.semester ?? 1);
    setSSection(preset?.section || 'A');
    setSStudents(preset?.enrolledStudents ?? (state.maxSectionCapacity ?? 40));
    setSShift(defaultShift);
    setSCategory('Core');
    setSHecFormat('3+0');
    setSFormatMode('theory');
    setSTheoryHours(3);
    setSLabHours(0);
    setSIsLab(false);
    setSLabType('Lab');
    setSReqEquip('');
    setSLectures(3);
    setSTeacherId(eligibleTeacher?.id || '');
    setSTeacherDeptFilter('all');
    setSTeacherSearch('');
    setSError(null);
    setSSaving(false);
    setSubjectModal({ open: true });
  };

  const openEditSubject = (s: Subject) => {
    const totalHrs = s.lecturesPerWeek || 3;
    const labHrs = s.isLab ? Math.max(1, Math.min(totalHrs, s.labHoursPerWeek ?? totalHrs)) : 0;
    const theoryHrs = Math.max(0, totalHrs - labHrs);
    const derivedFormat = s.hecCreditFormat || `${theoryHrs}+${labHrs}`;
    const mode: 'theory' | 'lab' | 'mixed' = !s.isLab
      ? 'theory'
      : labHrs < totalHrs
      ? 'mixed'
      : 'lab';
    setSCode(s.code);
    setSName(s.name);
    setSDept(s.departmentId);
    setSParentDept(s.parentDepartmentId || s.departmentId);
    setSAssignedDepts(
      s.assignedDepartmentIds && s.assignedDepartmentIds.length > 0
        ? Array.from(new Set([s.departmentId, ...s.assignedDepartmentIds]))
        : [s.departmentId]
    );
    setSClassId(s.classId || '');
    setSSectionId(s.sectionId || '');
    setSSem(s.semester);
    setSSection(s.section || 'A');
    setSStudents(s.enrolledStudents ?? (s.isLab ? 32 : 40));
    setSShift(s.shift);
    setSCategory(s.subjectCategory || 'Core');
    setSHecFormat(derivedFormat);
    setSFormatMode(mode);
    setSTheoryHours(Math.max(1, theoryHrs));
    setSLabHours(Math.max(1, labHrs));
    setSIsLab(s.isLab);
    setSLabType(s.preferredLabType || 'Lab');
    setSReqEquip(s.requiredEquipment || '');
    setSLectures(totalHrs);
    setSTeacherId(s.teacherId || '');
    setSTeacherDeptFilter('all');
    setSTeacherSearch('');
    setSError(null);
    setSSaving(false);
    setSubjectModal({ open: true, editing: s });
  };

  const openLinkSubjectModal = (preset?: {
    targetDepartmentId?: string;
    classId?: string;
    sectionId?: string;
    semester?: number;
    section?: string;
    shift?: ShiftType;
  }) => {
    const targetDept =
      preset?.targetDepartmentId ||
      (deptFilter !== 'all' ? deptFilter : visibleDepartments[0]?.id || departments[0]?.id || 'dept-it');
    const firstExternal =
      subjects.find((s) => s.departmentId !== targetDept || s.parentDepartmentId !== targetDept) ||
      subjects[0];
    setLinkSearch('');
    setLinkSourceId(firstExternal?.id || '');
    setLinkTargetDept(targetDept);
    setLinkClassId(preset?.classId || '');
    setLinkSectionId(preset?.sectionId || '');
    setLinkSem(preset?.semester ?? 1);
    setLinkShift(preset?.shift ?? 'Morning');
    setLinkSection(preset?.section || 'A');
    setLinkTeacherId(firstExternal?.teacherId || '');
    setLinkTeacherDeptFilter('all');
    setLinkTeacherSearch('');
    setLinkError(null);
    setLinkSaving(false);
    setLinkModalOpen(true);
  };

  const handleSaveLinkedSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onLinkCrossDepartmentSubject || !linkSourceId) {
      setLinkError('Please select a source subject to link.');
      return;
    }
    setLinkError(null);
    setLinkSaving(true);
    const res = await onLinkCrossDepartmentSubject({
      sourceSubjectId: linkSourceId,
      targetDepartmentId: linkTargetDept,
      semester: linkSem,
      shift: linkShift,
      section: linkSection,
      classId: linkClassId || undefined,
      sectionId: linkSectionId || undefined,
      teacherId: linkTeacherId === '' ? '__TBA__' : linkTeacherId,
    });
    setLinkSaving(false);
    if (!res.ok) {
      setLinkError(res.error || 'Could not link course into target department.');
      return;
    }
    setLinkModalOpen(false);
  };

  const openAddRoom = () => {
    setRCode(`LH-${100 + rooms.length + 1}`);
    setRName(`Lecture Hall ${100 + rooms.length + 1}`);
    setRType('Lecture Hall');
    setRCapacity(65);
    setRBuilding('Computer Science / IT Block');
    setRFloor('Ground Floor');
    setRDepartmentId(isSuperAdmin ? '' : scopedDeptIds?.[0] || '');
    setREquipmentText('HD Projector, Whiteboard, Audio System');
    setRUnavailableDays([]);
    setROperational(true);
    setRoomModal({ open: true });
  };

  const openEditRoom = (r: Room) => {
    setRCode(r.code);
    setRName(r.name);
    setRType(r.type);
    setRCapacity(r.capacity);
    setRBuilding(inferDefaultRoomBlock(r));
    setRFloor(inferDefaultRoomFloor(r));
    setRDepartmentId(r.departmentId || '');
    setREquipmentText((r.equipment ?? []).join(', '));
    setRUnavailableDays([...(r.unavailableDays ?? [])]);
    setROperational(r.isOperational !== false);
    setRoomModal({ open: true, editing: r });
  };

  const toggleDayInList = (day: DayOfWeek, list: DayOfWeek[], setter: (next: DayOfWeek[]) => void) => {
    if (list.includes(day)) {
      setter(list.filter((d) => d !== day));
    } else {
      setter([...list, day]);
    }
  };

  const toggleSlotInList = (slotIdx: number, list: number[], setter: (next: number[]) => void) => {
    if (list.includes(slotIdx)) {
      setter(list.filter((s) => s !== slotIdx));
    } else {
      setter([...list, slotIdx].sort((a, b) => a - b));
    }
  };

  const handleSaveTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim() || !tCode.trim()) return;
    const validShiftSlots = effectiveSlots.filter(
      (slot) => tShift === 'Both' || slot.shift === tShift
    ).map((slot) => slot.index);
    const orderedChoices = Array.from(
      new Set([tChoice1.trim(), tChoice2.trim(), tChoice3.trim()].filter(Boolean))
    );
    const pendingCustomSubject = tCustomSubjectInput.trim();
    const finalPreferredSubjects = Array.from(
      new Set([
        ...orderedChoices,
        ...tPreferredSubjects,
        ...(pendingCustomSubject ? [pendingCustomSubject] : []),
      ])
    );
    const payload: Omit<Teacher, 'id'> = {
      name: tName.trim(),
      email: tEmail.trim() || undefined,
      qualification: tQualification.trim() || 'MS / MPhil',
      employeeCode: tCode.trim(),
      departmentId: tDept,
      shift: tShift,
      maxLecturesPerDay: Math.max(1, Math.min(8, Number(tMax) || 3)),
      maxLecturesPerWeek: Math.max(2, Math.min(30, Number(tMaxWeek) || 12)),
      maxCreditHoursPerSemester: Math.max(3, Math.min(24, Number(tMaxCreditHours) || 12)),
      unavailableDays: tUnavailableDays,
      unavailableSlots: tUnavailableSlots.filter((idx) => validShiftSlots.includes(idx)),
      preferredDays: tPreferredDays.filter((d) => !tUnavailableDays.includes(d)),
      preferredSlots: tPreferredSlots.filter(
        (idx) => validShiftSlots.includes(idx) && !tUnavailableSlots.includes(idx)
      ),
      preferredSubjects: finalPreferredSubjects,
      preferredSubjectChoices: orderedChoices,
      preferenceNotes: tPreferenceNotes.trim() || undefined,
    };

    if (teacherModal.editing) {
      onUpdateTeacher({ ...teacherModal.editing, ...payload });
    } else {
      onAddTeacher(payload);
    }
    setTeacherModal({ open: false });
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cProgram.trim()) {
      setCError('Program and Class Name are required.');
      return;
    }
    setCError(null);
    setCSaving(true);
    if (classModal.editing) {
      if (!onUpdateClass) {
        setCSaving(false);
        return;
      }
      const res = await onUpdateClass({
        id: classModal.editing.id,
        name: cName.trim(),
        program: cProgram.trim(),
        semester: Math.max(1, Math.min(12, Number(cSem) || 1)),
        shift: cShift,
      });
      setCSaving(false);
      if (!res.ok) {
        setCError(res.error || 'Could not update class.');
        return;
      }
      setClassModal({ open: false });
    } else {
      if (!onAddClass) {
        setCSaving(false);
        return;
      }
      const initialSections = cInitSections
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const res = await onAddClass({
        departmentId: cDept,
        name: cName.trim(),
        program: cProgram.trim(),
        semester: Math.max(1, Math.min(12, Number(cSem) || 1)),
        shift: cShift,
        initialSections: initialSections.length > 0 ? initialSections : ['A'],
      });
      setCSaving(false);
      if (!res.ok) {
        setCError(res.error || 'Could not create class.');
        return;
      }
      setClassModal({ open: false });
    }
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = secName.trim().toUpperCase();
    if (!cleanName) {
      setSecError('Section name is required (e.g. A, B, C).');
      return;
    }
    setSecError(null);
    setSecSaving(true);
    if (sectionModal.editing) {
      if (!onUpdateSection) {
        setSecSaving(false);
        return;
      }
      const res = await onUpdateSection({
        id: sectionModal.editing.id,
        name: cleanName,
        enrolledStudents: Math.max(5, Math.min(250, Number(secSeats) || 45)),
      });
      setSecSaving(false);
      if (!res.ok) {
        setSecError(res.error || 'Could not update section.');
        return;
      }
      setSectionModal({ open: false });
    } else if (sectionModal.classId) {
      if (!onAddSection) {
        setSecSaving(false);
        return;
      }
      const res = await onAddSection({
        classId: sectionModal.classId,
        name: cleanName,
        enrolledStudents: Math.max(5, Math.min(250, Number(secSeats) || 45)),
      });
      setSecSaving(false);
      if (!res.ok) {
        setSecError(res.error || 'Could not create section.');
        return;
      }
      setSectionModal({ open: false });
    } else {
      setSecSaving(false);
    }
  };

  const handleAddStudentToSection = async (e: React.FormEvent, sec: ClassSection) => {
    e.preventDefault();
    if (!onUpdateSection) return;
    const roll = stuRollInput.trim();
    const fullName = stuNameInput.trim();
    if (!roll || !fullName) return;
    const existing = sec.students ?? [];
    if (existing.some((st) => st.rollNumber.toLowerCase() === roll.toLowerCase())) return;
    setStuSaving(true);
    const newStudent: SectionStudent = {
      id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rollNumber: roll,
      name: fullName,
    };
    const nextStudents: SectionStudent[] = [...existing, newStudent];
    const res = await onUpdateSection({
      id: sec.id,
      students: nextStudents,
      enrolledStudents: Math.max(sec.enrolledStudents, nextStudents.length),
    });
    setStuSaving(false);
    if (res.ok) {
      setStuRollInput('');
      setStuNameInput('');
    }
  };

  const handleRemoveStudentFromSection = async (sec: ClassSection, rollNumber: string) => {
    if (!onUpdateSection) return;
    const nextStudents = (sec.students ?? []).filter((st) => st.rollNumber !== rollNumber);
    await onUpdateSection({ id: sec.id, students: nextStudents });
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim() || !sCode.trim()) {
      setSError('Subject code and title are required.');
      return;
    }

    const isLab = sFormatMode !== 'theory';
    let totalLectures = Math.max(1, Math.min(6, Number(sLectures) || 3));
    let labHoursPerWeek: number | undefined = undefined;

    if (sFormatMode === 'mixed') {
      const theoryHrs = Math.max(1, Number(sTheoryHours) || 1);
      const labHrs = Math.max(1, Number(sLabHours) || 1);
      if (theoryHrs + labHrs > 6) {
        setSError('Combined Theory + Lab sessions per week cannot exceed 6.');
        return;
      }
      totalLectures = theoryHrs + labHrs;
      labHoursPerWeek = labHrs;
    } else if (sFormatMode === 'lab') {
      labHoursPerWeek = totalLectures;
    }

    setSError(null);
    setSSaving(true);
    const cleanSection = sSection.trim().toUpperCase() || 'A';
    const resolvedSectionId =
      sSectionId ||
      (sClassId
        ? sections.find((sec) => sec.classId === sClassId && sec.name === cleanSection)?.id
        : undefined);
    const derivedLabCr = isLab ? (labHoursPerWeek ?? totalLectures) : 0;
    const derivedTheoryCr = Math.max(0, totalLectures - derivedLabCr);
    const hecFormatStr =
      sHecFormat !== 'custom' && /^\d+\+\d+$/.test(sHecFormat)
        ? sHecFormat
        : `${derivedTheoryCr}+${derivedLabCr}`;
    const [hecT, hecL] = hecFormatStr.split('+').map((v) => Math.max(0, Number(v) || 0));
    const payload: Omit<Subject, 'id'> = {
      code: sCode.trim(),
      name: sName.trim(),
      departmentId: sDept,
      parentDepartmentId: sParentDept || sDept,
      assignedDepartmentIds: Array.from(new Set([sDept, ...sAssignedDepts])),
      classId: sClassId || undefined,
      sectionId: resolvedSectionId || undefined,
      semester: Number(sSem),
      section: cleanSection,
      enrolledStudents: Math.max(5, Math.min(250, Number(sStudents) || 40)),
      shift: sShift,
      subjectCategory: sCategory,
      isLab,
      labHoursPerWeek,
      preferredLabType: isLab ? sLabType : undefined,
      requiredEquipment: isLab && sReqEquip.trim() ? sReqEquip.trim() : undefined,
      lecturesPerWeek: totalLectures,
      hecCreditFormat: hecFormatStr,
      theoryCredits: hecT,
      labCredits: hecL,
      creditHours: Math.max(1, hecT + hecL),
      teacherId: sTeacherId.trim(),
    };

    const res = subjectModal.editing
      ? await onUpdateSubject({ ...subjectModal.editing, ...payload })
      : await onAddSubject(payload);
    setSSaving(false);
    if (res && !res.ok) {
      setSError(res.error || 'Could not save subject.');
      return;
    }
    setSubjectModal({ open: false });
  };

  const handleSaveRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rCode.trim() || !rName.trim()) return;
    const equipmentList = rEquipmentText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const resolvedDeptId = isSuperAdmin
      ? rDepartmentId || null
      : rDepartmentId && scopedDeptIds?.includes(rDepartmentId)
      ? rDepartmentId
      : scopedDeptIds?.[0] || null;

    const payload: Omit<Room, 'id'> = {
      code: rCode.trim(),
      name: rName.trim(),
      type: rType,
      capacity: Math.max(10, Number(rCapacity) || 40),
      building: rBuilding.trim() || 'Main Academic Block',
      floor: rFloor.trim() || 'Ground Floor',
      departmentId: resolvedDeptId,
      equipment: equipmentList,
      unavailableDays: rUnavailableDays,
      isOperational: rOperational,
    };
    if (roomModal.editing) {
      onUpdateRoom({ ...roomModal.editing, ...payload });
    } else {
      onAddRoom(payload);
    }
    setRoomModal({ open: false });
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = dCode.trim().toUpperCase();
    const cleanName = dName.trim();

    if (!departmentModal.editing) {
      if (!/^[A-Z0-9]{2,8}$/.test(cleanCode)) {
        setDError('Department code must be 2–8 letters or numbers (e.g. BBA, AI, SE, CHEM).');
        return;
      }
      if (cleanName.length < 2 || cleanName.length > 60) {
        setDError('Department name must be between 2 and 60 characters.');
        return;
      }
      if (dPassword.trim().length < 4) {
        setDError('Initial admin password must be at least 4 characters.');
        return;
      }
      setDSaving(true);
      setDError(null);
      const res = await onAddDepartment({
        code: cleanCode,
        name: cleanName,
        faculty: dFaculty,
        adminPassword: dPassword.trim(),
      });
      setDSaving(false);
      if (!res.ok) {
        setDError(res.error || 'Could not create department.');
        return;
      }
      setDeptCreatedBanner({ name: cleanName, code: cleanCode, isEdit: false });
      setEntityTab('departments');
      setDepartmentModal({ open: false });
    } else {
      if (cleanName.length < 2 || cleanName.length > 60) {
        setDError('Department name must be between 2 and 60 characters.');
        return;
      }
      setDSaving(true);
      setDError(null);
      const res = await onUpdateDepartment({
        id: departmentModal.editing.id,
        name: cleanName,
        faculty: dFaculty,
      });
      setDSaving(false);
      if (!res.ok) {
        setDError(res.error || 'Could not update department.');
        return;
      }
      setDeptCreatedBanner({
        name: cleanName,
        code: departmentModal.editing.code,
        isEdit: true,
      });
      setDepartmentModal({ open: false });
    }
  };

  const openSettingsModal = () => {
    const brand = getBrandTheme(state);
    setUName(brand.name);
    setUShortName(brand.shortName);
    setUTagline(brand.tagline);
    setULogoUrl(brand.logoDataUrl);
    setUPrimaryColor(brand.primaryColor);
    setUAccentColor(brand.accentColor);
    setUTerm(state.academicTerm || 'Fall 2026');
    setUSemesters(state.semestersCount || 8);
    setUMaxCapacity(state.maxSectionCapacity ?? state.shiftConfig?.maxSectionCapacity ?? 40);
    setUSemStart(state.semesterStartDate || '2026-09-07');
    setUSemEnd(state.semesterEndDate || '2027-01-15');
    setUSaasTier(state.saasPlan?.planTier || 'Pro');
    setUSaasStatus(state.saasPlan?.status || 'Active');
    setUError(null);
    setSettingsModalOpen(true);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUError(null);
    setULogoBusy(true);
    try {
      const processed = await processLogoImageFile(file);
      setULogoUrl(processed);
    } catch (err) {
      setUError(err instanceof Error ? err.message : 'Unable to process logo file.');
    } finally {
      setULogoBusy(false);
      e.target.value = '';
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setUError(null);
    setUSaving(true);
    const cleanedName = uName.trim();
    const cleanedShort = (uShortName.trim() || deriveShortName(cleanedName)).slice(0, 8);
    const tierLimits =
      uSaasTier === 'Enterprise'
        ? { maxCampuses: 25, maxDepartments: 60, maxStudents: 25000 }
        : uSaasTier === 'Pro'
        ? { maxCampuses: 6, maxDepartments: 20, maxStudents: 6000 }
        : { maxCampuses: 2, maxDepartments: 6, maxStudents: 1500 };

    const nextSaasPlan: SaasPlanConfig = {
      planTier: uSaasTier,
      status: uSaasStatus,
      institutionCode: cleanedShort || 'CG',
      maxCampuses: tierLimits.maxCampuses,
      maxDepartments: tierLimits.maxDepartments,
      maxStudents: tierLimits.maxStudents,
      renewalDate: state.saasPlan?.renewalDate || '2027-06-30',
    };

    const res = await onUpdateUniversitySettings({
      universityName: cleanedName,
      universityShortName: cleanedShort,
      universityTagline: uTagline.trim() || 'University Academic Scheduling ERP',
      logoDataUrl: uLogoUrl.trim(),
      brandPrimaryColor: uPrimaryColor,
      brandAccentColor: uAccentColor,
      academicTerm: uTerm.trim(),
      semestersCount: Number(uSemesters) || 8,
      maxSectionCapacity: Math.max(15, Math.min(150, Number(uMaxCapacity) || 40)),
      semesterStartDate: uSemStart,
      semesterEndDate: uSemEnd,
      saasPlan: nextSaasPlan,
    });
    setUSaving(false);
    if (!res.ok) {
      setUError(res.error || 'Could not update university settings.');
      return;
    }
    setSettingsSavedBanner(
      `Updated branding, semester window & SaaS ${uSaasTier} rules (${cleanedName} · Max ${uMaxCapacity}/section).`
    );
    setSettingsModalOpen(false);
    window.setTimeout(() => setSettingsSavedBanner(null), 5000);
  };

  const openAddCampus = () => {
    setCamCode('');
    setCamName('');
    setCamCity('');
    setCamAddress('');
    setCamError(null);
    setCampusModal({ open: true });
  };

  const openEditCampus = (cam: Campus) => {
    setCamCode(cam.code);
    setCamName(cam.name);
    setCamCity(cam.city);
    setCamAddress(cam.address || '');
    setCamError(null);
    setCampusModal({ open: true, editing: cam });
  };

  const handleSaveCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveCampus) return;
    setCamError(null);
    setCamSaving(true);
    const res = await onSaveCampus({
      id: campusModal.editing?.id,
      code: camCode.trim().toUpperCase(),
      name: camName.trim(),
      city: camCity.trim() || 'Main City',
      address: camAddress.trim() || undefined,
      isActive: true,
    });
    setCamSaving(false);
    if (!res.ok) {
      setCamError(res.error || 'Could not save campus.');
      return;
    }
    setCampusModal({ open: false });
    setSettingsSavedBanner(`Campus "${camName.trim()}" (${camCode.trim().toUpperCase()}) saved.`);
    window.setTimeout(() => setSettingsSavedBanner(null), 4000);
  };

  const openShiftModal = () => {
    const cfg = state.shiftConfig || DEFAULT_SHIFT_CONFIG;
    setSMorningStart(cfg.morningStart);
    setSMorningEnd(cfg.morningEnd);
    setSEveningStart(cfg.eveningStart);
    setSEveningEnd(cfg.eveningEnd);
    setSLectureDur(cfg.lectureDurationMinutes || 50);
    setSBreakMin(cfg.breakMinutes || 0);
    setSMaxCapacity(cfg.maxSectionCapacity ?? state.maxSectionCapacity ?? 40);
    setSRegenerateOnSave(true);
    setSShiftError(null);
    setShiftModalOpen(true);
  };

  const previewShiftSlots = useMemo(
    () =>
      computeDynamicTimeSlots({
        morningStart: sMorningStart,
        morningEnd: sMorningEnd,
        eveningStart: sEveningStart,
        eveningEnd: sEveningEnd,
        lectureDurationMinutes: sLectureDur,
        breakMinutes: sBreakMin,
      }),
    [sMorningStart, sMorningEnd, sEveningStart, sEveningEnd, sLectureDur, sBreakMin]
  );

  const handleSaveShiftSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateShiftSettings) return;
    if (previewShiftSlots.length < 2) {
      setSShiftError('Configured shift windows must fit at least 2 lectures.');
      return;
    }
    setSShiftError(null);
    setSSavingShifts(true);
    const res = await onUpdateShiftSettings(
      {
        morningStart: sMorningStart,
        morningEnd: sMorningEnd,
        eveningStart: sEveningStart,
        eveningEnd: sEveningEnd,
        lectureDurationMinutes: Math.max(20, Math.min(180, Number(sLectureDur) || 50)),
        breakMinutes: Math.max(0, Math.min(30, Number(sBreakMin) || 0)),
        maxSectionCapacity: Math.max(15, Math.min(150, Number(sMaxCapacity) || 40)),
      },
      sRegenerateOnSave
    );
    setSSavingShifts(false);
    if (!res.ok) {
      setSShiftError(res.error || 'Could not update university shift schedule.');
      return;
    }
    setSettingsSavedBanner(
      `Shift timings & section limit updated (${sLectureDur}m/lecture · ${sMaxCapacity} max/section · ${previewShiftSlots.length} daily slots)${
        sRegenerateOnSave ? ' and conflict-free timetable regenerated' : ''
      }.`
    );
    setShiftModalOpen(false);
    window.setTimeout(() => setSettingsSavedBanner(null), 5000);
  };

  const openBulkCsvModal = (kind: 'teachers' | 'subjects') => {
    setCsvError(null);
    setCsvText('');
    setBulkModal(kind);
  };

  const handleDownloadSampleCsv = (kind: 'teachers' | 'subjects') => {
    const sampleDept = deptMap.get(adminDepartmentId || '')?.code || departments[0]?.code || 'CS';
    const sample =
      kind === 'teachers'
        ? [
            'employeeCode,name,email,qualification,department,shift,maxLecturesPerDay,maxLecturesPerWeek',
            `TCH-${sampleDept}-91,Dr. Ayesha Tariq,ayesha.tariq@campusgrid.edu,PhD Computer Science,${sampleDept},Morning,3,12`,
            `TCH-${sampleDept}-92,Prof. Bilal Mahmood,bilal.mahmood@campusgrid.edu,MS Software Engineering,${sampleDept},Both,4,16`,
          ].join('\n')
        : [
            'code,name,department,category,semester,section,shift,enrolledStudents,lecturesPerWeek,isLab,labHoursPerWeek,teacher',
            `GEN-101,Fahm-e-Quran,${sampleDept},General Education,1,A,Morning,48,2,false,0,TBA`,
            `MTH-204,Probability & Statistics,${sampleDept},Math & Science,3,A,Morning,45,3,true,1,Prof. Bilal Mahmood`,
            `${sampleDept}-311L,Applied Lab,${sampleDept},Core,5,A,Morning,32,2,true,2,Dr. Ayesha Tariq`,
          ].join('\n');

    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = kind === 'teachers' ? 'Teachers_Sample.csv' : 'Subjects_Sample.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
      setCsvError(null);
    };
    reader.readAsText(file);
  };

  const parsedCsvPreviewCount = useMemo(() => {
    if (!bulkModal || !csvText.trim()) return 0;
    const objs = parseCsvObjects(csvText);
    if (bulkModal === 'teachers') {
      return objs.filter((r) => Boolean(r.name || r.teachername || r.fullname)).length;
    }
    return objs.filter((r) => Boolean((r.code || r.subjectcode) && (r.name || r.title || r.subjectname))).length;
  }, [bulkModal, csvText]);

  const handleConfirmBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkModal) return;
    setCsvError(null);
    const objs = parseCsvObjects(csvText);
    if (objs.length === 0) {
      setCsvError('Paste CSV text or upload a .csv file with a header row and at least 1 data row.');
      return;
    }

    setCsvImporting(true);
    if (bulkModal === 'teachers') {
      const rows = objs
        .map((r) => ({
          employeeCode: r.employeecode || r.code || r.id || undefined,
          name: (r.name || r.teachername || r.fullname || '').trim(),
          email: (r.email || r.emailaddress || '').trim() || undefined,
          qualification: (r.qualification || r.degree || '').trim() || undefined,
          department: (r.department || r.dept || '').trim() || undefined,
          shift: (r.shift || r.teachingshift || '').trim() || 'Morning',
          maxLecturesPerDay: Number(r.maxlecturesperday || r.maxday) || undefined,
          maxLecturesPerWeek: Number(r.maxlecturesperweek || r.maxweek) || undefined,
        }))
        .filter((r) => Boolean(r.name));

      const res = await onBulkImportTeachers(rows);
      setCsvImporting(false);
      if (!res.ok) {
        setCsvError(res.error || 'Bulk teacher import failed.');
        return;
      }
      setBulkBanner(`Imported ${res.importedCount ?? rows.length} teacher(s) from CSV into server database.`);
      setBulkModal(null);
      window.setTimeout(() => setBulkBanner(null), 5000);
    } else {
      const rows = objs
        .map((r) => {
          const isLabRaw = (r.islab || r.lab || '').toLowerCase();
          const parsedLabHrs = Number(r.labhoursperweek || r.labhours || '');
          const isLabFlag =
            isLabRaw === 'true' ||
            isLabRaw === '1' ||
            isLabRaw === 'yes' ||
            (!Number.isNaN(parsedLabHrs) && parsedLabHrs > 0);
          return {
            code: (r.code || r.subjectcode || '').trim(),
            name: (r.name || r.title || r.subjectname || '').trim(),
            department: (r.department || r.dept || '').trim() || undefined,
            subjectCategory: ((r.category || r.subjectcategory || '').trim() || undefined) as
              | SubjectCategory
              | undefined,
            semester: Number(r.semester || r.sem) || 1,
            section: (r.section || 'A').trim(),
            shift: (r.shift || 'Morning').trim(),
            enrolledStudents: Number(r.enrolledstudents || r.students) || undefined,
            lecturesPerWeek: Number(r.lecturesperweek || r.lectures) || 3,
            isLab: isLabFlag,
            labHoursPerWeek:
              !Number.isNaN(parsedLabHrs) && parsedLabHrs > 0 ? parsedLabHrs : undefined,
            teacherNameOrCode: (r.teacher || r.teachernameorcode || r.instructor || '').trim() || undefined,
          };
        })
        .filter((r) => Boolean(r.code && r.name));

      const res = await onBulkImportSubjects(rows);
      setCsvImporting(false);
      if (!res.ok) {
        setCsvError(res.error || 'Bulk subject import failed.');
        return;
      }
      setBulkBanner(`Imported ${res.importedCount ?? rows.length} subject(s) from CSV into server database.`);
      setBulkModal(null);
      window.setTimeout(() => setBulkBanner(null), 5000);
    }
  };

  const filteredTeachersForSubjectModal = useMemo(() => {
    const q = sTeacherSearch.trim().toLowerCase();
    return teachers.filter((t) => {
      if (sTeacherDeptFilter !== 'all' && t.departmentId !== sTeacherDeptFilter) {
        return false;
      }
      if (!q) return true;
      const dCode = deptMap.get(t.departmentId)?.code.toLowerCase() ?? '';
      const dName = deptMap.get(t.departmentId)?.name.toLowerCase() ?? '';
      return (
        t.name.toLowerCase().includes(q) ||
        t.employeeCode.toLowerCase().includes(q) ||
        (t.qualification?.toLowerCase().includes(q) ?? false) ||
        dCode.includes(q) ||
        dName.includes(q)
      );
    });
  }, [teachers, sTeacherDeptFilter, sTeacherSearch, deptMap]);

  const filteredTeachersForLinkModal = useMemo(() => {
    const q = linkTeacherSearch.trim().toLowerCase();
    return teachers.filter((t) => {
      if (linkTeacherDeptFilter !== 'all' && t.departmentId !== linkTeacherDeptFilter) {
        return false;
      }
      if (!q) return true;
      const dCode = deptMap.get(t.departmentId)?.code.toLowerCase() ?? '';
      const dName = deptMap.get(t.departmentId)?.name.toLowerCase() ?? '';
      return (
        t.name.toLowerCase().includes(q) ||
        t.employeeCode.toLowerCase().includes(q) ||
        (t.qualification?.toLowerCase().includes(q) ?? false) ||
        dCode.includes(q) ||
        dName.includes(q)
      );
    });
  }, [teachers, linkTeacherDeptFilter, linkTeacherSearch, deptMap]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
            {isSuperAdmin ? 'Manage University Academic Data' : 'Manage Department Academic Data'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isSuperAdmin
              ? `Super Admin access across all ${departments.length} departments (${state.academicTerm || 'Fall 2026'}).`
              : visibleDepartments.length === 1
              ? `Scoped Department Admin access for ${visibleDepartments[0].name} (${scopedTeachersList.length} faculty · ${scopedSubjectsList.length} subjects).`
              : `Configure teachers, subjects, cohorts, and department-owned labs across your ${visibleDepartments.length} assigned departments.`}
          </p>
        </div>

        {isSuperAdmin && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {onOpenImportDataset && (
              <button
                type="button"
                onClick={onOpenImportDataset}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-[#0F294A] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Import Data (JSON/CSV)
              </button>
            )}
            {onUpdateShiftSettings && (
              <button
                type="button"
                onClick={openShiftModal}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-3.5 py-2 text-xs font-extrabold text-[#0F294A] shadow-xs transition-colors hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                Shifts &amp; Timing ({currentShiftCfg.lectureDurationMinutes || 50}m)
              </button>
            )}

            <button
              type="button"
              onClick={openSettingsModal}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D97706]/40 bg-amber-50/70 px-3.5 py-2 text-xs font-extrabold text-[#0F294A] shadow-xs transition-colors hover:bg-amber-100/80 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
              Logo &amp; University Branding
            </button>

            <button
              type="button"
              onClick={openAddDepartment}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              Add Department
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#0F294A] shadow-xs transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                Reset Demo Data
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700">Restore default data?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoData();
                    setConfirmReset(false);
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {deptCreatedBanner && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <p className="font-extrabold">
                {deptCreatedBanner.isEdit
                  ? `Department updated: ${deptCreatedBanner.name} (${deptCreatedBanner.code})`
                  : `New department created: ${deptCreatedBanner.name} (${deptCreatedBanner.code})`}
              </p>
              <p className="mt-0.5 text-emerald-800">
                It is now live across Dashboard, Timetable filters, Teacher Registration Forms, and Admin Login (use Logout to sign into {deptCreatedBanner.code} directly).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDeptCreatedBanner(null)}
            aria-label="Dismiss department confirmation"
            className="self-end rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 sm:self-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {(settingsSavedBanner || bulkBanner) && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-bold text-[#0F294A]"
        >
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
            <span>{settingsSavedBanner || bulkBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSettingsSavedBanner(null);
              setBulkBanner(null);
            }}
            className="rounded-lg p-1 text-[#1D4ED8] hover:bg-blue-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Shareable Teacher Registration Form & Google Forms Link Bar */}
      {entityTab === 'teachers' && (
        <section className="rounded-2xl border border-[#CBD5E1] border-l-4 border-l-[#D97706] bg-white p-4 sm:p-5 shadow-md shadow-slate-900/5 space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                <h2 className="font-display text-sm font-extrabold text-[#0F294A] sm:text-base">
                  Shareable Teacher Registration Form Link (Auto-Sync to Teachers List)
                </h2>
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-extrabold text-[#1D4ED8] tabular-nums">
                  {teachers.length} Active · 100+ Capacity
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Share the CampusGrid Teacher Form link or attach your Google Form link below so faculty can submit their Name &amp; Qualification.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyFormLink}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
              >
                {copiedFormLink ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Form Link Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Form Link
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  handleShareUrl(
                    shareFormUrl,
                    'CampusGrid Teacher Registration Form',
                    () => {
                      setCopiedFormLink(true);
                      window.setTimeout(() => setCopiedFormLink(false), 2200);
                    }
                  )
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#1E40AF] cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                Share Link
              </button>

              <button
                type="button"
                onClick={() => onOpenTeacherForm?.(adminDepartmentId || 'all')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2 text-xs font-bold text-[#0F294A] transition-colors hover:bg-slate-100 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                Open Form
              </button>

              <button
                type="button"
                onClick={() => setShowWebhookHelper((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                {showWebhookHelper ? 'Hide Sync Script' : 'Google Form Sync Script'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#1D4ED8] overflow-x-auto">
            <span className="truncate select-all">{shareFormUrl}</span>
          </div>

          {/* Google Forms Direct Link Manager */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#4338CA]" aria-hidden="true" />
                <span className="text-xs font-extrabold text-[#0F294A]">
                  Google Forms Shareable Link
                </span>
              </div>
              <a
                href="https://docs.google.com/forms/u/0/create"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-indigo-50 transition-colors"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                Create New Google Form
              </a>
            </div>

            <form onSubmit={handleSaveGoogleFormUrl} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={googleFormInput}
                onChange={(e) => {
                  setGoogleFormInput(e.target.value);
                  setGoogleFormStatus(null);
                }}
                placeholder="Paste your Google Form link (e.g. https://docs.google.com/forms/d/e/.../viewform)"
                className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#4338CA] px-4 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#312E81] whitespace-nowrap cursor-pointer"
              >
                Save Google Form Link
              </button>
            </form>

            {googleFormStatus && (
              <p className="text-xs font-bold text-[#1D4ED8]">{googleFormStatus}</p>
            )}

            {savedGoogleFormUrl && (
              <div className="flex flex-col gap-2 rounded-xl border border-indigo-200 bg-white p-2.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="truncate font-mono text-xs text-[#4338CA] select-all px-1">
                  {savedGoogleFormUrl}
                </span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyGoogleFormLink}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0F294A] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1D4ED8] cursor-pointer"
                  >
                    {copiedGoogleFormLink ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        Copy Google Form
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleShareUrl(
                        savedGoogleFormUrl,
                        'Google Form — Teacher Registration',
                        () => {
                          setCopiedGoogleFormLink(true);
                          window.setTimeout(() => setCopiedGoogleFormLink(false), 2200);
                        }
                      )
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#4338CA] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#312E81] cursor-pointer"
                  >
                    <Share2 className="h-3 w-3" aria-hidden="true" />
                    Share
                  </button>
                  <a
                    href={savedGoogleFormUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-[#0F294A] hover:bg-slate-100"
                  >
                    <ExternalLink className="h-3 w-3 text-[#1D4ED8]" aria-hidden="true" />
                    Open
                  </a>
                </div>
              </div>
            )}
          </div>

          {showWebhookHelper && (
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-[#0F294A]">
                  Direct Teacher Onboarding Form Link ({shareFormUrl})
                </p>
                <button
                  type="button"
                  onClick={handleCopyScript}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F294A] px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  {copiedScript ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedScript ? 'Copied Note' : 'Copy Link Info'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg bg-[#0F172A] p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                {appsScriptSnippet}
              </pre>
            </div>
          )}
        </section>
      )}

      {/* Sub-Tabs & Toolbar */}
      <div className="rounded-2xl border border-[#CBD5E1] bg-white p-4 shadow-md shadow-slate-900/5 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Segmented Entity Tabs */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-[#F1F5F9] p-1 self-start overflow-x-auto max-w-full">
            {canManageSubjects && (
              <button
                type="button"
                onClick={() => {
                  setEntityTab('classes');
                  setSelectedClassId(null);
                  setSelectedSectionId(null);
                  setSearchQuery('');
                  setShiftFilter('all');
                  if (scopedDeptIds && scopedDeptIds.length === 1) {
                    setDeptFilter(scopedDeptIds[0]);
                  }
                }}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  entityTab === 'classes'
                    ? 'bg-[#0F294A] text-white font-extrabold shadow-xs'
                    : 'text-slate-600 hover:text-[#0F294A]'
                }`}
              >
                Classes &amp; Sections ({scopedClassesList.length})
              </button>
            )}
            {canManageTeachers && (
              <button
                type="button"
                onClick={() => {
                  setEntityTab('teachers');
                  setSearchQuery('');
                  setShiftFilter('all');
                  if (showAllUniversityFaculty && !isSuperAdmin) {
                    setDeptFilter('all');
                  } else if (scopedDeptIds && scopedDeptIds.length === 1) {
                    setDeptFilter(scopedDeptIds[0]);
                  }
                }}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  entityTab === 'teachers'
                    ? 'bg-[#0F294A] text-white font-extrabold shadow-xs'
                    : 'text-slate-600 hover:text-[#0F294A]'
                }`}
              >
                Teachers &amp; Workload ({scopedTeachersList.length})
              </button>
            )}
            {canManageSubjects && (
              <button
                type="button"
                onClick={() => {
                  setEntityTab('subjects');
                  setSearchQuery('');
                  setShiftFilter('all');
                  if (scopedDeptIds && scopedDeptIds.length === 1) {
                    setDeptFilter(scopedDeptIds[0]);
                  }
                }}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  entityTab === 'subjects'
                    ? 'bg-[#0F294A] text-white font-extrabold shadow-xs'
                    : 'text-slate-600 hover:text-[#0F294A]'
                }`}
              >
                Subjects &amp; Cohorts ({scopedSubjectsList.length})
              </button>
            )}
            {canManageRooms && (
              <button
                type="button"
                onClick={() => {
                  setEntityTab('rooms');
                  setSearchQuery('');
                  setShiftFilter('all');
                }}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  entityTab === 'rooms'
                    ? 'bg-[#0F294A] text-white font-extrabold shadow-xs'
                    : 'text-slate-600 hover:text-[#0F294A]'
                }`}
              >
                Rooms &amp; Labs ({scopedRoomsList.length})
              </button>
            )}
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setEntityTab('departments');
                  setSearchQuery('');
                  setShiftFilter('all');
                }}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  entityTab === 'departments'
                    ? 'bg-[#0F294A] text-white font-extrabold shadow-xs'
                    : 'text-slate-600 hover:text-[#0F294A]'
                }`}
              >
                Departments ({departments.length})
              </button>
            )}
          </div>

            {!(entityTab === 'classes' && activeClassObj) && (
              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="relative min-w-[200px]">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      entityTab === 'teachers'
                        ? 'Search name, ID, degree...'
                        : entityTab === 'departments'
                        ? 'Search code, name, faculty...'
                        : entityTab === 'classes'
                        ? 'Search class or program...'
                        : `Search ${entityTab}...`
                    }
                    aria-label={`Search ${entityTab}`}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                  />
                </div>

                {entityTab !== 'rooms' && entityTab !== 'departments' && (
                  <>
                    <select
                      value={deptFilter}
                      disabled={Boolean(
                        scopedDeptIds &&
                          scopedDeptIds.length === 1 &&
                          !(entityTab === 'teachers' && showAllUniversityFaculty && !isSuperAdmin)
                      )}
                      onChange={(e) => setDeptFilter(e.target.value)}
                      aria-label="Filter by department"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] disabled:bg-slate-100 disabled:opacity-80 focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                    >
                      {(!scopedDeptIds ||
                        scopedDeptIds.length > 1 ||
                        (entityTab === 'teachers' && showAllUniversityFaculty && !isSuperAdmin)) && (
                        <option value="all">
                          {entityTab === 'teachers' && showAllUniversityFaculty && !isSuperAdmin
                            ? 'All University Departments'
                            : scopedDeptIds
                            ? 'All Assigned Departments'
                            : 'All Departments'}
                        </option>
                      )}
                      {(entityTab === 'teachers' && showAllUniversityFaculty && !isSuperAdmin
                        ? departments
                        : visibleDepartments
                      ).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={shiftFilter}
                      onChange={(e) => setShiftFilter(e.target.value)}
                      aria-label="Filter by shift"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 focus:outline-none"
                    >
                      <option value="all">All Shifts</option>
                      <option value="Morning">Morning Shift</option>
                      <option value="Evening">Evening Shift</option>
                      {entityTab === 'teachers' && <option value="Both">Both Shifts</option>}
                    </select>

                    {entityTab === 'teachers' && !isSuperAdmin && (
                      <label className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F294A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showAllUniversityFaculty}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setShowAllUniversityFaculty(checked);
                            if (checked) {
                              setDeptFilter('all');
                            } else if (scopedDeptIds && scopedDeptIds.length === 1) {
                              setDeptFilter(scopedDeptIds[0]);
                            }
                          }}
                          className="accent-[#1D4ED8]"
                        />
                        Include Other Depts Faculty ({teachers.length})
                      </label>
                    )}
                  </>
                )}

                {(entityTab === 'teachers' || entityTab === 'subjects') && (
                  <button
                    type="button"
                    onClick={() => openBulkCsvModal(entityTab)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0F294A] shadow-xs transition-colors hover:border-[#1D4ED8] hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                    Bulk CSV Import
                  </button>
                )}

                {entityTab === 'subjects' && onLinkCrossDepartmentSubject && (
                  <button
                    type="button"
                    onClick={() => openLinkSubjectModal()}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-extrabold text-[#0F294A] shadow-xs transition-colors hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                    Link Course from Any Dept
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (entityTab === 'classes') openAddClass();
                    else if (entityTab === 'teachers') openAddTeacher();
                    else if (entityTab === 'subjects') openAddSubject();
                    else if (entityTab === 'rooms') openAddRoom();
                    else openAddDepartment();
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {entityTab === 'classes'
                    ? 'Add Class'
                    : entityTab === 'teachers'
                    ? 'Add Teacher'
                    : entityTab === 'subjects'
                    ? 'Add Subject'
                    : entityTab === 'rooms'
                    ? 'Add Room / Lab'
                    : 'Add Department'}
                </button>
              </div>
            )}
          </div>
        </div>

      {/* Classes & Sections Management */}
      {entityTab === 'classes' && (
        activeClassObj ? (
          <div className="space-y-5">
            {/* Level 2 Drill-down Header with prominent Back navigation */}
            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-md shadow-slate-900/5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClassId(null);
                      setSelectedSectionId(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-1.5 text-xs font-extrabold text-[#0F294A] hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Back to All Classes
                  </button>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <h2 className="font-display text-xl font-extrabold text-[#0F294A]">
                      {activeClassObj.name}
                    </h2>
                    <span className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-extrabold text-[#1D4ED8]">
                      {deptMap.get(activeClassObj.departmentId)?.code} · Sem {activeClassObj.semester} · {activeClassObj.shift}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Manage independent sections ({sectionsForSelectedClass.length}), student rosters, assigned teachers/subjects, classrooms, and section-wise timetables.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onGenerateScopedTimetable && canGenerateTimetable && (
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => onGenerateScopedTimetable({ classId: activeClassObj.id })}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1D4ED8] bg-[#EFF6FF] px-3.5 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} aria-hidden="true" />
                      {isGenerating ? 'Generating...' : 'Generate All Sections'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditClass(activeClassObj)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                    Edit Class
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddSection(activeClassObj)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#1D4ED8] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add Section
                  </button>
                </div>
              </div>

              {/* Section Selector Pills / Cards */}
              <div className="mt-5 border-t border-slate-200 pt-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5">
                  Sections in {activeClassObj.name} ({sectionsForSelectedClass.length})
                </p>
                {sectionsForSelectedClass.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] p-6 text-center">
                    <p className="text-sm font-bold text-[#0F294A]">No sections created yet</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Create Section A, Section B, or Section C to manage rosters, faculty assignments, and timetables.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {sectionsForSelectedClass.map((sec) => {
                      const isSel = activeSectionObj?.id === sec.id;
                      const secSubjects = subjects.filter(
                        (sub) =>
                          !isBreakLikeSubject(sub) &&
                          (sub.sectionId === sec.id ||
                            (!sub.sectionId &&
                              sub.classId === activeClassObj.id &&
                              (sub.section || 'A') === sec.name) ||
                            (isSubjectAssignedToDepartment(sub, activeClassObj.departmentId) &&
                              sub.semester === activeClassObj.semester &&
                              sub.shift === activeClassObj.shift &&
                              (sub.section || 'A') === sec.name))
                      );
                      const secSessions = timetable.filter(
                        (e) =>
                          e.sectionId === sec.id ||
                          (!e.sectionId &&
                            e.classId === activeClassObj.id &&
                            (e.section || 'A') === sec.name) ||
                          (e.departmentId === activeClassObj.departmentId &&
                            e.semester === activeClassObj.semester &&
                            e.shift === activeClassObj.shift &&
                            (e.section || 'A') === sec.name)
                      ).length;

                      return (
                        <div
                          key={sec.id}
                          onClick={() => setSelectedSectionId(sec.id)}
                          className={`rounded-xl border p-3.5 transition-all cursor-pointer ${
                            isSel
                              ? 'border-[#1D4ED8] bg-[#EFF6FF] ring-2 ring-[#1D4ED8]/15'
                              : 'border-slate-200 bg-[#F8FAFC] hover:border-slate-300 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-display text-base font-extrabold text-[#0F294A]">
                                Section {sec.name}
                              </span>
                              <p className="mt-0.5 text-xs font-medium text-slate-600 tabular-nums">
                                {sec.students?.length || 0} listed · {sec.enrolledStudents} seats
                              </p>
                            </div>
                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => openEditSection(sec)}
                                title={`Edit Section ${sec.name}`}
                                className="rounded-lg p-1.5 text-[#1D4ED8] hover:bg-blue-100 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSection?.(sec.id)}
                                title={`Delete Section ${sec.name}`}
                                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="mt-2.5 flex items-center justify-between text-[11px] font-bold">
                            <span className="text-slate-600">{secSubjects.length} subjects</span>
                            <span className={secSessions > 0 ? 'text-emerald-700' : 'text-amber-700'}>
                              {secSessions} scheduled hrs/wk
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Active Section Workspace */}
            {activeSectionObj && (() => {
              const secSubjects = subjects.filter(
                (sub) =>
                  !isBreakLikeSubject(sub) &&
                  (sub.sectionId === activeSectionObj.id ||
                    (!sub.sectionId &&
                      sub.classId === activeClassObj.id &&
                      (sub.section || 'A') === activeSectionObj.name) ||
                    (isSubjectAssignedToDepartment(sub, activeClassObj.departmentId) &&
                      sub.semester === activeClassObj.semester &&
                      sub.shift === activeClassObj.shift &&
                      (sub.section || 'A') === activeSectionObj.name))
              );
              const secEntries = timetable.filter(
                (e) =>
                  e.sectionId === activeSectionObj.id ||
                  (!e.sectionId &&
                    e.classId === activeClassObj.id &&
                    (e.section || 'A') === activeSectionObj.name) ||
                  (e.departmentId === activeClassObj.departmentId &&
                    e.semester === activeClassObj.semester &&
                    e.shift === activeClassObj.shift &&
                    (e.section || 'A') === activeSectionObj.name)
              );
              const secStudents = activeSectionObj.students ?? [];

              return (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  {/* Left 2 cols: Assigned Subjects, Teachers & Scheduled Classrooms */}
                  <div className="lg:col-span-2 rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[#0F294A] px-5 py-4 text-white">
                      <div>
                        <h3 className="font-display text-base font-extrabold">
                          {activeClassObj.name} — Section {activeSectionObj.name} Workspace
                        </h3>
                        <p className="text-xs text-slate-300 tabular-nums">
                          {secSubjects.length} subjects · {secEntries.length} weekly scheduled sessions · Seat cap {activeSectionObj.enrolledStudents}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onGenerateScopedTimetable && canGenerateTimetable && (
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => onGenerateScopedTimetable({ sectionId: activeSectionObj.id })}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#D97706] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#B45309] disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                            Generate Timetable
                          </button>
                        )}
                        {onViewSectionTimetable && (
                          <button
                            type="button"
                            onClick={() => onViewSectionTimetable(activeClassObj, activeSectionObj)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-[#0F294A] hover:bg-blue-50 cursor-pointer"
                          >
                            <CalendarDays className="h-3.5 w-3.5 text-[#1D4ED8]" />
                            View Section Timetable
                          </button>
                        )}
                        {onLinkCrossDepartmentSubject && (
                          <button
                            type="button"
                            onClick={() =>
                              openLinkSubjectModal({
                                targetDepartmentId: activeClassObj.departmentId,
                                classId: activeClassObj.id,
                                sectionId: activeSectionObj.id,
                                semester: activeClassObj.semester,
                                section: activeSectionObj.name,
                                shift: activeClassObj.shift,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/60 bg-amber-500/20 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-amber-500/30 cursor-pointer"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Link Course from Any Dept
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            openAddSubject({
                              departmentId: activeClassObj.departmentId,
                              classId: activeClassObj.id,
                              sectionId: activeSectionObj.id,
                              semester: activeClassObj.semester,
                              section: activeSectionObj.name,
                              shift: activeClassObj.shift,
                              enrolledStudents: activeSectionObj.enrolledStudents,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-white/20 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Assign Subject &amp; Teacher
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-extrabold text-[#0F294A]">
                            <th className="px-4 py-3">Subject</th>
                            <th className="px-4 py-3">Assigned Teacher</th>
                            <th className="px-4 py-3">Classrooms &amp; Slots</th>
                            <th className="px-4 py-3 text-right">Hrs/Wk</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {secSubjects.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-5 py-8 text-center text-xs font-medium text-slate-500">
                                No subjects assigned to Section {activeSectionObj.name} yet. Click &ldquo;Assign Subject &amp; Teacher&rdquo; above to add courses and faculty.
                              </td>
                            </tr>
                          ) : (
                            secSubjects.map((sub) => {
                              const teacher = teacherMap.get(sub.teacherId);
                              const subSlots = secEntries.filter((e) => e.subjectId === sub.id);
                              const labHrs = sub.isLab
                                ? sub.labHoursPerWeek ?? sub.lecturesPerWeek
                                : 0;
                              const theoryHrs = Math.max(0, sub.lecturesPerWeek - labHrs);
                              return (
                                <tr key={sub.id} className="hover:bg-[#F8FAFC]">
                                  <td className="px-4 py-3">
                                    <div className="font-mono text-xs font-bold text-[#1D4ED8]">
                                      {sub.code}
                                      {sub.subjectCategory && sub.subjectCategory !== 'Core'
                                        ? ` · ${sub.subjectCategory}`
                                        : ''}
                                    </div>
                                    <div className="font-bold text-[#0F294A]">{sub.name}</div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-[11px] font-semibold text-[#1D4ED8]">
                                        {sub.isLab
                                          ? theoryHrs > 0
                                            ? `Theory (${theoryHrs}h) + ${sub.preferredLabType || 'Lab'} (${labHrs}h)`
                                            : sub.preferredLabType || 'Practical Lab'
                                          : 'Theory'}
                                      </span>
                                      {sub.parentDepartmentId &&
                                        sub.parentDepartmentId !== activeClassObj.departmentId && (
                                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200">
                                            Offered by:{' '}
                                            {getParentDepartmentLabel(
                                              sub.parentDepartmentId,
                                              departments
                                            )}
                                          </span>
                                        )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                                    {teacher?.name ?? 'TBA / Visiting'}
                                  </td>
                                  <td className="px-4 py-3 text-xs text-slate-600">
                                    {subSlots.length === 0 ? (
                                      <span className="text-amber-700 font-semibold">Not generated yet</span>
                                    ) : (
                                      <div className="flex flex-wrap gap-1">
                                        {subSlots.map((slotEntry) => {
                                          const rm = roomMap.get(slotEntry.roomId);
                                          const tm = slotMap.get(slotEntry.slotIndex);
                                          const isLabSlot = isEntryLabSession(slotEntry, sub);
                                          return (
                                            <span
                                              key={slotEntry.id}
                                              className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                                isLabSlot
                                                  ? 'border-blue-200 bg-blue-50 text-[#1E40AF]'
                                                  : 'border-slate-200 bg-slate-50 text-[#0F294A]'
                                              }`}
                                            >
                                              {slotEntry.day.slice(0, 3)} {tm?.startTime} ·{' '}
                                              {isLabSlot ? 'LAB' : 'THEORY'} · {rm?.code || '?'}
                                            </span>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono text-xs font-bold text-[#0F294A] tabular-nums">
                                    {sub.lecturesPerWeek}
                                  </td>
                                  <td className="px-4 py-3 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => openEditSubject(sub)}
                                      className="rounded-md p-1.5 text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                                      title={`Edit ${sub.code}`}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteSubject(sub.id)}
                                      className="ml-1 rounded-md p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      title={`Remove ${sub.code}`}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Right col: Section Student Roster */}
                  <div className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden flex flex-col">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-[#F8FAFC] px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                        <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                          Section {activeSectionObj.name} Students ({secStudents.length})
                        </h3>
                      </div>
                      <span className="font-mono text-[11px] font-bold text-slate-500">
                        Cap {activeSectionObj.enrolledStudents}
                      </span>
                    </div>

                    <form
                      onSubmit={(e) => handleAddStudentToSection(e, activeSectionObj)}
                      className="border-b border-slate-200 p-3.5 space-y-2 bg-slate-50/70"
                    >
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          required
                          value={stuRollInput}
                          onChange={(e) => setStuRollInput(e.target.value)}
                          placeholder="Roll #"
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                        />
                        <input
                          type="text"
                          required
                          value={stuNameInput}
                          onChange={(e) => setStuNameInput(e.target.value)}
                          placeholder="Student full name"
                          className="col-span-2 min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={stuSaving}
                        className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F294A] px-3 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        {stuSaving ? 'Adding...' : 'Add Student to Section'}
                      </button>
                    </form>

                    <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto flex-1">
                      {secStudents.length === 0 ? (
                        <p className="px-4 py-8 text-center text-xs text-slate-500">
                          No individual students added yet. Room scheduling uses seat count ({activeSectionObj.enrolledStudents}).
                        </p>
                      ) : (
                        secStudents.map((st) => (
                          <div
                            key={st.rollNumber}
                            className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[#F8FAFC]"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-xs font-bold text-[#1D4ED8] mr-2">
                                {st.rollNumber}
                              </span>
                              <span className="text-xs font-bold text-[#0F294A]">{st.name}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveStudentFromSection(activeSectionObj, st.rollNumber)}
                              aria-label={`Remove ${st.name}`}
                              className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
            <div className="mt-5">
              <StudentCredentialsPanel
                students={state.students || []}
                departments={state.departments}
                isSuperAdmin={Boolean(isSuperAdmin)}
                allowedDepartmentIds={scopedDeptIds || []}
                compact
              />
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#1E3F72] bg-[#0F294A] text-xs font-extrabold text-white">
                    <th className="px-5 py-3.5">Class Name &amp; Program</th>
                    <th className="px-5 py-3.5">Department</th>
                    <th className="px-5 py-3.5">Sem &amp; Shift</th>
                    <th className="px-5 py-3.5">Sections</th>
                    <th className="px-5 py-3.5 text-right">Subjects</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredClasses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-sm font-medium text-slate-500">
                        No classes found. Click &ldquo;Add Class&rdquo; above to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredClasses.map((cls) => {
                      const clsSections = sections
                        .filter((s) => s.classId === cls.id)
                        .sort((a, b) => a.name.localeCompare(b.name));
                      const clsSubjectsCount = subjects.filter(
                        (s) => !isBreakLikeSubject(s) && s.classId === cls.id
                      ).length;
                      return (
                        <tr key={cls.id} className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="px-5 py-3.5">
                            <div className="font-bold text-[#0F294A]">{cls.name}</div>
                            <div className="text-xs text-slate-500">{cls.program}</div>
                          </td>
                          <td className="px-5 py-3.5 text-xs font-bold text-[#1D4ED8]">
                            {deptMap.get(cls.departmentId)?.name || cls.departmentId}
                          </td>
                          <td className="px-5 py-3.5 text-xs font-semibold text-slate-700 whitespace-nowrap">
                            Sem {cls.semester} · {cls.shift}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap gap-1.5">
                              {clsSections.length === 0 ? (
                                <span className="text-xs text-slate-400">No sections</span>
                              ) : (
                                clsSections.map((sec) => (
                                  <span
                                    key={sec.id}
                                    className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#1D4ED8]"
                                  >
                                    Sec {sec.name} ({sec.students?.length || sec.enrolledStudents})
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-xs font-bold text-[#0F294A] tabular-nums">
                            {clsSubjectsCount}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedClassId(cls.id);
                                setSelectedSectionId(clsSections[0]?.id || null);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0F294A] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                            >
                              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                              Manage Sections
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditClass(cls)}
                              className="ml-1.5 inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteClass?.(cls.id)}
                              className="ml-1 inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                              aria-label={`Delete ${cls.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Data Table (Teachers / Subjects / Rooms / Departments) */}
      {entityTab !== 'classes' && (
      <div className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        {entityTab === 'teachers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#1E3F72] bg-[#0F294A] text-xs font-extrabold text-white">
                  <th className="px-5 py-3.5">ID</th>
                  <th className="px-5 py-3.5">Teacher &amp; Qualification</th>
                  <th className="px-5 py-3.5">Department</th>
                  <th className="px-5 py-3.5">Shift</th>
                  <th className="px-5 py-3.5">Availability</th>
                  <th className="px-5 py-3.5 text-right">Weekly Load</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredTeachers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-sm font-medium text-slate-500">
                      No teachers match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredTeachers.map((teacher) => {
                    const canManageRow =
                      isSuperAdmin || !scopedDeptIds || scopedDeptIds.includes(teacher.departmentId);
                    const weeklyLoad = teacherWeeklyHours.get(teacher.id) || 0;
                    const weeklyMax = teacher.maxLecturesPerWeek ?? (teacher.shift === 'Both' ? 16 : 12);
                    const offDays = teacher.unavailableDays ?? [];
                    const offSlots = teacher.unavailableSlots ?? [];
                    const isOverloaded = weeklyLoad > weeklyMax;

                    return (
                      <tr key={teacher.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-5 py-3 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums whitespace-nowrap">
                          {teacher.employeeCode}
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-bold text-[#0F294A]">{teacher.name}</div>
                          {(teacher.qualification || teacher.email) && (
                            <div className="mt-0.5 text-xs font-medium text-slate-500">
                              {teacher.qualification}
                              {teacher.qualification && teacher.email ? ' · ' : ''}
                              {teacher.email && <span className="font-mono text-[11px]">{teacher.email}</span>}
                            </div>
                          )}
                          {teacher.preferredSubjects && teacher.preferredSubjects.length > 0 && (
                            <div className="mt-1 text-[11px] font-semibold text-[#1D4ED8]">
                              Subjects: {teacher.preferredSubjects.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3 font-medium text-slate-700">
                          {deptMap.get(teacher.departmentId)?.name}
                        </td>
                        <td className="px-5 py-3 text-xs font-bold whitespace-nowrap">
                          <span className={teacher.shift === 'Both' ? 'text-[#1D4ED8]' : 'text-slate-700'}>
                            {formatTeacherShiftText(teacher.shift)}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-xs font-medium">
                          {offDays.length === 0 && offSlots.length === 0 ? (
                            <span className="font-semibold text-emerald-700">Full Shift Available</span>
                          ) : (
                            <span className="font-bold text-amber-700">
                              {offDays.length > 0 ? `Off: ${offDays.map((d) => d.slice(0, 3)).join(', ')}` : ''}
                              {offDays.length > 0 && offSlots.length > 0 ? ' · ' : ''}
                              {offSlots.length > 0 ? `${offSlots.length} slot(s) blocked` : ''}
                            </span>
                          )}
                          {((teacher.preferredDays && teacher.preferredDays.length > 0) ||
                            (teacher.preferredSlots && teacher.preferredSlots.length > 0) ||
                            teacher.preferenceNotes) && (
                            <div className="mt-1 text-[11px] font-semibold text-[#1D4ED8]">
                              Pref:{' '}
                              {teacher.preferredDays && teacher.preferredDays.length > 0
                                ? teacher.preferredDays.map((d) => d.slice(0, 3)).join(', ')
                                : ''}
                              {teacher.preferredDays &&
                              teacher.preferredDays.length > 0 &&
                              teacher.preferredSlots &&
                              teacher.preferredSlots.length > 0
                                ? ' · '
                                : ''}
                              {teacher.preferredSlots && teacher.preferredSlots.length > 0
                                ? `${teacher.preferredSlots.length} slot(s)`
                                : ''}
                              {teacher.preferenceNotes
                                ? `${
                                    (teacher.preferredDays?.length || 0) > 0 ||
                                    (teacher.preferredSlots?.length || 0) > 0
                                      ? ' · '
                                      : ''
                                  }${teacher.preferenceNotes}`
                                : ''}
                            </div>
                          )}
                        </td>
                        <td
                          className={`px-5 py-3 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                            isOverloaded ? 'text-rose-600' : 'text-[#0F294A]'
                          }`}
                        >
                          {weeklyLoad} / {weeklyMax} hrs (max {teacher.maxLecturesPerDay}/d)
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {canManageRow ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditTeacher(teacher)}
                                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:bg-blue-50 hover:text-[#0F294A] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTeacher(teacher.id)}
                                className="ml-1 inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                aria-label={`Delete ${teacher.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">Read-Only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {entityTab === 'subjects' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#1E3F72] bg-[#0F294A] text-xs font-extrabold text-white">
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Subject Name</th>
                  <th className="px-5 py-3.5">Dept · Sem (Sec)</th>
                  <th className="px-5 py-3.5">Shift</th>
                  <th className="px-5 py-3.5 text-right">Students</th>
                  <th className="px-5 py-3.5">Type &amp; Equipment</th>
                  <th className="px-5 py-3.5">Teacher</th>
                  <th className="px-5 py-3.5 text-right">Hrs/Wk</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredSubjects.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-10 text-center text-sm font-medium text-slate-500">
                      No subjects match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredSubjects.map((sub) => {
                    const canManageRow =
                      isSuperAdmin || !scopedDeptIds || scopedDeptIds.includes(sub.departmentId);
                    const labHrs = sub.isLab ? sub.labHoursPerWeek ?? sub.lecturesPerWeek : 0;
                    const theoryHrs = Math.max(0, sub.lecturesPerWeek - labHrs);
                    return (
                      <tr key={sub.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-5 py-3 font-mono text-xs font-bold text-[#1D4ED8] whitespace-nowrap">
                          {sub.code}
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-bold text-[#0F294A]">{sub.name}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                            {sub.subjectCategory && sub.subjectCategory !== 'Core' && (
                              <span className="text-amber-700">{sub.subjectCategory}</span>
                            )}
                            {sub.parentDepartmentId &&
                              sub.parentDepartmentId !== sub.departmentId && (
                                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200">
                                  Offered by:{' '}
                                  {getParentDepartmentLabel(sub.parentDepartmentId, departments)}
                                </span>
                              )}
                            {sub.assignedDepartmentIds && sub.assignedDepartmentIds.length > 1 && (
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1D4ED8] border border-blue-200">
                                Mapped:{' '}
                                {sub.assignedDepartmentIds
                                  .map((id) => deptMap.get(id)?.code || id)
                                  .join(', ')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3 font-medium text-slate-700 whitespace-nowrap">
                          {deptMap.get(sub.departmentId)?.code} · Sem {sub.semester} (Sec {sub.section || 'A'})
                        </td>
                        <td className="px-5 py-3 text-xs font-bold whitespace-nowrap">
                          <span className={sub.shift === 'Evening' ? 'text-[#B45309]' : 'text-[#1D4ED8]'}>
                            {sub.shift}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                          {sub.enrolledStudents ?? (sub.isLab ? 32 : 48)}
                        </td>
                        <td className="px-5 py-3 text-xs">
                          <div className="mb-0.5 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#0F294A]">
                            HEC {sub.creditHours ?? sub.lecturesPerWeek} CH (
                            {sub.hecCreditFormat ||
                              `${Math.max(0, sub.lecturesPerWeek - labHrs)}+${labHrs}`}
                            )
                          </div>
                          <div>
                            {sub.isLab ? (
                              <span className="font-bold text-[#1D4ED8]">
                                {theoryHrs > 0
                                  ? `Theory (${theoryHrs}h) + ${sub.preferredLabType ?? 'Lab'} (${labHrs}h)`
                                  : sub.preferredLabType ?? 'Practical Lab'}
                                {sub.requiredEquipment ? ` · ${sub.requiredEquipment}` : ''}
                              </span>
                            ) : (
                              <span className="font-medium text-slate-500">Theory</span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3 font-medium text-slate-700">
                          {teacherMap.get(sub.teacherId)?.name ?? 'TBA / Visiting'}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                          <div>{sub.lecturesPerWeek}</div>
                          {(() => {
                            const targetDeptCount = Math.max(
                              1,
                              Array.from(
                                new Set([sub.departmentId, ...(sub.assignedDepartmentIds || [])])
                              ).length
                            );
                            const expectedTotal = sub.lecturesPerWeek * targetDeptCount;
                            const scheduledCount = timetable.filter(
                              (e) => e.subjectId === sub.id
                            ).length;
                            return scheduledCount >= expectedTotal ? (
                              <div className="text-[10px] font-bold text-emerald-700">
                                {scheduledCount}/{expectedTotal} scheduled
                              </div>
                            ) : (
                              <div className="text-[10px] font-bold text-amber-700">
                                {scheduledCount}/{expectedTotal} placed
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {canManageRow ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditSubject(sub)}
                                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:bg-blue-50 hover:text-[#0F294A] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSubject(sub.id)}
                                className="ml-1 inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                aria-label={`Delete ${sub.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">Read-Only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {entityTab === 'rooms' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#1E3F72] bg-[#0F294A] text-xs font-extrabold text-white">
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Room / Lab Name</th>
                  <th className="px-5 py-3.5">Ownership</th>
                  <th className="px-5 py-3.5">Type &amp; Wing</th>
                  <th className="px-5 py-3.5">Equipment Inventory</th>
                  <th className="px-5 py-3.5">Availability</th>
                  <th className="px-5 py-3.5 text-right">Seats</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRooms.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-sm font-medium text-slate-500">
                      No rooms or labs match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredRooms.map((room) => {
                    const offDays = room.unavailableDays ?? [];
                    const operational = room.isOperational !== false;
                    const ownerDept = room.departmentId ? deptMap.get(room.departmentId) : null;
                    const canManageRoomRow =
                      isSuperAdmin ||
                      Boolean(room.departmentId && scopedDeptIds?.includes(room.departmentId));
                    return (
                      <tr key={room.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-5 py-3 font-mono text-xs font-bold text-[#1D4ED8] whitespace-nowrap">
                          {room.code}
                        </td>
                        <td className="px-5 py-3 font-bold text-[#0F294A]">{room.name}</td>
                        <td className="px-5 py-3 text-xs font-bold whitespace-nowrap">
                          {ownerDept ? (
                            <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[#1D4ED8]">
                              {ownerDept.code} Owned
                            </span>
                          ) : (
                            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-slate-600">
                              University Shared
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-xs font-medium text-slate-700">
                          {room.type} · {inferDefaultRoomBlock(room)} · {inferDefaultRoomFloor(room)}
                        </td>
                        <td className="px-5 py-3 text-xs font-medium text-slate-600 max-w-[260px]">
                          {(room.equipment ?? []).length > 0
                            ? room.equipment!.join(', ')
                            : 'Standard Seating'}
                        </td>
                        <td className="px-5 py-3 text-xs font-bold whitespace-nowrap">
                          {!operational ? (
                            <span className="text-rose-600">Maintenance</span>
                          ) : offDays.length > 0 ? (
                            <span className="text-amber-700">
                              Off: {offDays.map((d) => d.slice(0, 3)).join(', ')}
                            </span>
                          ) : (
                            <span className="text-emerald-700">Operational (Mon–Fri)</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                          {room.capacity}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {canManageRoomRow ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditRoom(room)}
                                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:bg-blue-50 hover:text-[#0F294A] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteRoom(room.id)}
                                className="ml-1 inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                aria-label={`Delete ${room.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">
                              Shared (Read-Only)
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {entityTab === 'departments' && (
          <div className="space-y-4 p-4 sm:p-5">
            {/* Multi-Campus Registry Bar */}
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#0F294A]">
                    Multi-Campus Network ({campuses.length} Active)
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500">
                    Manage multiple university campuses &amp; SaaS plan quotas ({state.saasPlan?.planTier || 'Pro'} Plan · Max {state.saasPlan?.maxCampuses ?? 6} campuses).
                  </p>
                </div>
                {onSaveCampus && (
                  <button
                    type="button"
                    onClick={openAddCampus}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0F294A] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Campus
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {(campuses.length > 0
                  ? campuses
                  : [
                      {
                        id: 'camp-main',
                        code: 'MAIN',
                        name: `${state.universityName || 'CampusGrid'} Main Campus`,
                        city: 'Main City',
                        isActive: true,
                      },
                    ]
                ).map((cam) => (
                  <div
                    key={cam.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#1D4ED8]">
                          {cam.code}
                        </span>
                        <span className="truncate text-xs font-extrabold text-[#0F294A]">
                          {cam.name}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-slate-500">
                        {cam.city}
                        {cam.address ? ` · ${cam.address}` : ''}
                      </p>
                    </div>
                    {onSaveCampus && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditCampus(cam)}
                          className="rounded p-1 text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                          aria-label={`Edit ${cam.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {onDeleteCampus && campuses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteCampus(cam.id)}
                            className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            aria-label={`Delete ${cam.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#1E3F72] bg-[#0F294A] text-xs font-extrabold text-white">
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Department Name</th>
                  <th className="px-5 py-3.5">Faculty Wing</th>
                  <th className="px-5 py-3.5 text-right">Teachers</th>
                  <th className="px-5 py-3.5 text-right">Subjects</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredDepartments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm font-medium text-slate-500">
                      No departments match your search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredDepartments.map((dept) => {
                    const counts = deptCounts.get(dept.id) || { teachers: 0, subjects: 0 };
                    const isActiveAdminDept = dept.id === adminDepartmentId;
                    const hasLinkedData = counts.teachers > 0 || counts.subjects > 0;
                    const canDelete = !isActiveAdminDept && !hasLinkedData && departments.length > 1;
                    const deleteTitle = isActiveAdminDept
                      ? 'Cannot delete your currently signed-in department'
                      : departments.length <= 1
                      ? 'At least one department must remain'
                      : hasLinkedData
                      ? 'Remove assigned teachers and subjects before deleting this department'
                      : `Delete ${dept.name}`;

                    return (
                      <tr key={dept.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-5 py-3 font-mono text-xs font-bold text-[#1D4ED8] whitespace-nowrap">
                          {dept.code}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[#0F294A]">{dept.name}</span>
                            {isActiveAdminDept && (
                              <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                                Your Admin Dept
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-xs font-bold whitespace-nowrap">
                          <span
                            className={
                              dept.faculty === 'Science' ? 'text-[#1D4ED8]' : 'text-[#B45309]'
                            }
                          >
                            {dept.faculty} Faculty
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                          {counts.teachers}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                          {counts.subjects}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditDepartment(dept)}
                            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:bg-blue-50 hover:text-[#0F294A] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={!canDelete}
                            title={deleteTitle}
                            onClick={() => canDelete && onDeleteDepartment(dept.id)}
                            aria-label={deleteTitle}
                            className={`ml-1 inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold ${
                              canDelete
                                ? 'text-rose-600 hover:bg-rose-50 cursor-pointer'
                                : 'text-slate-300 cursor-not-allowed'
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          </div>
        )}
      </div>
      )}

      {/* Add / Edit Teacher Modal (with Qualification, Workload & Availability Settings) */}
      {teacherModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                {teacherModal.editing ? 'Edit Teacher, Workload & Availability' : 'Add New Teacher'}
              </h2>
              <button
                type="button"
                onClick={() => setTeacherModal({ open: false })}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTeacher} className="mt-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Teacher ID
                  </label>
                  <input
                    type="text"
                    required
                    value={tCode}
                    onChange={(e) => setTCode(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={tName}
                    onChange={(e) => setTName(e.target.value)}
                    placeholder="e.g. Dr. Ayesha Siddiqui"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Address (For Schedule &amp; Substitute Alerts)
                </label>
                <input
                  type="email"
                  value={tEmail}
                  onChange={(e) => setTEmail(e.target.value)}
                  placeholder="e.g. ayesha.siddiqui@campusgrid.edu"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Qualification / Highest Degree
                </label>
                <input
                  type="text"
                  required
                  value={tQualification}
                  onChange={(e) => setTQualification(e.target.value)}
                  placeholder="e.g. PhD Computer Science, MPhil Linguistics, MS Physics"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Department (Home Department)
                  </label>
                  <select
                    value={tDept}
                    disabled={Boolean(scopedDeptIds && scopedDeptIds.length === 1)}
                    onChange={(e) => setTDept(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] disabled:bg-slate-100 disabled:opacity-70 focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {visibleDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Teaching Shift
                  </label>
                  <select
                    value={tShift}
                    onChange={(e) => {
                      const nextShift = e.target.value as TeacherShift;
                      setTShift(nextShift);
                      if (!teacherModal.editing) {
                        setTMax(nextShift === 'Both' ? 4 : 3);
                        setTMaxWeek(nextShift === 'Both' ? 16 : 12);
                      }
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="Morning">Morning Shift</option>
                    <option value="Evening">Evening Shift</option>
                    <option value="Both">Morning &amp; Evening</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-extrabold text-[#0F294A]">
                      Which Subjects Do You Want to Teach? (Reused Across Semesters)
                    </label>
                    <p className="text-[11px] text-slate-600">
                      Pick 1st, 2nd &amp; 3rd subject choices (toggle &quot;Show All Departments&quot; for cross-department subjects). Saved permanently.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTShowAllDeptSubjects((prev) => !prev)}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-[#0F294A] hover:border-[#1D4ED8] cursor-pointer"
                  >
                    {tShowAllDeptSubjects ? 'Dept Only' : 'Show All Departments'}
                  </button>
                </div>

                {(() => {
                  const seen = new Set<string>();
                  const deptSubjs: string[] = [];
                  for (const s of subjects) {
                    if (!tShowAllDeptSubjects && s.departmentId !== tDept && s.parentDepartmentId !== tDept) {
                      continue;
                    }
                    const clean = s.name.trim();
                    const key = clean.toLowerCase();
                    if (!clean || seen.has(key)) continue;
                    seen.add(key);
                    deptSubjs.push(clean);
                  }
                  deptSubjs.sort((a, b) => a.localeCompare(b));
                  return (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {[
                        { label: '1st Choice', value: tChoice1, setter: setTChoice1 },
                        { label: '2nd Choice', value: tChoice2, setter: setTChoice2 },
                        { label: '3rd Choice', value: tChoice3, setter: setTChoice3 },
                      ].map((slot) => (
                        <div key={slot.label}>
                          <label className="block text-[10px] font-extrabold text-slate-600 mb-0.5">
                            {slot.label}
                          </label>
                          <select
                            value={slot.value}
                            onChange={(e) => slot.setter(e.target.value)}
                            className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                          >
                            <option value="">-- None --</option>
                            {slot.value && !deptSubjs.some((n) => n.toLowerCase() === slot.value.toLowerCase()) && (
                              <option value={slot.value}>{slot.value}</option>
                            )}
                            {deptSubjs.map((subjName) => (
                              <option key={`${slot.label}-${subjName}`} value={subjName}>
                                {subjName}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tCustomSubjectInput}
                    onChange={(e) => setTCustomSubjectInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = tCustomSubjectInput.trim();
                        if (!clean) return;
                        if (
                          !tPreferredSubjects.some(
                            (item) => item.toLowerCase() === clean.toLowerCase()
                          )
                        ) {
                          setTPreferredSubjects([...tPreferredSubjects, clean]);
                        }
                        setTCustomSubjectInput('');
                      }
                    }}
                    placeholder="Add subject name (e.g. Data Structures, Artificial Intelligence)"
                    className="flex-1 min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = tCustomSubjectInput.trim();
                      if (!clean) return;
                      if (
                        !tPreferredSubjects.some(
                          (item) => item.toLowerCase() === clean.toLowerCase()
                        )
                      ) {
                        setTPreferredSubjects([...tPreferredSubjects, clean]);
                      }
                      setTCustomSubjectInput('');
                    }}
                    className="rounded-xl bg-[#0F294A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                  >
                    + Add
                  </button>
                </div>

                {tPreferredSubjects.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tPreferredSubjects.map((subjName) => (
                      <span
                        key={subjName}
                        className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8]"
                      >
                        {subjName}
                        <button
                          type="button"
                          onClick={() =>
                            setTPreferredSubjects(
                              tPreferredSubjects.filter(
                                (item) => item.toLowerCase() !== subjName.toLowerCase()
                              )
                            )
                          }
                          aria-label={`Remove ${subjName}`}
                          className="rounded px-0.5 hover:bg-blue-200/60 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Max Lectures / Day
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    required
                    value={tMax}
                    onChange={(e) => setTMax(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Max Lectures / Week
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    required
                    value={tMaxWeek}
                    onChange={(e) => setTMaxWeek(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Max Credit Hours / Sem
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={24}
                    required
                    value={tMaxCreditHours}
                    onChange={(e) => setTMaxCreditHours(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#1D4ED8] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-3">
                <div>
                  <label className="block text-xs font-extrabold text-[#0F294A] mb-1">
                    Teacher Preferences (Optional)
                  </label>
                  <p className="text-[11px] text-slate-600">
                    Select preferred teaching days, preferred lecture time slots, or notes for auto-scheduling.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                    Preferred Teaching Days
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {DAYS.map((day) => {
                      const isPreferred = tPreferredDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => {
                            if (isPreferred) {
                              setTPreferredDays(tPreferredDays.filter((d) => d !== day));
                            } else {
                              setTPreferredDays([...tPreferredDays, day]);
                              setTUnavailableDays(tUnavailableDays.filter((d) => d !== day));
                            }
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                            isPreferred
                              ? 'bg-[#1D4ED8] text-white'
                              : 'border border-slate-300 bg-white text-[#0F294A] hover:border-[#1D4ED8]'
                          }`}
                        >
                          {day.slice(0, 3)} {isPreferred ? '(Pref)' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                    Preferred Time Slots
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                    {effectiveSlots.filter(
                      (slot) => tShift === 'Both' || slot.shift === tShift
                    ).map((slot) => {
                      const isPreferred = tPreferredSlots.includes(slot.index);
                      return (
                        <button
                          key={slot.index}
                          type="button"
                          onClick={() => {
                            if (isPreferred) {
                              setTPreferredSlots(tPreferredSlots.filter((s) => s !== slot.index));
                            } else {
                              setTPreferredSlots(
                                [...tPreferredSlots, slot.index].sort((a, b) => a - b)
                              );
                              setTUnavailableSlots(
                                tUnavailableSlots.filter((s) => s !== slot.index)
                              );
                            }
                          }}
                          className={`rounded-lg px-2 py-1.5 font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                            isPreferred
                              ? 'bg-[#1D4ED8] text-white'
                              : 'border border-slate-300 bg-white text-[#0F294A] hover:border-[#1D4ED8]'
                          }`}
                        >
                          {slot.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Preference Notes
                  </label>
                  <input
                    type="text"
                    value={tPreferenceNotes}
                    onChange={(e) => setTPreferenceNotes(e.target.value)}
                    placeholder="e.g. Prefer back-to-back lectures, early morning labs, ground floor..."
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Unavailable Days (Click to block day for scheduling)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS.map((day) => {
                    const isBlocked = tUnavailableDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => {
                          toggleDayInList(day, tUnavailableDays, setTUnavailableDays);
                          if (!isBlocked) {
                            setTPreferredDays(tPreferredDays.filter((d) => d !== day));
                          }
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                          isBlocked
                            ? 'bg-rose-600 text-white'
                            : 'border border-slate-300 bg-[#F8FAFC] text-[#0F294A] hover:border-[#0F294A]'
                        }`}
                      >
                        {day.slice(0, 3)} {isBlocked ? '(Off)' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Unavailable Time Slots (Click to mark time unavailable)
                </label>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                  {effectiveSlots.filter(
                    (slot) => tShift === 'Both' || slot.shift === tShift
                  ).map((slot) => {
                    const isBlocked = tUnavailableSlots.includes(slot.index);
                    return (
                      <button
                        key={slot.index}
                        type="button"
                        onClick={() => {
                          toggleSlotInList(slot.index, tUnavailableSlots, setTUnavailableSlots);
                          if (!isBlocked) {
                            setTPreferredSlots(tPreferredSlots.filter((s) => s !== slot.index));
                          }
                        }}
                        className={`rounded-lg px-2 py-1.5 font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                          isBlocked
                            ? 'bg-rose-600 text-white'
                            : 'border border-slate-300 bg-[#F8FAFC] text-[#0F294A] hover:border-[#0F294A]'
                        }`}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setTeacherModal({ open: false })}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] cursor-pointer"
                >
                  {teacherModal.editing ? 'Save Changes' : 'Add Teacher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Subject Modal (with Section, Student Count & Required Lab Equipment) */}
      {subjectModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                {subjectModal.editing ? 'Edit Subject & Cohort' : 'Add New Subject'}
              </h2>
              <button
                type="button"
                onClick={() => setSubjectModal({ open: false })}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSubject} className="mt-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Code
                  </label>
                  <input
                    type="text"
                    required
                    value={sCode}
                    onChange={(e) => setSCode(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Subject Title
                  </label>
                  <input
                    type="text"
                    required
                    value={sName}
                    onChange={(e) => setSName(e.target.value)}
                    placeholder="e.g. Fahm-e-Quran, Probability & Statistics, Operating Systems"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Course Category (Core, General Ed, Arts, or Quantitative allowed in any Dept)
                </label>
                <select
                  value={sCategory}
                  onChange={(e) => setSCategory(e.target.value as SubjectCategory)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="Core">Department Core Course</option>
                  <option value="General Education">General Education (e.g. Fahm-e-Quran, Islamiat, Pak Studies)</option>
                  <option value="Arts & Humanities">Arts &amp; Humanities (e.g. English, Communication, Ethics)</option>
                  <option value="Math & Science">Math &amp; Quantitative (e.g. Probability &amp; Statistics, Calculus)</option>
                  <option value="Interdisciplinary">Interdisciplinary / Open Elective</option>
                </select>
              </div>

              {classes.some((c) => c.departmentId === sDept) && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Linked Academic Class (Optional — auto-syncs Sem &amp; Shift)
                  </label>
                  <select
                    value={sClassId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSClassId(nextId);
                      const cls = classes.find((c) => c.id === nextId);
                      if (cls) {
                        setSSem(cls.semester);
                        setSShift(cls.shift);
                        const clsSections = sections.filter((sec) => sec.classId === cls.id);
                        const matchSec = clsSections.find((sec) => sec.name === sSection) || clsSections[0];
                        if (matchSec) {
                          setSSection(matchSec.name);
                          setSSectionId(matchSec.id);
                        } else {
                          setSSectionId('');
                        }
                      } else {
                        setSSectionId('');
                      }
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="">Auto-resolve by Dept · Semester · Section</option>
                    {classes
                      .filter((c) => c.departmentId === sDept)
                      .map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} ({cls.shift})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Offering / Parent Department (Owns Course)
                  </label>
                  <select
                    value={sParentDept}
                    onChange={(e) => setSParentDept(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <optgroup label="Academic Departments">
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="HEC Compulsory / Supporting Units">
                      {HEC_OFFERING_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Target / Enrolled Department (Taught To)
                  </label>
                  <select
                    value={sDept}
                    disabled={Boolean(scopedDeptIds && scopedDeptIds.length === 1)}
                    onChange={(e) => {
                      const nextDept = e.target.value;
                      setSDept(nextDept);
                      setSAssignedDepts((prev) =>
                        Array.from(new Set([nextDept, ...prev.filter((d) => d !== sDept)]))
                      );
                      const matchingCls = classes.find(
                        (c) => c.departmentId === nextDept && c.semester === sSem && c.shift === sShift
                      );
                      setSClassId(matchingCls?.id || '');
                      if (matchingCls) {
                        const clsSecs = sections.filter((sec) => sec.classId === matchingCls.id);
                        const matchSec = clsSecs.find((sec) => sec.name === sSection) || clsSecs[0];
                        setSSectionId(matchSec?.id || '');
                        if (matchSec) setSSection(matchSec.name);
                      } else {
                        setSSectionId('');
                      }
                      const firstInDept = teachers.find(
                        (t) => t.departmentId === nextDept && (t.shift === 'Both' || t.shift === sShift)
                      ) || teachers.find((t) => t.departmentId === nextDept);
                      setSTeacherId(firstInDept?.id || '');
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-[#0F172A] disabled:bg-slate-100 disabled:opacity-70 focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {visibleDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {departments.length > 1 && (isSuperAdmin || (scopedDeptIds && scopedDeptIds.length > 1) || sAssignedDepts.some((id) => id !== sDept)) && (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
                  <label className="block text-xs font-bold text-[#0F294A] mb-1.5">
                    Also Assign / Map to Additional Departments (Optional — HEC Shared Course)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {departments.map((d) => {
                      const isPrimary = d.id === sDept;
                      const isChecked = isPrimary || sAssignedDepts.includes(d.id);
                      const canToggleDept =
                        !isPrimary && (isSuperAdmin || Boolean(scopedDeptIds?.includes(d.id)));
                      return (
                        <label
                          key={d.id}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                            canToggleDept ? 'cursor-pointer' : 'cursor-default opacity-80'
                          } ${
                            isChecked
                              ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                              : 'border-slate-300 bg-white text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={!canToggleDept}
                            onChange={(e) => {
                              if (!canToggleDept) return;
                              if (e.target.checked) {
                                setSAssignedDepts((prev) => Array.from(new Set([...prev, d.id])));
                              } else {
                                setSAssignedDepts((prev) => prev.filter((id) => id !== d.id));
                              }
                            }}
                            className="accent-[#1D4ED8]"
                          />
                          {d.code}
                          {isPrimary ? ' (Primary)' : ''}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Semester
                  </label>
                  <select
                    value={sSem}
                    onChange={(e) => {
                      const nextSem = Number(e.target.value);
                      setSSem(nextSem);
                      const matchingCls = classes.find(
                        (c) => c.departmentId === sDept && c.semester === nextSem && c.shift === sShift
                      );
                      setSClassId(matchingCls?.id || '');
                      if (matchingCls) {
                        const clsSecs = sections.filter((sec) => sec.classId === matchingCls.id);
                        const matchSec = clsSecs.find((sec) => sec.name === sSection) || clsSecs[0];
                        setSSectionId(matchSec?.id || '');
                        if (matchSec) setSSection(matchSec.name);
                      } else {
                        setSSectionId('');
                      }
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {Array.from({ length: semestersCount }, (_, i) => i + 1).map((sem) => (
                      <option key={sem} value={sem}>
                        Sem {sem}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Section
                  </label>
                  {sClassId && sections.some((sec) => sec.classId === sClassId) ? (
                    <select
                      value={sSection}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSSection(val);
                        const match = sections.find(
                          (sec) => sec.classId === sClassId && sec.name === val
                        );
                        setSSectionId(match?.id || '');
                        if (match) setSStudents(match.enrolledStudents);
                      }}
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    >
                      {sections
                        .filter((sec) => sec.classId === sClassId)
                        .map((sec) => (
                          <option key={sec.id} value={sec.name}>
                            Sec {sec.name}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      maxLength={8}
                      value={sSection}
                      onChange={(e) => setSSection(e.target.value.toUpperCase())}
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Shift
                  </label>
                  <select
                    value={sShift}
                    onChange={(e) => {
                      const nextShift = e.target.value as ShiftType;
                      setSShift(nextShift);
                      const matchingCls = classes.find(
                        (c) => c.departmentId === sDept && c.semester === sSem && c.shift === nextShift
                      );
                      setSClassId(matchingCls?.id || '');
                      if (matchingCls) {
                        const clsSecs = sections.filter((sec) => sec.classId === matchingCls.id);
                        const matchSec = clsSecs.find((sec) => sec.name === sSection) || clsSecs[0];
                        setSSectionId(matchSec?.id || '');
                        if (matchSec) setSSection(matchSec.name);
                      } else {
                        setSSectionId('');
                      }
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="Morning">Morning</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Enrolled Students
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={250}
                    required
                    value={sStudents}
                    onChange={(e) => setSStudents(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                {sFormatMode === 'mixed' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Total Weekly Sessions
                    </label>
                    <div className="flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 font-mono text-sm font-bold text-[#0F294A] tabular-nums">
                      {sTheoryHours + sLabHours} / wk ({sTheoryHours}T + {sLabHours}L)
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Lectures / Week
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      required
                      value={sLectures}
                      onChange={(e) => setSLectures(Number(e.target.value))}
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Assigned Teacher (All {teachers.length} Faculty Across All Departments)
                  </label>
                  <span className="text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                    {filteredTeachersForSubjectModal.length} matching
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    value={sTeacherDeptFilter}
                    onChange={(e) => setSTeacherDeptFilter(e.target.value)}
                    aria-label="Filter faculty by department"
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F294A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="all">All Departments ({teachers.length} Faculty)</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name} ({teachers.filter((t) => t.departmentId === d.id).length})
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={sTeacherSearch}
                      onChange={(e) => setSTeacherSearch(e.target.value)}
                      placeholder="Search teacher name, ID, degree..."
                      className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>
                <select
                  value={sTeacherId}
                  onChange={(e) => setSTeacherId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="">TBA / Visiting Faculty (Assign Later)</option>
                  {(() => {
                    const selectedTeacherObj = teachers.find((t) => t.id === sTeacherId);
                    const ensureSelectedVisible =
                      selectedTeacherObj &&
                      !filteredTeachersForSubjectModal.some((t) => t.id === selectedTeacherObj.id);
                    const orderedDepts = [
                      ...departments.filter((d) => d.id === sDept),
                      ...departments.filter((d) => d.id === sParentDept && d.id !== sDept),
                      ...departments.filter((d) => d.id !== sDept && d.id !== sParentDept),
                    ];
                    return (
                      <>
                        {ensureSelectedVisible && selectedTeacherObj && (
                          <option key={selectedTeacherObj.id} value={selectedTeacherObj.id}>
                            [{deptMap.get(selectedTeacherObj.departmentId)?.code || 'DEPT'}] {selectedTeacherObj.name} ({formatTeacherShiftText(selectedTeacherObj.shift)})
                          </option>
                        )}
                        {orderedDepts.map((dept) => {
                          const deptTeachers = filteredTeachersForSubjectModal.filter(
                            (t) => t.departmentId === dept.id
                          );
                          if (deptTeachers.length === 0) return null;
                          return (
                            <optgroup
                              key={dept.id}
                              label={`${dept.code} — ${dept.name} (${deptTeachers.length})`}
                            >
                              {deptTeachers.map((t) => (
                                <option key={t.id} value={t.id}>
                                  [{dept.code}] {t.name} ({formatTeacherShiftText(t.shift)})
                                </option>
                              ))}
                            </optgroup>
                          );
                        })}
                      </>
                    );
                  })()}
                </select>
              </div>

              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-extrabold text-[#0F294A]">
                    HEC Credit Hour Policy Format (Fixed by Admin)
                  </label>
                  <span className="font-mono text-[11px] font-bold text-[#1D4ED8]">
                    Students cannot alter credit hours
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['3+0', '2+1', '3+1', '2+0', '1+1', '0+1', 'custom'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => {
                        setSHecFormat(fmt);
                        if (fmt !== 'custom') {
                          const [t, l] = fmt.split('+').map(Number);
                          const total = Math.max(1, t + l);
                          setSLectures(total);
                          if (t > 0 && l > 0) {
                            setSFormatMode('mixed');
                            setSIsLab(true);
                            setSTheoryHours(t);
                            setSLabHours(l);
                          } else if (l > 0) {
                            setSFormatMode('lab');
                            setSIsLab(true);
                            setSLabHours(l);
                          } else {
                            setSFormatMode('theory');
                            setSIsLab(false);
                            setSTheoryHours(t);
                            setSLabHours(0);
                          }
                        }
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer ${
                        sHecFormat === fmt
                          ? 'bg-[#0F294A] text-white'
                          : 'border border-slate-300 bg-white text-[#0F294A] hover:border-[#1D4ED8]'
                      }`}
                    >
                      {fmt === 'custom' ? 'Custom' : `${fmt} (${fmt.split('+').reduce((a, b) => a + Number(b), 0)} CH)`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Class Format (Labels each day as Theory or Lab)
                  </label>
                  <select
                    value={sFormatMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as 'theory' | 'lab' | 'mixed';
                      setSFormatMode(nextMode);
                      setSIsLab(nextMode !== 'theory');
                      setSHecFormat('custom');
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="theory">Theory Only (Lecture Hall)</option>
                    <option value="lab">Practical / Lab Only</option>
                    <option value="mixed">Theory + Lab (Mixed Weekly)</option>
                  </select>
                </div>

                {sFormatMode !== 'theory' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Preferred Lab Type
                    </label>
                    <select
                      value={sLabType}
                      onChange={(e) =>
                        setSLabType(e.target.value as 'Lab' | 'Computer Lab' | 'Physics Lab')
                      }
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    >
                      <option value="Lab">General / Computing Lab</option>
                      <option value="Computer Lab">Computer Lab</option>
                      <option value="Physics Lab">Physics Lab</option>
                    </select>
                  </div>
                )}
              </div>

              {sFormatMode === 'mixed' && (
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3">
                  <div>
                    <label className="block text-xs font-bold text-[#0F294A] mb-1">
                      Theory Sessions / Wk
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      required
                      value={sTheoryHours}
                      onChange={(e) => setSTheoryHours(Math.max(1, Math.min(5, Number(e.target.value) || 1)))}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F294A] mb-1">
                      Lab Sessions / Wk
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      required
                      value={sLabHours}
                      onChange={(e) => setSLabHours(Math.max(1, Math.min(5, Number(e.target.value) || 1)))}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {sFormatMode !== 'theory' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Required Equipment (Matched against Lab inventory)
                  </label>
                  <input
                    type="text"
                    value={sReqEquip}
                    onChange={(e) => setSReqEquip(e.target.value)}
                    placeholder="e.g. Workstations, Oscilloscopes, Cisco"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              )}

              {sError && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
                >
                  {sError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={sSaving}
                  onClick={() => setSubjectModal({ open: false })}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sSaving}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  {sSaving ? 'Saving...' : subjectModal.editing ? 'Save Changes' : 'Add Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Room / Lab Modal (with Equipment Inventory & Maintenance Availability) */}
      {roomModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                {roomModal.editing ? 'Edit Room / Lab & Equipment' : 'Add New Room / Lab'}
              </h2>
              <button
                type="button"
                onClick={() => setRoomModal({ open: false })}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRoom} className="mt-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Room Code
                  </label>
                  <input
                    type="text"
                    required
                    value={rCode}
                    onChange={(e) => setRCode(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Room / Lab Name
                  </label>
                  <input
                    type="text"
                    required
                    value={rName}
                    onChange={(e) => setRName(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Room Type
                  </label>
                  <select
                    value={rType}
                    onChange={(e) => setRType(e.target.value as RoomType)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="Lecture Hall">Lecture Hall</option>
                    <option value="Lab">Lab</option>
                    <option value="Computer Lab">Computer Lab</option>
                    <option value="Physics Lab">Physics Lab</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Seat Capacity
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    required
                    value={rCapacity}
                    onChange={(e) => setRCapacity(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Room / Lab Ownership Scope
                </label>
                <select
                  value={rDepartmentId}
                  disabled={Boolean(scopedDeptIds && scopedDeptIds.length === 1)}
                  onChange={(e) => setRDepartmentId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] disabled:bg-slate-100 disabled:opacity-75 focus:border-[#1D4ED8] focus:outline-none"
                >
                  {isSuperAdmin && (
                    <option value="">University Shared (Available Across All Departments)</option>
                  )}
                  {visibleDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code}) — Department Room / Lab
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Department / Building Block
                  </label>
                  <input
                    type="text"
                    required
                    list="room-block-presets"
                    value={rBuilding}
                    onChange={(e) => setRBuilding(e.target.value)}
                    placeholder="e.g. Computer Science / IT Block"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <datalist id="room-block-presets">
                    {BUILDING_BLOCK_PRESETS.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Floor
                  </label>
                  <select
                    value={rFloor}
                    onChange={(e) => setRFloor(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {FLOOR_OPTIONS.map((fl) => (
                      <option key={fl} value={fl}>
                        {fl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Operational Status
                  </label>
                  <select
                    value={rOperational ? 'ok' : 'down'}
                    onChange={(e) => setROperational(e.target.value === 'ok')}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="ok">Operational</option>
                    <option value="down">Under Maintenance (Unavailable)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Equipment Records (Comma-separated)
                </label>
                <input
                  type="text"
                  value={rEquipmentText}
                  onChange={(e) => setREquipmentText(e.target.value)}
                  placeholder="e.g. 40 Workstations, Cisco Switch, Smart Projector"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Reserved / Unavailable Days (Lab Maintenance)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS.map((day) => {
                    const isBlocked = rUnavailableDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() =>
                          toggleDayInList(day, rUnavailableDays, setRUnavailableDays)
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                          isBlocked
                            ? 'bg-rose-600 text-white'
                            : 'border border-slate-300 bg-[#F8FAFC] text-[#0F294A] hover:border-[#0F294A]'
                        }`}
                      >
                        {day.slice(0, 3)} {isBlocked ? '(Blocked)' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRoomModal({ open: false })}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] cursor-pointer"
                >
                  {roomModal.editing ? 'Save Changes' : 'Add Room / Lab'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Department Modal */}
      {departmentModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                  {departmentModal.editing ? 'Edit Department' : 'Add New Department'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDepartmentModal({ open: false })}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDepartment} className="mt-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Dept Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    disabled={Boolean(departmentModal.editing)}
                    value={dCode}
                    onChange={(e) => {
                      setDCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                      setDError(null);
                    }}
                    placeholder="e.g. BBA"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold uppercase text-[#0F172A] placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Department Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={dName}
                    onChange={(e) => {
                      setDName(e.target.value);
                      setDError(null);
                    }}
                    placeholder="e.g. Business Administration"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Faculty Wing
                </label>
                <select
                  value={dFaculty}
                  onChange={(e) => setDFaculty(e.target.value as 'Science' | 'Arts')}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="Science">Science Faculty</option>
                  <option value="Arts">Arts Faculty</option>
                </select>
              </div>

              {!departmentModal.editing && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Initial Admin Login Password (min 4 chars)
                  </label>
                  <div className="relative">
                    <input
                      type={showDPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={dPassword}
                      onChange={(e) => {
                        setDPassword(e.target.value);
                        setDError(null);
                      }}
                      placeholder="Set admin login password for this dept"
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 pr-10 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDPassword((prev) => !prev)}
                      aria-label={showDPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#0F294A] cursor-pointer"
                    >
                      {showDPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Allows signing in directly to this department&apos;s admin portal on the Portal screen.
                  </p>
                </div>
              )}

              {dError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {dError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={dSaving}
                  onClick={() => setDepartmentModal({ open: false })}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={dSaving}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  {dSaving
                    ? 'Saving...'
                    : departmentModal.editing
                    ? 'Save Changes'
                    : 'Create Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* University Branding & Academic Term Settings Modal */}
      {settingsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                  White-Label University Branding &amp; Settings
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Header Preview */}
            <div
              style={{
                ...getHeaderGradientStyle(uPrimaryColor),
                borderTopColor: uAccentColor,
              }}
              className="mt-4 rounded-xl border-t-4 p-4 text-white shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UniversityBrandMark
                    state={state}
                    overrideLogoUrl={uLogoUrl}
                    overrideShortName={uShortName || deriveShortName(uName)}
                    overrideAccentColor={uAccentColor}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-extrabold text-white">
                      {uName.trim() || 'University Name'}
                    </p>
                    <p className="truncate text-[11px] font-medium text-amber-200/90">
                      {uTagline.trim() || 'University Academic Scheduling ERP'}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold">
                  {uTerm.trim() || 'Fall 2026'}
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveSettings} className="mt-5 space-y-4">
              {/* Logo Upload & URL */}
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0F294A]">
                    University Logo (Displayed in Portals, Mobile &amp; Printed PDFs)
                  </span>
                  {uLogoUrl && (
                    <button
                      type="button"
                      onClick={() => setULogoUrl('')}
                      className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Remove Logo
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{uLogoBusy ? 'Processing...' : 'Upload Logo (PNG / JPG / SVG)'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleLogoFileChange}
                      className="sr-only"
                    />
                  </label>
                  <input
                    type="url"
                    value={uLogoUrl.startsWith('data:') ? '' : uLogoUrl}
                    onChange={(e) => {
                      setULogoUrl(e.target.value);
                      setUError(null);
                    }}
                    placeholder={
                      uLogoUrl.startsWith('data:')
                        ? 'Uploaded logo ready (or paste HTTPS URL)'
                        : 'Or paste https://... logo URL'
                    }
                    className="flex-1 min-w-[180px] min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    University / Institution Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={uName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUName(val);
                      setUError(null);
                    }}
                    placeholder="e.g. National University of Sciences"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Short Code (2–8)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={8}
                    value={uShortName}
                    onChange={(e) => {
                      setUShortName(e.target.value.toUpperCase());
                      setUError(null);
                    }}
                    placeholder="e.g. NUST"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-extrabold uppercase text-[#0F294A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Portal Subtitle / Tagline
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={uTagline}
                  onChange={(e) => {
                    setUTagline(e.target.value);
                    setUError(null);
                  }}
                  placeholder="e.g. Official Academic Scheduling & Timetable Portal"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              {/* Quick University Color Presets */}
              <div>
                <span className="block text-xs font-bold text-slate-700 mb-1.5">
                  Theme Color Palette
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {BRAND_COLOR_PRESETS.map((preset) => {
                    const active =
                      uPrimaryColor.toUpperCase() === preset.primaryColor &&
                      uAccentColor.toUpperCase() === preset.accentColor;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setUPrimaryColor(preset.primaryColor);
                          setUAccentColor(preset.accentColor);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1D4ED8] bg-blue-50 text-[#0F294A]'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: preset.primaryColor }}
                          className="h-3 w-3 rounded-full"
                        />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                  <div className="flex items-center gap-2 ml-auto">
                    <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
                      Header
                      <input
                        type="color"
                        value={uPrimaryColor}
                        onChange={(e) => setUPrimaryColor(e.target.value.toUpperCase())}
                        className="h-7 w-7 rounded border border-slate-300 cursor-pointer"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
                      Accent
                      <input
                        type="color"
                        value={uAccentColor}
                        onChange={(e) => setUAccentColor(e.target.value.toUpperCase())}
                        className="h-7 w-7 rounded border border-slate-300 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Academic Term
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={40}
                    value={uTerm}
                    onChange={(e) => {
                      setUTerm(e.target.value);
                      setUError(null);
                    }}
                    placeholder="e.g. Fall 2026"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Total Semesters (2–12)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={12}
                    required
                    value={uSemesters}
                    onChange={(e) => setUSemesters(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Max Students / Section
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={150}
                    required
                    value={uMaxCapacity}
                    onChange={(e) => setUMaxCapacity(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#0F294A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Semester Start Date
                  </label>
                  <input
                    type="date"
                    value={uSemStart}
                    onChange={(e) => setUSemStart(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F172A] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Semester End Date
                  </label>
                  <input
                    type="date"
                    value={uSemEnd}
                    onChange={(e) => setUSemEnd(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0F172A] tabular-nums"
                  />
                </div>
              </div>

              {/* SaaS Subscription Plan & Multi-Campus Quotas */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0F294A]">
                    SaaS Institutional Subscription &amp; Plan Limits
                  </span>
                  <select
                    value={uSaasStatus}
                    onChange={(e) =>
                      setUSaasStatus(e.target.value as 'Active' | 'Trial' | 'Suspended')
                    }
                    className="rounded-lg border border-blue-200 bg-white px-2 py-1 text-[11px] font-bold text-[#0F294A]"
                  >
                    <option value="Active">Status: Active</option>
                    <option value="Trial">Status: Trial</option>
                    <option value="Suspended">Status: Suspended</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['Starter', 'Pro', 'Enterprise'] as const).map((tier) => {
                    const active = uSaasTier === tier;
                    const desc =
                      tier === 'Enterprise'
                        ? '25 Campuses · 60 Depts'
                        : tier === 'Pro'
                        ? '6 Campuses · 20 Depts'
                        : '2 Campuses · 6 Depts';
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setUSaasTier(tier)}
                        className={`rounded-xl border p-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0F294A] bg-[#0F294A] text-white'
                            : 'border-slate-200 bg-white text-[#0F294A] hover:border-[#1D4ED8]'
                        }`}
                      >
                        <p className="text-xs font-extrabold">{tier}</p>
                        <p className={`text-[10px] ${active ? 'text-amber-200' : 'text-slate-500'}`}>
                          {desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {uError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {uError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={uSaving}
                  onClick={() => setSettingsModalOpen(false)}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uSaving || uLogoBusy}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  {uSaving ? 'Saving...' : 'Save Settings & SaaS Rules'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Multi-Campus Add/Edit Modal */}
      {campusModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                {campusModal.editing ? 'Edit Campus' : 'Add New Campus'}
              </h2>
              <button
                type="button"
                onClick={() => setCampusModal({ open: false })}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCampus} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Code</label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={camCode}
                    onChange={(e) => setCamCode(e.target.value.toUpperCase())}
                    placeholder="LHR-02"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono text-xs font-bold uppercase"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Campus Name</label>
                  <input
                    type="text"
                    required
                    value={camName}
                    onChange={(e) => setCamName(e.target.value)}
                    placeholder="e.g. City Engineering Campus"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs font-semibold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">City / Region</label>
                <input
                  type="text"
                  required
                  value={camCity}
                  onChange={(e) => setCamCity(e.target.value)}
                  placeholder="e.g. Lahore"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Address (Optional)</label>
                <input
                  type="text"
                  value={camAddress}
                  onChange={(e) => setCamAddress(e.target.value)}
                  placeholder="Sector / Avenue"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs font-medium"
                />
              </div>
              {camError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {camError}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCampusModal({ open: false })}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={camSaving}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                >
                  {camSaving ? 'Saving...' : 'Save Campus'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dynamic Shift & Lecture Duration Configurator Modal */}
      {shiftModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                  University Shift Timings &amp; Lecture Duration
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShiftModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Configure Morning &amp; Evening campus windows and custom lecture length (default: 50 minutes). All schedules, rooms, and portals update dynamically.
            </p>

            <form onSubmit={handleSaveShiftSettings} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5">
                  <p className="text-xs font-extrabold text-[#0F294A]">Morning Shift Window</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Start Time</label>
                      <input
                        type="time"
                        required
                        value={sMorningStart}
                        onChange={(e) => setSMorningStart(e.target.value)}
                        className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">End Time</label>
                      <input
                        type="time"
                        required
                        value={sMorningEnd}
                        onChange={(e) => setSMorningEnd(e.target.value)}
                        className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A] tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5">
                  <p className="text-xs font-extrabold text-[#0F294A]">Evening Shift Window</p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Start Time</label>
                      <input
                        type="time"
                        required
                        value={sEveningStart}
                        onChange={(e) => setSEveningStart(e.target.value)}
                        className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">End Time</label>
                      <input
                        type="time"
                        required
                        value={sEveningEnd}
                        onChange={(e) => setSEveningEnd(e.target.value)}
                        className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F172A] tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Lecture Duration (Min · Default 50)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={180}
                    required
                    value={sLectureDur}
                    onChange={(e) => setSLectureDur(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-extrabold text-[#0F294A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[
                      { label: '45m', val: 45 },
                      { label: '50m', val: 50 },
                      { label: '1.5h (90m)', val: 90 },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() => setSLectureDur(preset.val)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                          sLectureDur === preset.val
                            ? 'bg-[#0F294A] text-white'
                            : 'border border-slate-300 bg-white text-slate-600 hover:border-[#1D4ED8]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Break Between Lectures (Min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={sBreakMin}
                    onChange={(e) => setSBreakMin(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Max Class Capacity / Section
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={150}
                    required
                    value={sMaxCapacity}
                    onChange={(e) => setSMaxCapacity(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-extrabold text-[#1D4ED8] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] font-medium text-slate-500">
                    Auto-splits Section B/C on paid admissions
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5">
                <p className="text-xs font-extrabold text-[#0F294A] mb-2">
                  Live Dynamic Slot Preview ({previewShiftSlots.length} Daily Slots)
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {previewShiftSlots.map((slot) => (
                    <div
                      key={slot.index}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px]"
                    >
                      <p className="font-bold text-[#1D4ED8]">{slot.shift} #{slot.index + 1}</p>
                      <p className="font-mono font-bold text-[#0F294A] tabular-nums mt-0.5">{slot.label}</p>
                    </div>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-[#0F294A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sRegenerateOnSave}
                  onChange={(e) => setSRegenerateOnSave(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0F294A]"
                />
                Automatically regenerate conflict-free university timetable using new shift timings
              </label>

              {sShiftError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {sShiftError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={sSavingShifts}
                  onClick={() => setShiftModalOpen(false)}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sSavingShifts}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {sSavingShifts ? 'Applying Shifts...' : 'Save Shift Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal (Teachers / Subjects) */}
      {bulkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                  Bulk CSV Import — {bulkModal === 'teachers' ? 'Faculty Teachers' : 'Subjects & Cohorts'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setBulkModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmBulkImport} className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
                <div className="text-xs text-slate-600">
                  {bulkModal === 'teachers'
                    ? 'Columns: employeeCode, name, email, qualification, department, shift, maxLecturesPerDay, maxLecturesPerWeek'
                    : 'Columns: code, name, department, category, semester, section, shift, enrolledStudents, lecturesPerWeek, isLab, labHoursPerWeek, teacher'}
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadSampleCsv(bulkModal)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#0F294A] hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download Sample CSV
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Upload .csv File
                </label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileUpload}
                  className="block w-full text-xs font-medium text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0F294A] file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-[#1D4ED8] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    Or Paste CSV Rows Directly
                  </label>
                  <span className="font-mono text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                    {parsedCsvPreviewCount} valid row(s) detected
                  </span>
                </div>
                <textarea
                  rows={6}
                  value={csvText}
                  onChange={(e) => {
                    setCsvText(e.target.value);
                    setCsvError(null);
                  }}
                  placeholder={
                    bulkModal === 'teachers'
                      ? 'employeeCode,name,email,qualification,department,shift,maxLecturesPerDay,maxLecturesPerWeek\nTCH-CS-99,Dr. Usman Tariq,usman.tariq@campusgrid.edu,PhD AI,CS,Morning,3,12'
                      : 'code,name,department,category,semester,section,shift,enrolledStudents,lecturesPerWeek,isLab,labHoursPerWeek,teacher\nGEN-101,Fahm-e-Quran,CS,General Education,1,A,Morning,48,2,false,0,TBA'
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              {csvError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {csvError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={csvImporting}
                  onClick={() => setBulkModal(null)}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={csvImporting || parsedCsvPreviewCount === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {csvImporting ? 'Importing...' : `Import ${parsedCsvPreviewCount || ''} Rows`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Add / Edit Class Modal */}
      {classModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                  {classModal.editing ? 'Edit Class' : 'Create New Class'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setClassModal({ open: false })}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveClass} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Department</label>
                <select
                  value={cDept}
                  disabled={Boolean(classModal.editing || (scopedDeptIds && scopedDeptIds.length === 1))}
                  onChange={(e) => setCDept(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] disabled:bg-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                >
                  {visibleDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Program</label>
                <input
                  type="text"
                  required
                  value={cProgram}
                  onChange={(e) => setCProgram(e.target.value)}
                  placeholder="e.g. BS IT, BS Computer Science"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Class Title</label>
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="e.g. BS IT 5th Semester"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#0F294A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Semester</label>
                  <select
                    value={cSem}
                    onChange={(e) => setCSem(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {Array.from({ length: semestersCount }, (_, i) => i + 1).map((sem) => (
                      <option key={sem} value={sem}>
                        Semester {sem}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Shift</label>
                  <select
                    value={cShift}
                    onChange={(e) => setCShift(e.target.value as ShiftType)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="Morning">Morning</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>
              </div>

              {!classModal.editing && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Initial Sections (comma-separated, e.g. A, B, C)
                  </label>
                  <input
                    type="text"
                    value={cInitSections}
                    onChange={(e) => setCInitSections(e.target.value)}
                    placeholder="A, B, C"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              )}

              {cError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {cError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={cSaving}
                  onClick={() => setClassModal({ open: false })}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={cSaving}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  {cSaving ? 'Saving...' : classModal.editing ? 'Save Class' : 'Create Class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Section Modal */}
      {sectionModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                  {sectionModal.editing ? 'Edit Section' : 'Add Section'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSectionModal({ open: false })}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSection} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Section Name (e.g. A, B, C)
                </label>
                <input
                  type="text"
                  required
                  maxLength={12}
                  value={secName}
                  onChange={(e) => setSecName(e.target.value.toUpperCase())}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Student Capacity / Seat Count
                </label>
                <input
                  type="number"
                  min={5}
                  max={250}
                  required
                  value={secSeats}
                  onChange={(e) => setSecSeats(Number(e.target.value))}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              {secError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {secError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={secSaving}
                  onClick={() => setSectionModal({ open: false })}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={secSaving}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                >
                  {secSaving ? 'Saving...' : sectionModal.editing ? 'Save Section' : 'Add Section'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link Existing Course from Any Department Modal */}
      {linkModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 className="h-5 w-5 text-[#D97706]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                    Link Course from Any Department (HEC Cross-Departmental Mapping)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pick any compulsory, general education, or supporting course from any department and schedule it into your target department&apos;s semester.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLinkedSubject} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Search &amp; Pick Source Course (Across All University Departments)
                </label>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={linkSearch}
                    onChange={(e) => setLinkSearch(e.target.value)}
                    placeholder="Search e.g. Fahm-e-Quran, Probability & Statistics, System & Network Administration, English..."
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <select
                  value={linkSourceId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setLinkSourceId(id);
                    const src = subjects.find((s) => s.id === id);
                    if (src && src.teacherId) setLinkTeacherId(src.teacherId);
                  }}
                  required
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                >
                  {subjects
                    .filter((s) => {
                      const q = linkSearch.trim().toLowerCase();
                      if (!q) return true;
                      const parentLbl = getParentDepartmentLabel(
                        s.parentDepartmentId,
                        departments,
                        s.departmentId
                      ).toLowerCase();
                      return (
                        s.name.toLowerCase().includes(q) ||
                        s.code.toLowerCase().includes(q) ||
                        parentLbl.includes(q) ||
                        (deptMap.get(s.departmentId)?.code.toLowerCase().includes(q) ?? false)
                      );
                    })
                    .slice(0, 180)
                    .map((s) => {
                      const parentLbl = getParentDepartmentLabel(
                        s.parentDepartmentId,
                        departments,
                        s.departmentId
                      );
                      const deptCode = deptMap.get(s.departmentId)?.code || s.departmentId;
                      return (
                        <option key={s.id} value={s.id}>
                          [{s.code}] {s.name} — Offered by: {parentLbl} (In {deptCode} Sem {s.semester} · {s.isLab ? 'Theory+Lab' : 'Theory'})
                        </option>
                      );
                    })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Target Department
                  </label>
                  <select
                    value={linkTargetDept}
                    disabled={Boolean(scopedDeptIds && scopedDeptIds.length === 1)}
                    onChange={(e) => {
                      setLinkTargetDept(e.target.value);
                      setLinkClassId('');
                      setLinkSectionId('');
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-[#0F172A] disabled:bg-slate-100 focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {visibleDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Target Semester
                  </label>
                  <select
                    value={linkSem}
                    onChange={(e) => setLinkSem(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {Array.from({ length: semestersCount }, (_, i) => i + 1).map((sem) => (
                      <option key={sem} value={sem}>
                        Sem {sem}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Target Shift
                  </label>
                  <select
                    value={linkShift}
                    onChange={(e) => setLinkShift(e.target.value as ShiftType)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="Morning">Morning</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Section
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    value={linkSection}
                    onChange={(e) => setLinkSection(e.target.value.toUpperCase())}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-bold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Faculty Assignment (All {teachers.length} Faculty Across All Departments)
                  </label>
                  <span className="text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                    {filteredTeachersForLinkModal.length} matching
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    value={linkTeacherDeptFilter}
                    onChange={(e) => setLinkTeacherDeptFilter(e.target.value)}
                    aria-label="Filter faculty by department in link modal"
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F294A] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="all">All Departments ({teachers.length} Faculty)</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name} ({teachers.filter((t) => t.departmentId === d.id).length})
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={linkTeacherSearch}
                      onChange={(e) => setLinkTeacherSearch(e.target.value)}
                      placeholder="Search teacher name, ID, degree..."
                      className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>
                <select
                  value={linkTeacherId}
                  onChange={(e) => setLinkTeacherId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                >
                  <option value="">TBA / Visiting Faculty (Assign Later)</option>
                  {departments.map((dept) => {
                    const deptTeachers = filteredTeachersForLinkModal.filter(
                      (t) => t.departmentId === dept.id
                    );
                    if (deptTeachers.length === 0) return null;
                    return (
                      <optgroup
                        key={dept.id}
                        label={`${dept.code} — ${dept.name} (${deptTeachers.length})`}
                      >
                        {deptTeachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            [{dept.code}] {t.name} ({formatTeacherShiftText(t.shift)})
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </div>

              {linkError && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
                >
                  {linkError}
                </p>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={linkSaving}
                  onClick={() => setLinkModalOpen(false)}
                  className="rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={linkSaving}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-xs hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  {linkSaving ? 'Linking...' : 'Link Course to Target Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
