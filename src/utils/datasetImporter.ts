import {
  DEFAULT_SHIFT_CONFIG,
  type AcademicClass,
  type AdmissionApplication,
  type ClassSection,
  type Department,
  type ExamNotification,
  type FeedbackWindowConfig,
  type NoticeItem,
  type Room,
  type RoomType,
  type ShiftConfig,
  type ShiftType,
  type StudentAccount,
  type Subject,
  type SubjectCategory,
  type Teacher,
  type TeacherShift,
  type TimetableEntry,
  type UnscheduledSubjectWarning,
} from '../types/timetable.ts';
import {
  DEFAULT_STUDENT_PASSWORD_HINT,
  normalizeShiftConfig,
  runAutomatedMeritSelectionEngine,
} from './erpEngine.ts';
import { generateTimetable } from './scheduler.ts';
import { computeStudentRollPassword } from './credentials.ts';

export type DatasetEntityCategory =
  | 'auto'
  | 'departments'
  | 'classes'
  | 'teachers'
  | 'rooms'
  | 'subjects'
  | 'admissions'
  | 'students'
  | 'exams'
  | 'notices';

export interface ParsedDatasetBundle {
  universityName?: string;
  academicTerm?: string;
  shiftConfig?: Partial<ShiftConfig>;
  feedbackWindow?: Partial<FeedbackWindowConfig>;
  departments: Array<Partial<Department>>;
  classes: Array<Partial<AcademicClass> & { department?: string; section?: string; maxCapacity?: number; seats?: number }>;
  sections: Array<Partial<ClassSection> & { department?: string; semester?: number; shift?: ShiftType }>;
  teachers: Array<Partial<Teacher> & { department?: string }>;
  rooms: Array<Partial<Room> & { department?: string }>;
  subjects: Array<Partial<Subject> & { department?: string; teacher?: string; teacherNameOrCode?: string }>;
  admissions: Array<Partial<AdmissionApplication> & { department?: string; transcript?: boolean; idCard?: boolean; photo?: boolean; documentsVerified?: boolean }>;
  students: Array<Partial<StudentAccount> & { department?: string; password?: string }>;
  examNotifications: Array<Partial<ExamNotification> & { department?: string }>;
  notices: Array<Partial<NoticeItem> & { department?: string }>;
}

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

export function parseCsvRecords(csvText: string): Array<Record<string, string>> {
  const cleaned = (csvText || '').replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const rawHeaders = parseCsvLine(lines[0]);
  const normalizedHeaders = rawHeaders.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = parseCsvLine(lines[i]);
    if (vals.every((v) => !v)) continue;
    const obj: Record<string, string> = {};
    normalizedHeaders.forEach((normKey, idx) => {
      const rawKey = rawHeaders[idx]?.trim() || normKey;
      const val = vals[idx] ?? '';
      obj[normKey] = val;
      if (rawKey) obj[rawKey] = val;
    });
    rows.push(obj);
  }
  return rows;
}

function pick(row: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
      return row[key];
    }
    const norm = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (row[norm] !== undefined && row[norm] !== null && String(row[norm]).trim() !== '') {
      return row[norm];
    }
  }
  return undefined;
}

function toBool(v: unknown, fallback = false): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (['true', '1', 'yes', 'y', 'verified', 'complete', 'ok'].includes(s)) return true;
    if (['false', '0', 'no', 'n', 'missing', 'incomplete'].includes(s)) return false;
  }
  return fallback;
}

export function detectRowCategory(rows: Array<Record<string, unknown>>): DatasetEntityCategory {
  if (rows.length === 0) return 'auto';
  const keys = new Set<string>();
  for (const row of rows.slice(0, 5)) {
    for (const k of Object.keys(row)) {
      keys.add(k.toLowerCase().replace(/[^a-z0-9]/g, ''));
    }
  }
  if (keys.has('feestatus') || keys.has('challannumber') || (keys.has('rollnumber') && !keys.has('marksobtained'))) {
    return 'students';
  }
  if (keys.has('marksobtained') || keys.has('percentage') || keys.has('applicationcode') || keys.has('cnicorid') || keys.has('cnic')) {
    return 'admissions';
  }
  if (keys.has('examdate') || keys.has('roomorhall') || keys.has('examtype')) {
    return 'exams';
  }
  if (keys.has('body') && (keys.has('category') || keys.has('audience'))) {
    return 'notices';
  }
  if (keys.has('lecturesperweek') || keys.has('credithours') || keys.has('islab') || (keys.has('code') && keys.has('semester'))) {
    return 'subjects';
  }
  if (keys.has('employeecode') || keys.has('maxlecturesperday') || keys.has('qualification')) {
    return 'teachers';
  }
  if (keys.has('capacity') || keys.has('building') || keys.has('roomtype')) {
    return 'rooms';
  }
  if (keys.has('program') || (keys.has('semester') && keys.has('section') && !keys.has('rollnumber'))) {
    return 'classes';
  }
  if (keys.has('faculty') && keys.has('code')) {
    return 'departments';
  }
  return 'subjects';
}

function normCodeKey(val: unknown): string {
  return String(val ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

function normTextKey(val: unknown): string {
  return String(val ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function mapDeptRow(row: Record<string, unknown>): Partial<Department> {
  const code = normCodeKey(pick(row, 'code', 'departmentCode', 'deptCode'));
  const name = String(pick(row, 'name', 'departmentName', 'title') || code).trim().replace(/\s+/g, ' ');
  const facRaw = String(pick(row, 'faculty') || 'Science').trim().toLowerCase();
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    code: code || name.slice(0, 4).toUpperCase(),
    name,
    faculty: facRaw === 'arts' ? 'Arts' : 'Science',
  };
}

function mapTeacherRow(row: Record<string, unknown>): ParsedDatasetBundle['teachers'][number] {
  const shiftRaw = String(pick(row, 'shift', 'teachingShift') || 'Both').trim().toLowerCase();
  const shift: TeacherShift =
    shiftRaw === 'morning' ? 'Morning' : shiftRaw === 'evening' ? 'Evening' : 'Both';
  const prefSubRaw = pick(row, 'preferredSubjects', 'subjects');
  const preferredSubjects = Array.isArray(prefSubRaw)
    ? prefSubRaw.map(String)
    : typeof prefSubRaw === 'string'
    ? prefSubRaw.split(/[;|,]/).map((s) => s.trim()).filter(Boolean)
    : undefined;
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    employeeCode: normCodeKey(pick(row, 'employeeCode', 'empCode', 'code')),
    name: String(pick(row, 'name', 'fullName', 'teacherName') || '').trim().replace(/\s+/g, ' '),
    email: pick(row, 'email') ? String(pick(row, 'email')).trim().toLowerCase() : undefined,
    qualification: pick(row, 'qualification', 'degree')
      ? String(pick(row, 'qualification', 'degree')).trim()
      : 'MS / MPhil',
    departmentId: pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined,
    department: String(pick(row, 'department', 'departmentCode', 'dept', 'departmentId') || 'CS').trim(),
    shift,
    maxLecturesPerDay: Number(pick(row, 'maxLecturesPerDay', 'maxPerDay')) || 4,
    maxLecturesPerWeek: Number(pick(row, 'maxLecturesPerWeek', 'maxPerWeek')) || (shift === 'Both' ? 16 : 12),
    maxCreditHoursPerSemester: pick(row, 'maxCreditHoursPerSemester', 'maxCreditHours')
      ? Math.max(3, Math.min(24, Number(pick(row, 'maxCreditHoursPerSemester', 'maxCreditHours'))))
      : undefined,
    preferredSubjects,
  };
}

function mapRoomRow(row: Record<string, unknown>): ParsedDatasetBundle['rooms'][number] {
  const typeRaw = String(pick(row, 'type', 'roomType') || 'Lecture Hall').trim().toLowerCase();
  const type: RoomType = typeRaw.includes('computer')
    ? 'Computer Lab'
    : typeRaw.includes('physics')
    ? 'Physics Lab'
    : typeRaw.includes('lab')
    ? 'Lab'
    : 'Lecture Hall';
  const rawDeptId = pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined;
  const rawDept = pick(row, 'department', 'departmentCode', 'dept')
    ? String(pick(row, 'department', 'departmentCode', 'dept')).trim()
    : undefined;
  const cleanDeptId =
    rawDeptId && !['shared', 'all', 'none', 'university'].includes(rawDeptId.toLowerCase())
      ? rawDeptId
      : undefined;
  const cleanDept =
    rawDept && !['shared', 'all', 'none', 'university'].includes(rawDept.toLowerCase())
      ? rawDept
      : undefined;
  const roomCode = normCodeKey(pick(row, 'code', 'roomCode'));
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    code: roomCode,
    name: String(pick(row, 'name', 'roomName') || roomCode || '').trim().replace(/\s+/g, ' '),
    type,
    capacity: Math.max(10, Number(pick(row, 'capacity', 'seats')) || 50),
    building: String(pick(row, 'building', 'block') || 'Academic Block A').trim(),
    departmentId: cleanDeptId,
    department: cleanDept,
    isOperational: pick(row, 'isOperational') !== undefined ? toBool(pick(row, 'isOperational'), true) : true,
  };
}

function mapSubjectRow(row: Record<string, unknown>): ParsedDatasetBundle['subjects'][number] {
  const shiftRaw = String(pick(row, 'shift') || 'Morning').trim().toLowerCase();
  const shift: ShiftType = shiftRaw === 'evening' ? 'Evening' : 'Morning';
  const catRaw = String(pick(row, 'subjectCategory', 'category') || 'Core').trim();
  const allowedCats: SubjectCategory[] = [
    'Core',
    'General Education',
    'Arts & Humanities',
    'Math & Science',
    'Interdisciplinary',
  ];
  const subjectCategory = allowedCats.find((c) => c.toLowerCase() === catRaw.toLowerCase()) || 'Core';
  const rawFormat = pick(row, 'hecCreditFormat', 'creditFormat', 'creditsFormat')
    ? String(pick(row, 'hecCreditFormat', 'creditFormat', 'creditsFormat')).trim()
    : '';
  const fmtMatch = rawFormat.match(/^(\d+)\+(\d+)$/);
  const parsedTheory = fmtMatch ? Number(fmtMatch[1]) : pick(row, 'theoryCredits') !== undefined ? Number(pick(row, 'theoryCredits')) : undefined;
  const parsedLabCr = fmtMatch ? Number(fmtMatch[2]) : pick(row, 'labCredits') !== undefined ? Number(pick(row, 'labCredits')) : undefined;
  const isLab =
    toBool(pick(row, 'isLab', 'lab'), false) || (parsedLabCr !== undefined && parsedLabCr > 0);
  const lecturesPerWeek = Math.max(
    1,
    Math.min(
      6,
      Number(pick(row, 'lecturesPerWeek', 'creditHours', 'hours')) ||
        (parsedTheory !== undefined || parsedLabCr !== undefined
          ? Math.max(1, (parsedTheory || 0) + (parsedLabCr || 0))
          : 3)
    )
  );
  const labHoursPerWeek = isLab
    ? Math.max(
        1,
        Math.min(
          lecturesPerWeek,
          Number(pick(row, 'labHoursPerWeek', 'labHours')) || (parsedLabCr && parsedLabCr > 0 ? parsedLabCr : 1)
        )
      )
    : undefined;
  const theoryCredits =
    parsedTheory !== undefined
      ? Math.max(0, parsedTheory)
      : Math.max(0, lecturesPerWeek - (labHoursPerWeek || 0));
  const labCredits = parsedLabCr !== undefined ? Math.max(0, parsedLabCr) : labHoursPerWeek || 0;
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    code: normCodeKey(pick(row, 'code', 'subjectCode', 'courseCode')),
    name: String(pick(row, 'name', 'subjectName', 'courseName', 'title') || '').trim().replace(/\s+/g, ' '),
    departmentId: pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined,
    department: String(pick(row, 'department', 'departmentCode', 'dept', 'departmentId') || 'CS').trim(),
    semester: Math.max(1, Math.min(12, Number(pick(row, 'semester', 'sem')) || 1)),
    section: normCodeKey(pick(row, 'section', 'sec') || 'A') || 'A',
    shift,
    enrolledStudents: Math.max(5, Math.min(250, Number(pick(row, 'enrolledStudents', 'students', 'seats')) || (isLab ? 32 : 40))),
    lecturesPerWeek,
    isLab,
    labHoursPerWeek,
    hecCreditFormat: fmtMatch ? `${theoryCredits}+${labCredits}` : `${theoryCredits}+${labCredits}`,
    theoryCredits,
    labCredits,
    creditHours: Math.max(1, theoryCredits + labCredits),
    subjectCategory,
    teacherId: pick(row, 'teacherId') ? String(pick(row, 'teacherId')).trim() : undefined,
    teacherNameOrCode: pick(row, 'teacherNameOrCode', 'teacher', 'teacherName', 'instructor')
      ? String(pick(row, 'teacherNameOrCode', 'teacher', 'teacherName', 'instructor')).trim().replace(/\s+/g, ' ')
      : undefined,
  };
}

function mapClassRow(row: Record<string, unknown>): ParsedDatasetBundle['classes'][number] {
  const shiftRaw = String(pick(row, 'shift') || 'Morning').trim().toLowerCase();
  const shift: ShiftType = shiftRaw === 'evening' ? 'Evening' : 'Morning';
  const dept = String(pick(row, 'department', 'departmentCode', 'dept', 'departmentId') || 'CS').trim();
  const semester = Math.max(1, Math.min(12, Number(pick(row, 'semester', 'sem')) || 1));
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    departmentId: pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined,
    department: dept,
    program: String(pick(row, 'program') || `BS ${dept}`).trim(),
    name: String(pick(row, 'name', 'className') || `BS ${dept} Sem ${semester} (${shift})`).trim().replace(/\s+/g, ' '),
    semester,
    shift,
    section: normCodeKey(pick(row, 'section', 'sections') || 'A') || 'A',
    maxCapacity: Number(pick(row, 'maxCapacity', 'capacity', 'seats')) || 40,
  };
}

function mapSectionRow(row: Record<string, unknown>): ParsedDatasetBundle['sections'][number] {
  const shiftRaw = String(pick(row, 'shift') || 'Morning').trim().toLowerCase();
  const shift: ShiftType = shiftRaw === 'evening' ? 'Evening' : 'Morning';
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    classId: pick(row, 'classId') ? String(pick(row, 'classId')).trim() : undefined,
    departmentId: pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined,
    department: String(pick(row, 'department', 'departmentCode', 'dept', 'departmentId') || 'CS').trim(),
    semester: Math.max(1, Math.min(12, Number(pick(row, 'semester', 'sem')) || 1)),
    shift,
    name: normCodeKey(pick(row, 'name', 'section') || 'A') || 'A',
    maxCapacity: Number(pick(row, 'maxCapacity', 'capacity', 'seats', 'enrolledStudents')) || 40,
    enrolledStudents: Number(pick(row, 'enrolledStudents', 'seats')) || 0,
  };
}

function mapExamRow(row: Record<string, unknown>): ParsedDatasetBundle['examNotifications'][number] {
  const typeRaw = String(pick(row, 'examType', 'type') || 'Midterm').trim();
  const examType: ExamNotification['examType'] =
    typeRaw.toLowerCase().includes('final')
      ? 'Final'
      : typeRaw.toLowerCase().includes('practical')
      ? 'Practical'
      : 'Midterm';
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    title: pick(row, 'title') ? String(pick(row, 'title')).trim() : undefined,
    examType,
    departmentId: pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined,
    department: String(pick(row, 'department', 'departmentCode', 'dept', 'departmentId') || 'CS').trim(),
    semester: Math.max(1, Math.min(12, Number(pick(row, 'semester', 'sem')) || 1)),
    section: pick(row, 'section', 'sec') ? normCodeKey(pick(row, 'section', 'sec')) : undefined,
    subjectCode: normCodeKey(pick(row, 'subjectCode', 'code', 'courseCode')),
    subjectName: pick(row, 'subjectName', 'name') ? String(pick(row, 'subjectName', 'name')).trim() : undefined,
    examDate: String(pick(row, 'examDate', 'date') || '').trim(),
    examTime: String(pick(row, 'examTime', 'time') || '09:00 AM - 11:00 AM').trim(),
    roomOrHall: String(pick(row, 'roomOrHall', 'room', 'hall') || 'Main Exam Hall').trim(),
    instructions: pick(row, 'instructions') ? String(pick(row, 'instructions')).trim() : undefined,
  };
}

function mapNoticeRow(row: Record<string, unknown>): ParsedDatasetBundle['notices'][number] {
  const catRaw = String(pick(row, 'category') || 'General').trim();
  const allowedCats: NoticeItem['category'][] = ['General', 'Academic', 'Exam', 'Fee', 'Admission'];
  const category = allowedCats.find((c) => c.toLowerCase() === catRaw.toLowerCase()) || 'General';
  const audRaw = String(pick(row, 'audience') || 'All').trim();
  const allowedAud: NoticeItem['audience'][] = ['All', 'Students', 'Teachers'];
  const audience = allowedAud.find((a) => a.toLowerCase() === audRaw.toLowerCase()) || 'All';
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    title: String(pick(row, 'title', 'subject') || '').trim(),
    body: String(pick(row, 'body', 'message', 'content') || '').trim(),
    category,
    audience,
    departmentId: pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined,
    department: pick(row, 'department', 'departmentCode', 'dept')
      ? String(pick(row, 'department', 'departmentCode', 'dept')).trim()
      : undefined,
    isPinned: toBool(pick(row, 'isPinned', 'pinned'), false),
  };
}

function mapAdmissionRow(row: Record<string, unknown>): ParsedDatasetBundle['admissions'][number] {
  const shiftRaw = String(pick(row, 'preferredShift', 'shift') || 'Morning').trim().toLowerCase();
  const preferredShift: ShiftType = shiftRaw === 'evening' ? 'Evening' : 'Morning';
  const rawTotal = Number(pick(row, 'totalMarks')) || 1100;
  const rawPct = pick(row, 'percentage', 'aggregate', 'merit');
  const rawObtained = pick(row, 'marksObtained', 'marks');
  const percentage =
    rawPct !== undefined
      ? Math.max(0, Math.min(100, Number(rawPct) || 0))
      : rawObtained !== undefined
      ? Math.round((Number(rawObtained) / Math.max(1, rawTotal)) * 10000) / 100
      : 0;
  const marksObtained =
    rawObtained !== undefined ? Number(rawObtained) : Math.round((percentage / 100) * rawTotal);

  const docsObj =
    row.documentsSubmitted && typeof row.documentsSubmitted === 'object'
      ? (row.documentsSubmitted as Record<string, unknown>)
      : null;
  const allDocsFlag = pick(row, 'documentsVerified', 'docsVerified', 'documentsComplete');
  const transcript =
    docsObj !== null
      ? toBool(docsObj.transcript, true)
      : toBool(pick(row, 'transcript'), allDocsFlag !== undefined ? toBool(allDocsFlag, true) : true);
  const idCard =
    docsObj !== null
      ? toBool(docsObj.idCard, true)
      : toBool(pick(row, 'idCard', 'cnicDoc'), allDocsFlag !== undefined ? toBool(allDocsFlag, true) : true);
  const photo =
    docsObj !== null
      ? toBool(docsObj.photo, true)
      : toBool(pick(row, 'photo'), allDocsFlag !== undefined ? toBool(allDocsFlag, true) : true);

  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    applicationCode: pick(row, 'applicationCode', 'appCode')
      ? String(pick(row, 'applicationCode', 'appCode')).trim()
      : undefined,
    fullName: String(pick(row, 'fullName', 'name', 'studentName', 'applicantName') || '').trim(),
    email: String(pick(row, 'email') || '').trim().toLowerCase(),
    phone: String(pick(row, 'phone', 'contact') || '').trim(),
    cnicOrId: String(pick(row, 'cnicOrId', 'cnic', 'nationalId') || '').trim(),
    departmentId: pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined,
    department: String(pick(row, 'department', 'departmentCode', 'dept', 'departmentId') || 'CS').trim(),
    preferredShift,
    marksObtained,
    totalMarks: rawTotal,
    percentage,
    minRequiredPercentage: Math.max(35, Math.min(95, Number(pick(row, 'minRequiredPercentage', 'cutoff')) || 60)),
    documentsSubmitted: { transcript, idCard, photo },
  };
}

function mapStudentRow(row: Record<string, unknown>): ParsedDatasetBundle['students'][number] {
  const shiftRaw = String(pick(row, 'shift') || 'Morning').trim().toLowerCase();
  const shift: ShiftType = shiftRaw === 'evening' ? 'Evening' : 'Morning';
  const feeRaw = String(pick(row, 'feeStatus', 'fee') || 'Unpaid').trim().toLowerCase();
  const feeStatus = feeRaw === 'paid' || feeRaw === 'cleared' ? 'Paid' : 'Unpaid';
  return {
    id: pick(row, 'id') ? String(pick(row, 'id')).trim() : undefined,
    rollNumber: String(pick(row, 'rollNumber', 'rollNo', 'roll') || '').trim().toUpperCase(),
    name: String(pick(row, 'name', 'fullName', 'studentName') || '').trim(),
    email: String(pick(row, 'email') || '').trim().toLowerCase(),
    departmentId: pick(row, 'departmentId') ? String(pick(row, 'departmentId')).trim() : undefined,
    department: String(pick(row, 'department', 'departmentCode', 'dept', 'departmentId') || 'CS').trim(),
    semester: Math.max(1, Math.min(12, Number(pick(row, 'semester', 'sem')) || 1)),
    section: String(pick(row, 'section', 'sec') || 'A').trim().toUpperCase(),
    shift,
    feeStatus,
    feeAmount: Number(pick(row, 'feeAmount', 'amount')) || 78500,
    feeDueDate: String(pick(row, 'feeDueDate', 'dueDate') || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)),
    challanNumber: pick(row, 'challanNumber', 'challan')
      ? String(pick(row, 'challanNumber', 'challan')).trim()
      : undefined,
    password: pick(row, 'password') ? String(pick(row, 'password')) : undefined,
  };
}

export function guessCategoryFromFileName(fileName: string): DatasetEntityCategory {
  const lower = fileName.toLowerCase();
  if (lower.includes('department') || /(^|[^a-z])depts?([^a-z]|$)/.test(lower)) return 'departments';
  if (lower.includes('class') || lower.includes('section')) return 'classes';
  if (lower.includes('teacher') || lower.includes('faculty') || lower.includes('instructor')) return 'teachers';
  if (lower.includes('room') || lower.includes('lab') || lower.includes('hall')) return 'rooms';
  if (lower.includes('admission') || lower.includes('applicant') || lower.includes('merit')) return 'admissions';
  if (lower.includes('student') || lower.includes('enroll') || lower.includes('fee')) return 'students';
  if (lower.includes('exam') || lower.includes('datesheet')) return 'exams';
  if (lower.includes('notice') || lower.includes('announce')) return 'notices';
  if (lower.includes('subject') || lower.includes('course')) return 'subjects';
  return 'auto';
}

export function combineParsedDatasetBundles(bundles: ParsedDatasetBundle[]): ParsedDatasetBundle {
  const combined: ParsedDatasetBundle = {
    departments: [],
    classes: [],
    sections: [],
    teachers: [],
    rooms: [],
    subjects: [],
    admissions: [],
    students: [],
    examNotifications: [],
    notices: [],
  };
  for (const b of bundles) {
    if (b.universityName) combined.universityName = b.universityName;
    if (b.academicTerm) combined.academicTerm = b.academicTerm;
    if (b.shiftConfig) combined.shiftConfig = b.shiftConfig;
    if (b.feedbackWindow) combined.feedbackWindow = b.feedbackWindow;
    combined.departments.push(...b.departments);
    combined.classes.push(...b.classes);
    combined.sections.push(...b.sections);
    combined.teachers.push(...b.teachers);
    combined.rooms.push(...b.rooms);
    combined.subjects.push(...b.subjects);
    combined.admissions.push(...b.admissions);
    combined.students.push(...b.students);
    combined.examNotifications.push(...b.examNotifications);
    combined.notices.push(...b.notices);
  }
  return combined;
}

export function normalizeDatasetInput(
  rawInput: unknown,
  forcedCategory: DatasetEntityCategory = 'auto',
  fileNameHint?: string
): { bundle: ParsedDatasetBundle; detectedSummary: string } {
  const empty: ParsedDatasetBundle = {
    departments: [],
    classes: [],
    sections: [],
    teachers: [],
    rooms: [],
    subjects: [],
    admissions: [],
    students: [],
    examNotifications: [],
    notices: [],
  };

  let rowsToClassify: Array<Record<string, unknown>> | null = null;
  let rootObj: Record<string, unknown> | null = null;

  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      const parsedJson = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsedJson)) {
        rowsToClassify = parsedJson.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
      } else if (parsedJson && typeof parsedJson === 'object') {
        rootObj = parsedJson as Record<string, unknown>;
      }
    } else {
      rowsToClassify = parseCsvRecords(trimmed);
    }
  } else if (Array.isArray(rawInput)) {
    rowsToClassify = rawInput.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  } else if (rawInput && typeof rawInput === 'object') {
    const candidate = rawInput as Record<string, unknown>;
    if (candidate.state && typeof candidate.state === 'object') {
      rootObj = candidate.state as Record<string, unknown>;
    } else {
      rootObj = candidate;
    }
  }

  if (rowsToClassify) {
    let cat = forcedCategory;
    if (cat === 'auto') {
      const headerCat = detectRowCategory(rowsToClassify);
      const fileCat = fileNameHint ? guessCategoryFromFileName(fileNameHint) : 'auto';
      // Trust explicit filename hint when header heuristics only returned the generic fallback
      cat = headerCat === 'subjects' && fileCat !== 'auto' ? fileCat : headerCat;
    }
    if (cat === 'departments') empty.departments = rowsToClassify.map(mapDeptRow);
    else if (cat === 'classes') empty.classes = rowsToClassify.map(mapClassRow);
    else if (cat === 'teachers') empty.teachers = rowsToClassify.map(mapTeacherRow);
    else if (cat === 'rooms') empty.rooms = rowsToClassify.map(mapRoomRow);
    else if (cat === 'admissions') empty.admissions = rowsToClassify.map(mapAdmissionRow);
    else if (cat === 'students') empty.students = rowsToClassify.map(mapStudentRow);
    else if (cat === 'exams') empty.examNotifications = rowsToClassify.map(mapExamRow);
    else if (cat === 'notices') empty.notices = rowsToClassify.map(mapNoticeRow);
    else empty.subjects = rowsToClassify.map(mapSubjectRow);

    return {
      bundle: empty,
      detectedSummary: `CSV/Array (${cat}): ${rowsToClassify.length} row(s)`,
    };
  }

  if (!rootObj) {
    throw new Error('Unsupported dataset format. Provide valid JSON or CSV data.');
  }

  if (typeof rootObj.universityName === 'string') empty.universityName = rootObj.universityName.trim();
  if (typeof rootObj.academicTerm === 'string') empty.academicTerm = rootObj.academicTerm.trim();
  if (rootObj.shiftConfig && typeof rootObj.shiftConfig === 'object') {
    empty.shiftConfig = rootObj.shiftConfig as Partial<ShiftConfig>;
  }
  if (rootObj.feedbackWindow && typeof rootObj.feedbackWindow === 'object') {
    empty.feedbackWindow = rootObj.feedbackWindow as Partial<FeedbackWindowConfig>;
  }

  if (Array.isArray(rootObj.departments)) {
    empty.departments = rootObj.departments
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapDeptRow);
  }
  if (Array.isArray(rootObj.classes)) {
    empty.classes = rootObj.classes
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapClassRow);
  }
  if (Array.isArray(rootObj.sections)) {
    empty.sections = rootObj.sections
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapSectionRow);
  }
  if (Array.isArray(rootObj.teachers)) {
    empty.teachers = rootObj.teachers
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapTeacherRow);
  }
  if (Array.isArray(rootObj.rooms)) {
    empty.rooms = rootObj.rooms
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapRoomRow);
  }
  if (Array.isArray(rootObj.subjects)) {
    empty.subjects = rootObj.subjects
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapSubjectRow);
  }
  if (Array.isArray(rootObj.admissions)) {
    empty.admissions = rootObj.admissions
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapAdmissionRow);
  }
  if (Array.isArray(rootObj.students)) {
    empty.students = rootObj.students
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapStudentRow);
  }
  if (Array.isArray(rootObj.examNotifications)) {
    empty.examNotifications = rootObj.examNotifications
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapExamRow);
  }
  if (Array.isArray(rootObj.notices)) {
    empty.notices = rootObj.notices
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map(mapNoticeRow);
  }

  const parts: string[] = [];
  if (empty.departments.length) parts.push(`${empty.departments.length} Dept(s)`);
  if (empty.classes.length) parts.push(`${empty.classes.length} Class(es)`);
  if (empty.teachers.length) parts.push(`${empty.teachers.length} Teacher(s)`);
  if (empty.rooms.length) parts.push(`${empty.rooms.length} Room(s)`);
  if (empty.subjects.length) parts.push(`${empty.subjects.length} Subject(s)`);
  if (empty.admissions.length) parts.push(`${empty.admissions.length} Admission(s)`);
  if (empty.students.length) parts.push(`${empty.students.length} Student(s)`);
  if (empty.examNotifications.length) parts.push(`${empty.examNotifications.length} Exam(s)`);
  if (empty.notices.length) parts.push(`${empty.notices.length} Notice(s)`);

  return {
    bundle: empty,
    detectedSummary: parts.length > 0 ? parts.join(' · ') : 'Configuration JSON',
  };
}

export const SAMPLE_UNIVERSITY_DATASET_JSON = {
  universityName: 'National Testing University',
  academicTerm: 'Fall 2026',
  shiftConfig: {
    morningStart: '08:30',
    morningEnd: '12:00',
    eveningStart: '13:00',
    eveningEnd: '16:30',
    lectureDurationMinutes: 50,
    breakMinutes: 0,
  },
  departments: [
    { code: 'CS', name: 'Computer Science', faculty: 'Science' },
    { code: 'SE', name: 'Software Engineering', faculty: 'Science' },
  ],
  classes: [
    { department: 'CS', program: 'BS CS', name: 'BS CS 1st Semester', semester: 1, shift: 'Morning', section: 'A', maxCapacity: 40 },
    { department: 'SE', program: 'BS SE', name: 'BS SE 1st Semester', semester: 1, shift: 'Morning', section: 'A', maxCapacity: 40 },
  ],
  teachers: [
    { employeeCode: 'TCH-01', name: 'Dr. Ayesha Khan', email: 'ayesha@univ.edu', department: 'CS', shift: 'Both', qualification: 'PhD CS', maxLecturesPerDay: 4, maxLecturesPerWeek: 12 },
    { employeeCode: 'TCH-02', name: 'Prof. Bilal Ahmed', email: 'bilal@univ.edu', department: 'SE', shift: 'Morning', qualification: 'MS SE', maxLecturesPerDay: 4, maxLecturesPerWeek: 12 },
  ],
  rooms: [
    { code: 'LH-101', name: 'Lecture Hall 101', type: 'Lecture Hall', capacity: 60, building: 'Block A' },
    { code: 'LAB-01', name: 'Computing Lab 1', type: 'Computer Lab', capacity: 45, building: 'Block A', department: 'CS' },
  ],
  subjects: [
    { code: 'CS-101', name: 'Programming Fundamentals', department: 'CS', semester: 1, section: 'A', shift: 'Morning', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1, teacher: 'TCH-01' },
    { code: 'SE-101', name: 'Software Engineering Basics', department: 'SE', semester: 1, section: 'A', shift: 'Morning', lecturesPerWeek: 3, isLab: false, teacher: 'TCH-02' },
  ],
  admissions: [
    { fullName: 'Hira Siddiqui', email: 'hira@student.edu', phone: '0300-1112233', cnicOrId: '35202-1111111-1', department: 'CS', preferredShift: 'Morning', marksObtained: 980, totalMarks: 1100, transcript: true, idCard: true, photo: true },
    { fullName: 'Usman Tariq', email: 'usman@student.edu', phone: '0300-2223344', cnicOrId: '35202-2222222-2', department: 'SE', preferredShift: 'Morning', marksObtained: 910, totalMarks: 1100, transcript: true, idCard: true, photo: true },
  ],
  students: [
    { rollNumber: 'BSCS-001', name: 'Zainab Ali', email: 'zainab@student.edu', department: 'CS', semester: 1, section: 'A', shift: 'Morning', feeStatus: 'Paid', feeAmount: 78500 },
    { rollNumber: 'BSCS-002', name: 'Hamza Raza', email: 'hamza@student.edu', department: 'CS', semester: 1, section: 'A', shift: 'Morning', feeStatus: 'Unpaid', feeAmount: 78500 },
  ],
};

export interface GenericUniversityDbState {
  universityName: string;
  academicTerm: string;
  semestersCount: number;
  shiftConfig?: ShiftConfig;
  feedbackWindow?: FeedbackWindowConfig;
  departments: Department[];
  classes: AcademicClass[];
  sections: ClassSection[];
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  timetable: TimetableEntry[];
  unscheduledSubjects?: UnscheduledSubjectWarning[];
  admissions: AdmissionApplication[];
  students: Array<StudentAccount & { passwordHash: string }>;
  examNotifications: ExamNotification[];
  notices: NoticeItem[];
}

export function applyDatasetBundleToState(params: {
  current: GenericUniversityDbState;
  bundle: ParsedDatasetBundle;
  mode: 'replace' | 'merge';
  autoGenerateTimetable: boolean;
  autoRunMerit: boolean;
  hashPassword: (pw: string) => string;
  actorName?: string;
}): {
  next: GenericUniversityDbState;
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
  newDepartments: Department[];
} {
  const { current, bundle, mode, autoGenerateTimetable, autoRunMerit, hashPassword, actorName } = params;
  const nowIso = new Date().toISOString();
  const isReplace = mode === 'replace';

  // Preserve current data in merge mode; start fresh in replace mode unless bundle leaves departments empty and we need fallback
  const nextDepartments: Department[] = isReplace ? [] : current.departments.map((d) => ({ ...d }));
  const nextClasses: AcademicClass[] = isReplace ? [] : current.classes.map((c) => ({ ...c }));
  const nextSections: ClassSection[] = isReplace ? [] : current.sections.map((s) => ({ ...s }));
  const nextTeachers: Teacher[] = isReplace ? [] : current.teachers.map((t) => ({ ...t }));
  const nextRooms: Room[] = isReplace ? [] : current.rooms.map((r) => ({ ...r }));
  const nextSubjects: Subject[] = isReplace ? [] : current.subjects.map((s) => ({ ...s }));
  let nextAdmissions: AdmissionApplication[] = isReplace ? [] : current.admissions.map((a) => ({ ...a }));
  const nextStudents: Array<StudentAccount & { passwordHash: string }> = isReplace
    ? []
    : current.students.map((s) => ({ ...s }));
  const nextExams: ExamNotification[] = isReplace ? [] : current.examNotifications.map((e) => ({ ...e }));
  const nextNotices: NoticeItem[] = isReplace ? [] : current.notices.map((n) => ({ ...n }));
  const newDepartments: Department[] = [];

  const ensureDept = (ref?: string | null, fallbackName?: string): string => {
    const cleaned = normTextKey(ref);
    const cleanedCode = normCodeKey(ref);
    const existing =
      nextDepartments.find(
        (d) =>
          normTextKey(d.id) === cleaned ||
          normCodeKey(d.code) === cleanedCode ||
          normTextKey(d.name) === cleaned ||
          normCodeKey(d.id.replace(/^dept-/i, '')) === cleanedCode
      ) ||
      (cleaned ? undefined : nextDepartments[0]);
    if (existing) return existing.id;

    const code = (cleanedCode.replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'GEN');
    const created: Department = {
      id: (ref || '').trim().toLowerCase().startsWith('dept-')
        ? (ref || '').trim().toLowerCase()
        : `dept-${code.toLowerCase()}`,
      code,
      name: fallbackName || ((ref || '').trim().length > 4 ? (ref || '').trim() : `${code} Department`),
      faculty: code === 'BBA' || code === 'ENG' || code === 'ECO' ? 'Arts' : 'Science',
    };
    if (!nextDepartments.some((d) => d.id === created.id)) {
      nextDepartments.push(created);
      newDepartments.push(created);
    }
    return created.id;
  };

  let importedDepts = 0;
  for (const d of bundle.departments) {
    const code = (normCodeKey(d.code || d.name || 'GEN').replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'GEN');
    const match = nextDepartments.find(
      (x) => (d.id && normTextKey(x.id) === normTextKey(d.id)) || normCodeKey(x.code) === code
    );
    if (match) {
      if (d.name) match.name = d.name.trim().replace(/\s+/g, ' ');
      if (d.faculty) match.faculty = d.faculty;
    } else {
      const created: Department = {
        id: d.id?.trim() || `dept-${code.toLowerCase()}`,
        code,
        name: d.name?.trim().replace(/\s+/g, ' ') || `${code} Department`,
        faculty: d.faculty === 'Arts' ? 'Arts' : 'Science',
      };
      nextDepartments.push(created);
      newDepartments.push(created);
      importedDepts++;
    }
  }

  // Fallback: if replace mode had no departments explicitly provided, ensure references resolve cleanly
  const ensureClassAndSection = (params2: {
    departmentId: string;
    semester: number;
    shift: ShiftType;
    sectionName: string;
    program?: string;
    className?: string;
    maxCapacity?: number;
  }): { classId: string; sectionId: string } => {
    const deptCode = nextDepartments.find((d) => d.id === params2.departmentId)?.code || 'GEN';
    const sem = Math.max(1, Math.min(12, params2.semester || 1));
    const shift = params2.shift === 'Evening' ? 'Evening' : 'Morning';
    const secName = (params2.sectionName || 'A').trim().toUpperCase();

    let cls = nextClasses.find(
      (c) => c.departmentId === params2.departmentId && c.semester === sem && c.shift === shift
    );
    if (!cls) {
      cls = {
        id: `cls-${params2.departmentId}-s${sem}-${shift[0].toLowerCase()}-${nextClasses.length + 1}`,
        departmentId: params2.departmentId,
        name: params2.className || `BS ${deptCode} Semester ${sem} (${shift})`,
        program: params2.program || `BS ${deptCode}`,
        semester: sem,
        shift,
        createdAt: nowIso,
      };
      nextClasses.push(cls);
    }

    let sec = nextSections.find((s) => s.classId === cls!.id && s.name.toUpperCase() === secName);
    if (!sec) {
      sec = {
        id: `sec-${cls.id}-${secName.toLowerCase()}`,
        classId: cls.id,
        departmentId: params2.departmentId,
        name: secName,
        enrolledStudents: 0,
        maxCapacity: params2.maxCapacity || 40,
        students: [],
        createdAt: nowIso,
      };
      nextSections.push(sec);
    } else if (params2.maxCapacity && (!sec.maxCapacity || sec.maxCapacity < params2.maxCapacity)) {
      sec.maxCapacity = params2.maxCapacity;
    }

    return { classId: cls.id, sectionId: sec.id };
  };

  let importedClasses = 0;
  for (const c of bundle.classes) {
    const deptId = ensureDept(c.departmentId || c.department);
    const { classId } = ensureClassAndSection({
      departmentId: deptId,
      semester: Number(c.semester) || 1,
      shift: c.shift === 'Evening' ? 'Evening' : 'Morning',
      sectionName: c.section || 'A',
      program: c.program,
      className: c.name,
      maxCapacity: Number(c.maxCapacity || c.seats) || 40,
    });
    if (classId) importedClasses++;
  }

  for (const s of bundle.sections) {
    const deptId = ensureDept(s.departmentId || s.department);
    ensureClassAndSection({
      departmentId: deptId,
      semester: Number(s.semester) || 1,
      shift: s.shift === 'Evening' ? 'Evening' : 'Morning',
      sectionName: s.name || 'A',
      maxCapacity: Number(s.maxCapacity) || 40,
    });
  }

  let importedTeachers = 0;
  for (let i = 0; i < bundle.teachers.length; i++) {
    const t = bundle.teachers[i];
    if (!t.name?.trim()) continue;
    const deptId = ensureDept(t.departmentId || t.department);
    const empCode = normCodeKey(
      t.employeeCode || `TCH-${String(nextTeachers.length + 1).padStart(2, '0')}`
    );
    const existingIdx = nextTeachers.findIndex(
      (x) => (t.id && x.id === t.id) || normCodeKey(x.employeeCode) === empCode
    );
    const record: Teacher = {
      id: existingIdx >= 0 ? nextTeachers[existingIdx].id : t.id || `tch-${Date.now()}-${i}`,
      employeeCode: empCode,
      name: t.name.trim().replace(/\s+/g, ' '),
      email: t.email?.trim().toLowerCase() || undefined,
      qualification: t.qualification?.trim() || 'MS / MPhil',
      departmentId: deptId,
      shift: t.shift === 'Morning' || t.shift === 'Evening' || t.shift === 'Both' ? t.shift : 'Both',
      maxLecturesPerDay: Math.max(1, Math.min(8, Number(t.maxLecturesPerDay) || 4)),
      maxLecturesPerWeek: Math.max(2, Math.min(30, Number(t.maxLecturesPerWeek) || 14)),
      maxCreditHoursPerSemester: t.maxCreditHoursPerSemester,
      preferredSubjects: t.preferredSubjects,
    };
    if (existingIdx >= 0) nextTeachers[existingIdx] = record;
    else {
      nextTeachers.push(record);
      importedTeachers++;
    }
  }

  let importedRooms = 0;
  for (let i = 0; i < bundle.rooms.length; i++) {
    const r = bundle.rooms[i];
    if (!r.code?.trim() && !r.name?.trim()) continue;
    const code = normCodeKey(r.code || r.name || `RM-${i + 1}`);
    const deptRef = (r.departmentId || r.department || '').trim();
    const deptId =
      deptRef && !['shared', 'all', 'none', 'university'].includes(deptRef.toLowerCase())
        ? ensureDept(deptRef)
        : null;
    const existingIdx = nextRooms.findIndex(
      (x) => (r.id && x.id === r.id) || normCodeKey(x.code) === code
    );
    const record: Room = {
      id: existingIdx >= 0 ? nextRooms[existingIdx].id : r.id || `rm-${Date.now()}-${i}`,
      code,
      name: (r.name || code).trim().replace(/\s+/g, ' '),
      type: r.type || 'Lecture Hall',
      capacity: Math.max(10, Number(r.capacity) || 50),
      building: (r.building || 'Academic Block A').trim(),
      departmentId: deptId,
      isOperational: r.isOperational ?? true,
    };
    if (existingIdx >= 0) nextRooms[existingIdx] = record;
    else {
      nextRooms.push(record);
      importedRooms++;
    }
  }

  let importedSubjects = 0;
  // O(1) teacher & subject lookup indexes to prevent browser freezes on 1,200+ subject imports
  const teacherByIdKey = new Map<string, Teacher>();
  const teacherByCodeKey = new Map<string, Teacher>();
  const teacherByNameKey = new Map<string, Teacher>();
  const firstTeacherByDept = new Map<string, Teacher>();
  for (const t of nextTeachers) {
    teacherByIdKey.set(normTextKey(t.id), t);
    teacherByCodeKey.set(normCodeKey(t.employeeCode), t);
    teacherByNameKey.set(normTextKey(t.name), t);
    if (!firstTeacherByDept.has(t.departmentId)) {
      firstTeacherByDept.set(t.departmentId, t);
    }
  }
  const subjectIdxById = new Map<string, number>();
  const subjectIdxByKey = new Map<string, number>();
  for (let idx = 0; idx < nextSubjects.length; idx++) {
    const x = nextSubjects[idx];
    subjectIdxById.set(x.id, idx);
    const sk = `${normCodeKey(x.code)}|${x.departmentId}|${x.semester}|${normCodeKey(x.section || 'A') || 'A'}|${x.shift}`;
    subjectIdxByKey.set(sk, idx);
  }

  for (let i = 0; i < bundle.subjects.length; i++) {
    const s = bundle.subjects[i];
    if (!s.code?.trim() || !s.name?.trim()) continue;
    const rawCodeUpper = normCodeKey(s.code);
    const rawNameUpper = s.name.trim().toUpperCase();
    const rawTypeUpper = String((s as { type?: string }).type || '').trim().toUpperCase();
    if (
      rawCodeUpper === 'BREAK' ||
      rawTypeUpper === 'BREAK' ||
      rawNameUpper.includes('JUMMAH BREAK')
    ) {
      continue;
    }
    const deptId = ensureDept(s.departmentId || s.department);
    const sem = Math.max(1, Math.min(12, Number(s.semester) || 1));
    const shift: ShiftType =
      String(s.shift || 'Morning').trim().toLowerCase() === 'evening' ? 'Evening' : 'Morning';
    const secName = normCodeKey(s.section || 'A') || 'A';
    const { classId, sectionId } = ensureClassAndSection({
      departmentId: deptId,
      semester: sem,
      shift,
      sectionName: secName,
    });

    const tRefRaw = (s.teacherId || s.teacherNameOrCode || s.teacher || '').trim();
    const tRefText = normTextKey(tRefRaw);
    const tRefCode = normCodeKey(tRefRaw);
    const matchedTeacher =
      (tRefText && !['tba', 'unassigned', 'none'].includes(tRefText)
        ? teacherByIdKey.get(tRefText) ||
          teacherByCodeKey.get(tRefCode) ||
          teacherByNameKey.get(tRefText) ||
          nextTeachers.find((t) => normTextKey(t.name).includes(tRefText))
        : undefined) ||
      firstTeacherByDept.get(deptId) ||
      nextTeachers[0];

    const lectures = Math.max(1, Math.min(6, Number(s.lecturesPerWeek) || 3));
    const isLab = Boolean(s.isLab);
    const code = rawCodeUpper;
    const sk = `${code}|${deptId}|${sem}|${secName}|${shift}`;
    const existingIdx =
      (s.id && subjectIdxById.has(s.id) ? subjectIdxById.get(s.id)! : -1) >= 0
        ? subjectIdxById.get(s.id!)!
        : subjectIdxByKey.has(sk)
        ? subjectIdxByKey.get(sk)!
        : -1;
    const record: Subject = {
      id: existingIdx >= 0 ? nextSubjects[existingIdx].id : s.id || `sub-${Date.now()}-${i}`,
      code,
      name: s.name.trim(),
      departmentId: deptId,
      classId,
      sectionId,
      semester: sem,
      section: secName,
      enrolledStudents: Math.max(5, Math.min(250, Number(s.enrolledStudents) || (isLab ? 32 : 45))),
      shift,
      subjectCategory: s.subjectCategory || 'Core',
      isLab,
      labHoursPerWeek: isLab ? Math.max(1, Math.min(lectures, Number(s.labHoursPerWeek) || 1)) : undefined,
      preferredLabType: isLab ? 'Computer Lab' : undefined,
      hecCreditFormat: s.hecCreditFormat,
      theoryCredits: s.theoryCredits,
      labCredits: s.labCredits,
      creditHours: s.creditHours,
      lecturesPerWeek: lectures,
      teacherId: matchedTeacher?.id || '',
    };
    if (existingIdx >= 0) {
      nextSubjects[existingIdx] = record;
    } else {
      const newIdx = nextSubjects.length;
      nextSubjects.push(record);
      subjectIdxById.set(record.id, newIdx);
      subjectIdxByKey.set(sk, newIdx);
      importedSubjects++;
    }
  }

  let importedAdmissions = 0;
  for (let i = 0; i < bundle.admissions.length; i++) {
    const a = bundle.admissions[i];
    if (!a.fullName?.trim()) continue;
    const deptId = ensureDept(a.departmentId || a.department);
    const totalMarks = Math.max(100, Number(a.totalMarks) || 1100);
    const pct =
      a.percentage !== undefined
        ? Math.max(0, Math.min(100, Number(a.percentage)))
        : Math.round(((Number(a.marksObtained) || 0) / totalMarks) * 10000) / 100;
    const docsObj = a.documentsSubmitted || {
      transcript: a.transcript ?? a.documentsVerified ?? true,
      idCard: a.idCard ?? a.documentsVerified ?? true,
      photo: a.photo ?? a.documentsVerified ?? true,
    };
    const appCode = (a.applicationCode || `ADM-2026-${String(nextAdmissions.length + 101).padStart(4, '0')}`).trim();
    const record: AdmissionApplication = {
      id: a.id || `adm-app-${Date.now()}-${i}`,
      applicationCode: appCode,
      trackingId: a.trackingId || appCode,
      fullName: a.fullName.trim(),
      fatherName: a.fatherName?.trim() || undefined,
      email: (a.email || `${appCode.toLowerCase()}@applicant.edu`).trim().toLowerCase(),
      phone: a.phone || '',
      cnicOrId: a.cnicOrId || '',
      departmentId: deptId,
      preferredShift: a.preferredShift === 'Evening' ? 'Evening' : 'Morning',
      marksObtained: Number(a.marksObtained) || Math.round((pct / 100) * totalMarks),
      totalMarks,
      percentage: pct,
      meritScore: a.meritScore ?? pct,
      minRequiredPercentage: Math.max(35, Math.min(95, Number(a.minRequiredPercentage) || 60)),
      documentsSubmitted: {
        transcript: Boolean(docsObj.transcript),
        idCard: Boolean(docsObj.idCard),
        photo: Boolean(docsObj.photo),
      },
      documentsVerified: false,
      meritRank: null,
      status: 'Pending',
      createdAt: a.createdAt || nowIso,
    };
    nextAdmissions.unshift(record);
    importedAdmissions++;
  }

  let importedStudents = 0;
  const defaultStudentHash = hashPassword(DEFAULT_STUDENT_PASSWORD_HINT);
  // O(1) indexes so importing 7,000+ students completes in milliseconds
  const studentIdxByRoll = new Map<string, number>();
  for (let idx = 0; idx < nextStudents.length; idx++) {
    studentIdxByRoll.set(nextStudents[idx].rollNumber.toLowerCase(), idx);
  }
  const sectionById = new Map<string, ClassSection>();
  for (const sec of nextSections) {
    if (!Array.isArray(sec.students)) sec.students = [];
    sectionById.set(sec.id, sec);
  }
  const nowTs = Date.now();
  const defaultDueDate = new Date(nowTs + 14 * 86400000).toISOString().slice(0, 10);

  for (let i = 0; i < bundle.students.length; i++) {
    const st = bundle.students[i];
    if (!st.name?.trim() && !st.rollNumber?.trim()) continue;
    const deptId = ensureDept(st.departmentId || st.department);
    const sem = Math.max(1, Math.min(12, Number(st.semester) || 1));
    const shift: ShiftType = st.shift === 'Evening' ? 'Evening' : 'Morning';
    const secName = (st.section || 'A').trim().toUpperCase();
    const { classId, sectionId } = ensureClassAndSection({
      departmentId: deptId,
      semester: sem,
      shift,
      sectionName: secName,
    });
    const roll = (st.rollNumber || `STU-${String(nowTs).slice(-4)}-${i + 1}`).trim().toUpperCase();
    const rollKey = roll.toLowerCase();
    const existingIdx = studentIdxByRoll.has(rollKey) ? studentIdxByRoll.get(rollKey)! : -1;
    const feeStatus = st.feeStatus === 'Paid' ? 'Paid' : 'Unpaid';
    const existingRec = existingIdx >= 0 ? nextStudents[existingIdx] : undefined;
    const passVer = Math.max(1, Number(existingRec?.passwordVersion) || 1);
    const deterministicPass = st.password?.trim() || computeStudentRollPassword(roll, passVer);
    const record: StudentAccount & { passwordHash: string } = {
      id: existingRec ? existingRec.id : st.id || `stu-${nowTs}-${i}`,
      rollNumber: roll,
      name: (st.name || roll).trim(),
      email: (st.email || `${rollKey}@student.campusgrid.edu`).trim().toLowerCase(),
      departmentId: deptId,
      classId,
      sectionId,
      semester: sem,
      section: secName,
      shift,
      feeStatus,
      feeAmount: Math.max(0, Number(st.feeAmount) || 78500),
      feeDueDate: st.feeDueDate || defaultDueDate,
      feePaidAt: feeStatus === 'Paid' ? nowIso : null,
      challanNumber: st.challanNumber || `CH-2026-${3000 + nextStudents.length + 1}`,
      status: 'Active',
      passwordVersion: passVer,
      generatedPassword: deterministicPass,
      createdAt: st.createdAt || nowIso,
      passwordHash: hashPassword(deterministicPass),
    };
    if (existingIdx >= 0) {
      nextStudents[existingIdx] = record;
    } else {
      studentIdxByRoll.set(rollKey, nextStudents.length);
      nextStudents.push(record);
      importedStudents++;
      let targetSec = sectionById.get(sectionId);
      if (!targetSec) {
        targetSec = nextSections.find((sec) => sec.id === sectionId);
        if (targetSec) {
          if (!Array.isArray(targetSec.students)) targetSec.students = [];
          sectionById.set(sectionId, targetSec);
        }
      }
      if (targetSec) {
        targetSec.enrolledStudents += 1;
        targetSec.students!.push({ id: record.id, rollNumber: record.rollNumber, name: record.name });
      }
    }
  }

  for (let i = 0; i < bundle.examNotifications.length; i++) {
    const ex = bundle.examNotifications[i];
    if (!ex.subjectCode || !ex.examDate) continue;
    const deptId = ensureDept(ex.departmentId || ex.department);
    nextExams.push({
      id: ex.id || `exm-${Date.now()}-${i}`,
      title: ex.title || `${ex.examType || 'Midterm'} Examination`,
      examType: ex.examType || 'Midterm',
      departmentId: deptId,
      semester: Math.max(1, Math.min(12, Number(ex.semester) || 1)),
      subjectCode: String(ex.subjectCode).trim().toUpperCase(),
      subjectName: ex.subjectName || String(ex.subjectCode),
      examDate: ex.examDate,
      examTime: ex.examTime || '09:00 AM - 11:00 AM',
      roomOrHall: ex.roomOrHall || 'Main Exam Hall',
      instructions: ex.instructions,
      createdBy: ex.createdBy || actorName || 'Controller of Examinations',
      createdAt: ex.createdAt || nowIso,
    });
  }

  for (let i = 0; i < bundle.notices.length; i++) {
    const n = bundle.notices[i];
    if (!n.title || !n.body) continue;
    nextNotices.unshift({
      id: n.id || `not-${Date.now()}-${i}`,
      title: n.title,
      body: n.body,
      category: n.category || 'General',
      audience: n.audience || 'All',
      departmentId: n.departmentId ? ensureDept(n.departmentId) : null,
      isPinned: Boolean(n.isPinned),
      postedBy: n.postedBy || actorName || 'Administration',
      createdAt: n.createdAt || nowIso,
    });
  }

  // Optional automated merit run on imported pending applications
  let finalSections = nextSections;
  if (autoRunMerit && nextAdmissions.some((a) => a.status === 'Pending')) {
    const meritRes = runAutomatedMeritSelectionEngine({
      admissions: nextAdmissions,
      departments: nextDepartments,
      classes: nextClasses,
      sections: nextSections,
      existingStudents: nextStudents.map(({ passwordHash: _ignored, ...rest }) => rest),
    });
    nextAdmissions = meritRes.admissions;
    finalSections = meritRes.sections;
    for (const stu of meritRes.createdStudents) {
      nextStudents.push({ ...stu, passwordHash: defaultStudentHash });
      importedStudents++;
    }
  }

  const normalizedShift = normalizeShiftConfig({
    ...(current.shiftConfig || DEFAULT_SHIFT_CONFIG),
    ...(bundle.shiftConfig || {}),
  });

  // Fallback room if subjects exist without any room provided
  if (autoGenerateTimetable && nextSubjects.length > 0 && nextRooms.length === 0) {
    nextRooms.push({
      id: `rm-auto-101`,
      code: 'LH-101',
      name: 'Lecture Hall 101',
      type: 'Lecture Hall',
      capacity: 70,
      building: 'Main Academic Block',
      departmentId: null,
      isOperational: true,
    });
    importedRooms++;
  }

  let nextTimetable: TimetableEntry[] = isReplace ? [] : current.timetable;
  let nextUnscheduled: UnscheduledSubjectWarning[] = [];

  if (autoGenerateTimetable && nextSubjects.length > 0 && nextRooms.length > 0) {
    const generated = generateTimetable({
      departments: nextDepartments,
      semestersCount: current.semestersCount || 8,
      teachers: nextTeachers,
      rooms: nextRooms,
      subjects: nextSubjects,
      timeSlots: normalizedShift.dynamicTimeSlots,
      seed: Date.now() % 1000000,
    });
    nextTimetable = generated.timetable;
    nextUnscheduled = generated.verification.unscheduledSubjects || [];
  }

  const nextFeedbackWindow = bundle.feedbackWindow
    ? {
        isOpen: bundle.feedbackWindow.isOpen ?? true,
        title: bundle.feedbackWindow.title || current.feedbackWindow?.title || 'Faculty Evaluation',
        academicTerm:
          bundle.feedbackWindow.academicTerm ||
          bundle.academicTerm ||
          current.academicTerm ||
          'Fall 2026',
        startsAt:
          bundle.feedbackWindow.startsAt ||
          current.feedbackWindow?.startsAt ||
          new Date(Date.now() - 86400000).toISOString(),
        endsAt:
          bundle.feedbackWindow.endsAt ||
          current.feedbackWindow?.endsAt ||
          new Date(Date.now() + 7 * 86400000).toISOString(),
        updatedBy: actorName || 'Admin Import',
        updatedAt: nowIso,
      }
    : current.feedbackWindow;

  return {
    next: {
      universityName: bundle.universityName || current.universityName,
      academicTerm: bundle.academicTerm || current.academicTerm,
      semestersCount: current.semestersCount || 8,
      shiftConfig: normalizedShift.shiftConfig,
      feedbackWindow: nextFeedbackWindow,
      departments: nextDepartments,
      classes: nextClasses,
      sections: finalSections,
      teachers: nextTeachers,
      rooms: nextRooms,
      subjects: nextSubjects,
      timetable: nextTimetable,
      unscheduledSubjects: nextUnscheduled,
      admissions: nextAdmissions,
      students: nextStudents,
      examNotifications: nextExams,
      notices: nextNotices,
    },
    counts: {
      departments: importedDepts || nextDepartments.length,
      classes: importedClasses || nextClasses.length,
      sections: finalSections.length,
      teachers: importedTeachers || nextTeachers.length,
      rooms: importedRooms || nextRooms.length,
      subjects: importedSubjects || nextSubjects.length,
      admissions: importedAdmissions,
      students: importedStudents,
      exams: bundle.examNotifications.length,
      notices: bundle.notices.length,
      scheduledSessions: nextTimetable.length,
      unscheduledCount: nextUnscheduled.length,
    },
    newDepartments,
  };
}

