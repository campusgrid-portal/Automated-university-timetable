import type {
  AcademicClass,
  ClassSection,
  DayOfWeek,
  Department,
  Room,
  ShiftType,
  StudentAccount,
  Subject,
  Teacher,
  TeacherShift,
  TimetableEntry,
} from '../types/timetable';

export const BSIT5E_DEPARTMENT_ID = 'dept-it';
export const BSIT5E_CLASS_ID = 'cls-dept-it-sem5-m';
export const BSIT5E_SECTION_ID = 'sec-dept-it-sem5-m-e';
export const BSIT5E_SECTION_NAME = 'E';
export const BSIT5E_SEMESTER = 5;
export const BSIT5E_SHIFT: ShiftType = 'Morning';

const CREATED_AT = '2026-08-20T08:00:00.000Z';

export const BSIT5E_ROOMS: Room[] = [
  {
    id: 'rm-ctb1-05',
    code: 'CTB1-05',
    name: 'CTB1-05 Lecture Room',
    type: 'Lecture Hall',
    capacity: 55,
    building: 'IT Block (CTB1)',
    floor: '1st Floor',
    departmentId: BSIT5E_DEPARTMENT_ID,
    equipment: ['Projector', 'Whiteboard', 'Multimedia'],
    isOperational: true,
  },
  {
    id: 'rm-ctb1-08',
    code: 'CTB1-08',
    name: 'CTB1-08 Lecture Room',
    type: 'Lecture Hall',
    capacity: 55,
    building: 'IT Block (CTB1)',
    floor: '1st Floor',
    departmentId: BSIT5E_DEPARTMENT_ID,
    equipment: ['Projector', 'Whiteboard'],
    isOperational: true,
  },
  {
    id: 'rm-ctb1-01',
    code: 'CTB1-01',
    name: 'CTB1-01 Lecture Room',
    type: 'Lecture Hall',
    capacity: 55,
    building: 'IT Block (CTB1)',
    floor: 'Ground Floor',
    departmentId: BSIT5E_DEPARTMENT_ID,
    equipment: ['Projector', 'Smart Board', 'Whiteboard'],
    isOperational: true,
  },
  {
    id: 'rm-ctb2-09',
    code: 'CTB2-09',
    name: 'CTB2-09 Lecture Room',
    type: 'Lecture Hall',
    capacity: 55,
    building: 'Academic Block 2 (CTB2)',
    floor: '2nd Floor',
    departmentId: null,
    equipment: ['Projector', 'Whiteboard'],
    isOperational: true,
  },
  {
    id: 'rm-clab-04',
    code: 'CLab-04',
    name: 'Computer Lab CLab-04',
    type: 'Lab',
    capacity: 50,
    building: 'Computing Labs Wing',
    floor: '2nd Floor',
    departmentId: BSIT5E_DEPARTMENT_ID,
    equipment: ['PCs', 'Networking Routers/Switches', 'Projector', 'UPS'],
    isOperational: true,
  },
  {
    id: 'rm-campus-break',
    code: 'Campus',
    name: 'Campus Prayer & Break Area',
    type: 'Lecture Hall',
    capacity: 500,
    building: 'Central Campus',
    floor: 'Ground Floor',
    departmentId: null,
    equipment: [],
    isOperational: true,
  },
];

export const BSIT5E_TEACHERS: Teacher[] = [
  {
    id: 'tch-bsit5e-rozina',
    employeeCode: 'FAC-IT-501',
    name: 'Rozina Riaz',
    email: 'rozina.riaz@campusgrid.edu',
    qualification: 'MS Computer Science (HCI & Graphics)',
    departmentId: BSIT5E_DEPARTMENT_ID,
    shift: 'Morning',
    maxLecturesPerDay: 4,
    maxLecturesPerWeek: 15,
    preferredSubjectChoices: ['HCI & Computer Graphics'],
    preferredSubjects: ['HCI & Computer Graphics'],
  },
  {
    id: 'tch-bsit5e-waqas',
    employeeCode: 'FAC-IT-502',
    name: 'Waqas Shah',
    email: 'waqas.shah@campusgrid.edu',
    qualification: 'MS IT Project Management',
    departmentId: BSIT5E_DEPARTMENT_ID,
    shift: 'Morning',
    maxLecturesPerDay: 4,
    maxLecturesPerWeek: 15,
    preferredSubjectChoices: ['IT Project Management'],
    preferredSubjects: ['IT Project Management'],
  },
  {
    id: 'tch-bsit5e-zia',
    employeeCode: 'FAC-IT-503',
    name: 'Zia Ur Rehman Zia',
    email: 'zia.rehman@campusgrid.edu',
    qualification: 'MS Computer Networks & Administration',
    departmentId: BSIT5E_DEPARTMENT_ID,
    shift: 'Morning',
    maxLecturesPerDay: 4,
    maxLecturesPerWeek: 15,
    preferredSubjectChoices: ['System & Network Administration'],
    preferredSubjects: ['System & Network Administration'],
  },
  {
    id: 'tch-bsit5e-haider',
    employeeCode: 'FAC-IT-504',
    name: 'Muhammad Usman Haider',
    email: 'usman.haider@campusgrid.edu',
    qualification: 'MS Operating Systems & Architecture',
    departmentId: BSIT5E_DEPARTMENT_ID,
    shift: 'Morning',
    maxLecturesPerDay: 4,
    maxLecturesPerWeek: 15,
    preferredSubjectChoices: ['Operating Systems'],
    preferredSubjects: ['Operating Systems'],
  },
  {
    id: 'tch-bsit5e-usman',
    employeeCode: 'FAC-IT-505',
    name: 'Dr. Usman',
    email: 'dr.usman@campusgrid.edu',
    qualification: 'PhD Enterprise Information Systems',
    departmentId: BSIT5E_DEPARTMENT_ID,
    shift: 'Morning',
    maxLecturesPerDay: 4,
    maxLecturesPerWeek: 15,
    preferredSubjectChoices: ['Enterprise Systems'],
    preferredSubjects: ['Enterprise Systems'],
  },
  {
    id: 'tch-bsit5e-manan',
    employeeCode: 'FAC-STAT-506',
    name: 'Mr. Abdul Manan',
    email: 'abdul.manan@campusgrid.edu',
    qualification: 'MPhil Statistics & Probability',
    departmentId: BSIT5E_DEPARTMENT_ID,
    shift: 'Morning',
    maxLecturesPerDay: 4,
    maxLecturesPerWeek: 15,
    preferredSubjectChoices: ['Probability & Statistics'],
    preferredSubjects: ['Probability & Statistics'],
  },
  {
    id: 'tch-bsit5e-mudassar',
    employeeCode: 'FAC-ISL-507',
    name: 'Hafiz Mudassar Usman',
    email: 'mudassar.usman@campusgrid.edu',
    qualification: 'MPhil Islamic Studies & Quranic Sciences',
    departmentId: BSIT5E_DEPARTMENT_ID,
    shift: 'Morning',
    maxLecturesPerDay: 4,
    maxLecturesPerWeek: 15,
    preferredSubjectChoices: ['Fahm e Quran'],
    preferredSubjects: ['Fahm e Quran'],
  },
];

export const BSIT5E_SUBJECTS: Subject[] = [
  {
    id: 'sub-bsit5e-inte3143',
    code: 'INTE-3143',
    name: 'HCI & Computer Graphics',
    departmentId: BSIT5E_DEPARTMENT_ID,
    parentDepartmentId: BSIT5E_DEPARTMENT_ID,
    assignedDepartmentIds: [BSIT5E_DEPARTMENT_ID],
    classId: BSIT5E_CLASS_ID,
    sectionId: BSIT5E_SECTION_ID,
    semester: BSIT5E_SEMESTER,
    section: BSIT5E_SECTION_NAME,
    enrolledStudents: 21,
    shift: BSIT5E_SHIFT,
    subjectCategory: 'Core',
    isLab: false,
    lecturesPerWeek: 3,
    creditHours: 3,
    theoryCredits: 3,
    labCredits: 0,
    hecCreditFormat: '3+0',
    teacherId: 'tch-bsit5e-rozina',
  },
  {
    id: 'sub-bsit5e-itpm',
    code: 'INTE-xxxx',
    name: 'IT Project Management',
    departmentId: BSIT5E_DEPARTMENT_ID,
    parentDepartmentId: BSIT5E_DEPARTMENT_ID,
    assignedDepartmentIds: [BSIT5E_DEPARTMENT_ID],
    classId: BSIT5E_CLASS_ID,
    sectionId: BSIT5E_SECTION_ID,
    semester: BSIT5E_SEMESTER,
    section: BSIT5E_SECTION_NAME,
    enrolledStudents: 21,
    shift: BSIT5E_SHIFT,
    subjectCategory: 'Core',
    isLab: false,
    lecturesPerWeek: 3,
    creditHours: 3,
    theoryCredits: 3,
    labCredits: 0,
    hecCreditFormat: '3+0',
    teacherId: 'tch-bsit5e-waqas',
  },
  {
    id: 'sub-bsit5e-inte3134',
    code: 'INTE-3134',
    name: 'System & Network Administration',
    departmentId: BSIT5E_DEPARTMENT_ID,
    parentDepartmentId: BSIT5E_DEPARTMENT_ID,
    assignedDepartmentIds: [BSIT5E_DEPARTMENT_ID],
    classId: BSIT5E_CLASS_ID,
    sectionId: BSIT5E_SECTION_ID,
    semester: BSIT5E_SEMESTER,
    section: BSIT5E_SECTION_NAME,
    enrolledStudents: 21,
    shift: BSIT5E_SHIFT,
    subjectCategory: 'Core',
    isLab: true,
    labHoursPerWeek: 1,
    preferredLabType: 'Lab',
    requiredEquipment: 'PCs, Networking Routers/Switches, Projector, UPS',
    lecturesPerWeek: 4,
    creditHours: 3,
    theoryCredits: 2,
    labCredits: 1,
    hecCreditFormat: '2+1',
    teacherId: 'tch-bsit5e-zia',
  },
  {
    id: 'sub-bsit5e-cosc3112',
    code: 'COSC-3112',
    name: 'Operating Systems',
    departmentId: BSIT5E_DEPARTMENT_ID,
    parentDepartmentId: BSIT5E_DEPARTMENT_ID,
    assignedDepartmentIds: [BSIT5E_DEPARTMENT_ID],
    classId: BSIT5E_CLASS_ID,
    sectionId: BSIT5E_SECTION_ID,
    semester: BSIT5E_SEMESTER,
    section: BSIT5E_SECTION_NAME,
    enrolledStudents: 21,
    shift: BSIT5E_SHIFT,
    subjectCategory: 'Core',
    isLab: false,
    lecturesPerWeek: 3,
    creditHours: 3,
    theoryCredits: 3,
    labCredits: 0,
    hecCreditFormat: '3+0',
    teacherId: 'tch-bsit5e-haider',
  },
  {
    id: 'sub-bsit5e-inte3141',
    code: 'INTE-3141',
    name: 'Enterprise Systems',
    departmentId: BSIT5E_DEPARTMENT_ID,
    parentDepartmentId: BSIT5E_DEPARTMENT_ID,
    assignedDepartmentIds: [BSIT5E_DEPARTMENT_ID],
    classId: BSIT5E_CLASS_ID,
    sectionId: BSIT5E_SECTION_ID,
    semester: BSIT5E_SEMESTER,
    section: BSIT5E_SECTION_NAME,
    enrolledStudents: 21,
    shift: BSIT5E_SHIFT,
    subjectCategory: 'Core',
    isLab: false,
    lecturesPerWeek: 3,
    creditHours: 3,
    theoryCredits: 3,
    labCredits: 0,
    hecCreditFormat: '3+0',
    teacherId: 'tch-bsit5e-usman',
  },
  {
    id: 'sub-bsit5e-stat2183',
    code: 'STAT-2183',
    name: 'Probability & Statistics',
    departmentId: BSIT5E_DEPARTMENT_ID,
    parentDepartmentId: 'Mathematics & Statistics',
    assignedDepartmentIds: [BSIT5E_DEPARTMENT_ID],
    classId: BSIT5E_CLASS_ID,
    sectionId: BSIT5E_SECTION_ID,
    semester: BSIT5E_SEMESTER,
    section: BSIT5E_SECTION_NAME,
    enrolledStudents: 21,
    shift: BSIT5E_SHIFT,
    subjectCategory: 'Math & Science',
    isLab: false,
    lecturesPerWeek: 3,
    creditHours: 3,
    theoryCredits: 3,
    labCredits: 0,
    hecCreditFormat: '3+0',
    teacherId: 'tch-bsit5e-manan',
  },
  {
    id: 'sub-bsit5e-uohq1107',
    code: 'UOHQ-1107',
    name: 'Fahm e Quran',
    departmentId: BSIT5E_DEPARTMENT_ID,
    parentDepartmentId: 'Islamic Studies',
    assignedDepartmentIds: [BSIT5E_DEPARTMENT_ID],
    classId: BSIT5E_CLASS_ID,
    sectionId: BSIT5E_SECTION_ID,
    semester: BSIT5E_SEMESTER,
    section: BSIT5E_SECTION_NAME,
    enrolledStudents: 21,
    shift: BSIT5E_SHIFT,
    subjectCategory: 'General Education',
    isLab: false,
    lecturesPerWeek: 1,
    creditHours: 1,
    theoryCredits: 1,
    labCredits: 0,
    hecCreditFormat: '1+0',
    teacherId: 'tch-bsit5e-mudassar',
  },
  {
    id: 'sub-bsit5e-break',
    code: 'BREAK',
    name: 'JUMMAH BREAK',
    departmentId: BSIT5E_DEPARTMENT_ID,
    parentDepartmentId: BSIT5E_DEPARTMENT_ID,
    assignedDepartmentIds: [BSIT5E_DEPARTMENT_ID],
    classId: BSIT5E_CLASS_ID,
    sectionId: BSIT5E_SECTION_ID,
    semester: BSIT5E_SEMESTER,
    section: BSIT5E_SECTION_NAME,
    enrolledStudents: 21,
    shift: BSIT5E_SHIFT,
    subjectCategory: 'General Education',
    isLab: false,
    lecturesPerWeek: 1,
    creditHours: 0,
    teacherId: '',
  },
];

// Slot mapping (50-min Morning slots starting 08:30):
// 0 = 08:30-09:20, 1 = 09:20-10:10, 2 = 10:10-11:00, 3 = 11:00-11:50, 4 = 11:50-12:40, 5 = 12:40-01:30
const BSIT5E_SCHEDULE_ROWS: Array<{
  day: DayOfWeek;
  slotIndex: number;
  subjectId: string;
  teacherId: string;
  roomId: string;
  sessionType: 'Theory' | 'Lab';
}> = [
  // Monday
  { day: 'Monday', slotIndex: 0, subjectId: 'sub-bsit5e-inte3143', teacherId: 'tch-bsit5e-rozina', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Monday', slotIndex: 2, subjectId: 'sub-bsit5e-itpm', teacherId: 'tch-bsit5e-waqas', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Monday', slotIndex: 3, subjectId: 'sub-bsit5e-inte3134', teacherId: 'tch-bsit5e-zia', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Monday', slotIndex: 4, subjectId: 'sub-bsit5e-inte3134', teacherId: 'tch-bsit5e-zia', roomId: 'rm-clab-04', sessionType: 'Lab' },
  // Tuesday
  { day: 'Tuesday', slotIndex: 0, subjectId: 'sub-bsit5e-itpm', teacherId: 'tch-bsit5e-waqas', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Tuesday', slotIndex: 2, subjectId: 'sub-bsit5e-inte3141', teacherId: 'tch-bsit5e-usman', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Tuesday', slotIndex: 3, subjectId: 'sub-bsit5e-inte3143', teacherId: 'tch-bsit5e-rozina', roomId: 'rm-ctb1-08', sessionType: 'Theory' },
  { day: 'Tuesday', slotIndex: 5, subjectId: 'sub-bsit5e-inte3143', teacherId: 'tch-bsit5e-rozina', roomId: 'rm-ctb1-01', sessionType: 'Theory' },
  // Wednesday
  { day: 'Wednesday', slotIndex: 0, subjectId: 'sub-bsit5e-cosc3112', teacherId: 'tch-bsit5e-haider', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Wednesday', slotIndex: 1, subjectId: 'sub-bsit5e-stat2183', teacherId: 'tch-bsit5e-manan', roomId: 'rm-ctb1-08', sessionType: 'Theory' },
  { day: 'Wednesday', slotIndex: 2, subjectId: 'sub-bsit5e-inte3134', teacherId: 'tch-bsit5e-zia', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Wednesday', slotIndex: 3, subjectId: 'sub-bsit5e-inte3134', teacherId: 'tch-bsit5e-zia', roomId: 'rm-ctb2-09', sessionType: 'Theory' },
  // Thursday
  { day: 'Thursday', slotIndex: 0, subjectId: 'sub-bsit5e-inte3141', teacherId: 'tch-bsit5e-usman', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Thursday', slotIndex: 1, subjectId: 'sub-bsit5e-inte3141', teacherId: 'tch-bsit5e-usman', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Thursday', slotIndex: 2, subjectId: 'sub-bsit5e-cosc3112', teacherId: 'tch-bsit5e-haider', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Thursday', slotIndex: 3, subjectId: 'sub-bsit5e-cosc3112', teacherId: 'tch-bsit5e-haider', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  // Friday
  { day: 'Friday', slotIndex: 1, subjectId: 'sub-bsit5e-itpm', teacherId: 'tch-bsit5e-waqas', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Friday', slotIndex: 2, subjectId: 'sub-bsit5e-stat2183', teacherId: 'tch-bsit5e-manan', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Friday', slotIndex: 3, subjectId: 'sub-bsit5e-stat2183', teacherId: 'tch-bsit5e-manan', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Friday', slotIndex: 4, subjectId: 'sub-bsit5e-uohq1107', teacherId: 'tch-bsit5e-mudassar', roomId: 'rm-ctb1-05', sessionType: 'Theory' },
  { day: 'Friday', slotIndex: 5, subjectId: 'sub-bsit5e-break', teacherId: '', roomId: 'rm-campus-break', sessionType: 'Theory' },
];

export const BSIT5E_TIMETABLE: TimetableEntry[] = BSIT5E_SCHEDULE_ROWS.map((row) => ({
  id: `tt-bsit5e-${row.day.toLowerCase()}-${row.slotIndex}`,
  departmentId: BSIT5E_DEPARTMENT_ID,
  parentDepartmentId:
    row.subjectId === 'sub-bsit5e-stat2183'
      ? 'Mathematics & Statistics'
      : row.subjectId === 'sub-bsit5e-uohq1107'
      ? 'Islamic Studies'
      : BSIT5E_DEPARTMENT_ID,
  classId: BSIT5E_CLASS_ID,
  sectionId: BSIT5E_SECTION_ID,
  semester: BSIT5E_SEMESTER,
  section: BSIT5E_SECTION_NAME,
  shift: BSIT5E_SHIFT,
  day: row.day,
  slotIndex: row.slotIndex,
  subjectId: row.subjectId,
  teacherId: row.teacherId,
  roomId: row.roomId,
  sessionType: row.sessionType,
}));

const REAL_STUDENTS_RAW: Array<{
  no: number;
  trackingId: string;
  name: string;
  rollNumber: string;
  studentNumber: string;
  feePaid: boolean;
}> = [
  { no: 1, trackingId: '34-001-2026-30041', name: 'Muhammad Naveed', rollNumber: 'BSITM2-F26-18', studentNumber: '3400023057', feePaid: true },
  { no: 2, trackingId: '34-001-2026-30097', name: 'Sana Irshad', rollNumber: 'BSITM2-F26-08', studentNumber: '3400023048', feePaid: true },
  { no: 3, trackingId: '34-001-2026-31389', name: 'Kiran Bibi', rollNumber: 'BSITM2-F26-14', studentNumber: '3400023054-A', feePaid: true },
  { no: 4, trackingId: '34-001-2026-31662', name: 'Tayeba Sahar', rollNumber: 'BSITM2-F26-06', studentNumber: '3400023046', feePaid: true },
  { no: 5, trackingId: '34-001-2026-32759', name: 'Maryam Iftikhar', rollNumber: 'BSITM2-F26-03', studentNumber: '3400023043', feePaid: true },
  { no: 6, trackingId: '34-001-2026-33783', name: 'Tamveel Maqbool', rollNumber: 'BSITM2-F26-19', studentNumber: '3400023058', feePaid: true },
  { no: 7, trackingId: '34-001-2026-34036', name: 'Misbah Ibrahim', rollNumber: 'BSITM2-F26-13', studentNumber: '3400023053', feePaid: true },
  { no: 8, trackingId: '34-001-2026-34685', name: 'Ebad Ur Rehman', rollNumber: 'BSITM2-F26-22', studentNumber: '3400023061', feePaid: true },
  { no: 9, trackingId: '34-001-2026-36002', name: 'Summaya Masood', rollNumber: 'BSITM2-F26-21', studentNumber: '3400023060', feePaid: true },
  { no: 10, trackingId: '34-001-2026-36260', name: 'Manahil Anwar', rollNumber: 'BSITM2-F26-09', studentNumber: '3400023049', feePaid: true },
  { no: 11, trackingId: '34-001-2026-36330', name: 'Aleena Tahir Muhammad Tahir', rollNumber: 'BSITM2-F26-15', studentNumber: '3400023054', feePaid: true },
  { no: 12, trackingId: '34-001-2026-36689', name: 'Tamseel Zahra', rollNumber: 'BSITM2-F26-12', studentNumber: '3400023052', feePaid: true },
  { no: 13, trackingId: '34-001-2026-37011', name: 'Mubashir Ali', rollNumber: 'BSITM2-F26-02', studentNumber: '3400023042', feePaid: true },
  { no: 14, trackingId: '34-001-2026-37098', name: 'Faris Abdulsattar', rollNumber: 'BSITM2-F26-16', studentNumber: '3400023055', feePaid: true },
  { no: 15, trackingId: '34-001-2026-37936', name: 'Khadija Javed', rollNumber: 'BSITM2-F26-20', studentNumber: '3400023059', feePaid: true },
  { no: 16, trackingId: '34-001-2026-43285', name: 'UmmeAiman Tahir', rollNumber: 'BSITM2-F26-11', studentNumber: '3400023051', feePaid: true },
  { no: 17, trackingId: '34-001-2026-43328', name: 'Hafiza Mahrukh Sohail', rollNumber: 'BSITM2-F26-04', studentNumber: '3400023044', feePaid: true },
  { no: 18, trackingId: '34-001-2026-44266', name: 'Ayesha Alvi', rollNumber: 'BSITM2-F26-17', studentNumber: '3400023056', feePaid: false },
  { no: 19, trackingId: '34-001-2026-44377', name: 'Alishba Khan', rollNumber: 'BSITM2-F26-10', studentNumber: '3400023050', feePaid: false },
  { no: 20, trackingId: '34-001-2026-44641', name: 'Ayesha Saleem', rollNumber: 'BSITM2-F26-05', studentNumber: '3400023045', feePaid: false },
  { no: 21, trackingId: '34-001-2026-45409', name: 'Farhat Batool', rollNumber: 'BSITM2-F26-07', studentNumber: '3400023047', feePaid: false },
];

export const BSIT5E_STUDENTS: StudentAccount[] = REAL_STUDENTS_RAW.map((r) => ({
  id: `stu-bsit5e-${String(r.no).padStart(2, '0')}`,
  rollNumber: r.rollNumber,
  studentNumber: r.studentNumber,
  trackingId: r.trackingId,
  name: r.name,
  email: `${r.rollNumber.toLowerCase()}@student.campusgrid.edu`,
  departmentId: BSIT5E_DEPARTMENT_ID,
  classId: BSIT5E_CLASS_ID,
  sectionId: BSIT5E_SECTION_ID,
  semester: BSIT5E_SEMESTER,
  section: BSIT5E_SECTION_NAME,
  shift: BSIT5E_SHIFT,
  admissionApplicationId: null,
  feeStatus: r.feePaid ? 'Paid' : 'Unpaid',
  feeAmount: 75000,
  feeDueDate: '2026-12-30',
  feePaidAt: r.feePaid ? CREATED_AT : null,
  challanNumber: `CH-BSIT5E-${String(r.no).padStart(2, '0')}`,
  onboardedAt: CREATED_AT,
  status: 'Active',
  createdAt: CREATED_AT,
}));

const EXTRA_FACULTY_FIRST = [
  'Dr. Ahmed', 'Prof. Sadia', 'Mr. Kamran', 'Ms. Rabia', 'Dr. Fawad',
  'Ms. Mahnoor', 'Mr. Salman', 'Dr. Nadia', 'Engr. Kashif', 'Ms. Iqra',
  'Mr. Danish', 'Dr. Rubina', 'Prof. Imran', 'Ms. Huma', 'Mr. Waqar',
];
const EXTRA_FACULTY_LAST = [
  'Raza', 'Siddiqui', 'Javed', 'Farooq', 'Qureshi',
  'Malik', 'Chaudhry', 'Butt', 'Sheikh', 'Hashmi',
  'Abbasi', 'Mirza', 'Niazi', 'Gondal', 'Khattak',
];
const EXTRA_DEMO_STUDENTS_FIRST = [
  'Ahsan', 'Mehwish', 'Zain', 'Sana', 'Usman', 'Areeba', 'Talha', 'Hira',
  'Adeel', 'Nimra', 'Saad', 'Fiza', 'Hamid', 'Laiba', 'Owais', 'Komal',
];
const EXTRA_DEMO_STUDENTS_LAST = [
  'Khan', 'Ali', 'Tariq', 'Iqbal', 'Shah', 'Riaz', 'Mehmood', 'Nawaz',
  'Aslam', 'Yousaf', 'Akhtar', 'Hussain', 'Majeed', 'Saleem', 'Zahid', 'Latif',
];

export function injectBsit5eIntoDatabase(params: {
  departments: Department[];
  classes: AcademicClass[];
  sections: ClassSection[];
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  timetable: TimetableEntry[];
  students: StudentAccount[];
  defaultStudentPasswordHash?: string;
}): { changed: boolean } {
  let changed = false;

  // Ensure IT department exists
  let itDept = params.departments.find((d) => d.id === BSIT5E_DEPARTMENT_ID || d.code.toUpperCase() === 'IT');
  if (!itDept) {
    itDept = {
      id: BSIT5E_DEPARTMENT_ID,
      code: 'IT',
      name: 'Information Technology',
      faculty: 'Science',
    };
    params.departments.push(itDept);
    changed = true;
  }

  // 1. Rooms & CLab-04
  for (const room of BSIT5E_ROOMS) {
    const existing = params.rooms.find(
      (r) => r.id === room.id || r.code.trim().toLowerCase() === room.code.trim().toLowerCase()
    );
    if (!existing) {
      params.rooms.push({ ...room, equipment: room.equipment ? [...room.equipment] : [] });
      changed = true;
    } else if (room.code === 'CLab-04' && (!existing.equipment || existing.equipment.length === 0)) {
      existing.equipment = [...(room.equipment || [])];
      existing.type = 'Lab';
      existing.departmentId = itDept.id;
      changed = true;
    }
  }

  // 2. Real BSIT-5E Instructors (7)
  const teacherIdMap = new Map<string, string>();
  for (const t of BSIT5E_TEACHERS) {
    const existing = params.teachers.find(
      (x) => x.id === t.id || x.name.trim().toLowerCase() === t.name.trim().toLowerCase()
    );
    if (!existing) {
      params.teachers.push({
        ...t,
        departmentId: itDept.id,
        preferredSubjectChoices: [...(t.preferredSubjectChoices || [])],
        preferredSubjects: [...(t.preferredSubjects || [])],
      });
      teacherIdMap.set(t.id, t.id);
      changed = true;
    } else {
      teacherIdMap.set(t.id, existing.id);
    }
  }

  // Ensure at least 200 total university teachers across departments
  const targetTeacherCount = 200;
  let extraTIdx = 0;
  const activeDepts = params.departments.length > 0 ? params.departments : [itDept];
  while (params.teachers.length < targetTeacherCount) {
    extraTIdx++;
    const code = `FAC-EX-${String(extraTIdx).padStart(3, '0')}`;
    const id = `tch-extra-${extraTIdx}`;
    if (params.teachers.some((t) => t.id === id || t.employeeCode === code)) continue;
    const dept = activeDepts[extraTIdx % activeDepts.length];
    const first = EXTRA_FACULTY_FIRST[extraTIdx % EXTRA_FACULTY_FIRST.length];
    const last = EXTRA_FACULTY_LAST[Math.floor(extraTIdx / EXTRA_FACULTY_FIRST.length) % EXTRA_FACULTY_LAST.length];
    const shift: TeacherShift = extraTIdx % 3 === 0 ? 'Both' : extraTIdx % 2 === 0 ? 'Morning' : 'Evening';
    const prefSub = params.subjects.find((s) => s.departmentId === dept.id && s.code !== 'BREAK')?.name;
    params.teachers.push({
      id,
      employeeCode: code,
      name: `${first} ${last}`,
      email: `faculty.${extraTIdx}@campusgrid.edu`,
      qualification: `MS ${dept.name}`,
      departmentId: dept.id,
      shift,
      maxLecturesPerDay: shift === 'Both' ? 4 : 3,
      maxLecturesPerWeek: shift === 'Both' ? 16 : 12,
      preferredSubjectChoices: prefSub ? [prefSub] : [],
      preferredSubjects: prefSub ? [prefSub] : [],
    });
    changed = true;
  }

  // 3. Ensure BSIT-5E Class & Section exist
  let bsit5Class = params.classes.find(
    (c) =>
      c.id === BSIT5E_CLASS_ID ||
      (c.departmentId === itDept.id && c.semester === BSIT5E_SEMESTER && c.shift === BSIT5E_SHIFT)
  );
  if (!bsit5Class) {
    bsit5Class = {
      id: BSIT5E_CLASS_ID,
      departmentId: itDept.id,
      name: 'BS-IT Semester 5',
      program: 'BS Information Technology',
      semester: BSIT5E_SEMESTER,
      shift: BSIT5E_SHIFT,
      createdAt: CREATED_AT,
    };
    params.classes.push(bsit5Class);
    changed = true;
  }

  let bsit5SecE = params.sections.find(
    (s) =>
      s.id === BSIT5E_SECTION_ID ||
      (s.classId === bsit5Class.id && s.name.toUpperCase() === BSIT5E_SECTION_NAME)
  );
  if (!bsit5SecE) {
    bsit5SecE = {
      id: BSIT5E_SECTION_ID,
      classId: bsit5Class.id,
      departmentId: itDept.id,
      name: BSIT5E_SECTION_NAME,
      enrolledStudents: BSIT5E_STUDENTS.length,
      maxCapacity: 50,
      students: [],
      createdAt: CREATED_AT,
    };
    params.sections.push(bsit5SecE);
    changed = true;
  }

  // Ensure every class in the university has at least 2 sections (e.g. A & B)
  for (const cls of params.classes) {
    const clsSections = params.sections.filter((s) => s.classId === cls.id);
    if (clsSections.length < 2) {
      const existingNames = new Set(clsSections.map((s) => s.name.toUpperCase()));
      const needed = ['A', 'B', 'C'];
      for (const candidate of needed) {
        if (params.sections.filter((s) => s.classId === cls.id).length >= 2) break;
        if (existingNames.has(candidate)) continue;
        params.sections.push({
          id: `sec-${cls.id.replace(/^cls-/, '')}-${candidate.toLowerCase()}`,
          classId: cls.id,
          departmentId: cls.departmentId,
          name: candidate,
          enrolledStudents: 40,
          maxCapacity: 50,
          students: [],
          createdAt: CREATED_AT,
        });
        existingNames.add(candidate);
        changed = true;
      }
    }
  }

  // 4. Add BSIT-5E Subjects (7 courses + JUMMAH BREAK)
  const subjectIdMap = new Map<string, string>();
  for (const sub of BSIT5E_SUBJECTS) {
    const existing = params.subjects.find((x) => x.id === sub.id);
    if (!existing) {
      const mappedTeacherId = sub.teacherId ? teacherIdMap.get(sub.teacherId) || sub.teacherId : '';
      params.subjects.push({
        ...sub,
        departmentId: itDept.id,
        assignedDepartmentIds: [itDept.id],
        classId: bsit5Class.id,
        sectionId: bsit5SecE.id,
        teacherId: mappedTeacherId,
      });
      subjectIdMap.set(sub.id, sub.id);
      changed = true;
    } else {
      subjectIdMap.set(sub.id, existing.id);
    }
  }

  // 5. Add exact BSIT-5E Weekly Timetable (20 lectures/labs + Friday JUMMAH BREAK)
  const roomIdMap = new Map<string, string>();
  for (const room of BSIT5E_ROOMS) {
    const found = params.rooms.find(
      (r) => r.id === room.id || r.code.trim().toLowerCase() === room.code.trim().toLowerCase()
    );
    roomIdMap.set(room.id, found ? found.id : room.id);
  }
  for (const row of BSIT5E_TIMETABLE) {
    const exists = params.timetable.some(
      (e) =>
        e.id === row.id ||
        (e.departmentId === itDept.id &&
          e.semester === BSIT5E_SEMESTER &&
          e.shift === BSIT5E_SHIFT &&
          (e.section || '').toUpperCase() === BSIT5E_SECTION_NAME &&
          e.day === row.day &&
          e.slotIndex === row.slotIndex)
    );
    if (!exists) {
      params.timetable.push({
        ...row,
        departmentId: itDept.id,
        classId: bsit5Class.id,
        sectionId: bsit5SecE.id,
        subjectId: subjectIdMap.get(row.subjectId) || row.subjectId,
        teacherId: row.teacherId ? teacherIdMap.get(row.teacherId) || row.teacherId : '',
        roomId: roomIdMap.get(row.roomId) || row.roomId,
      });
      changed = true;
    }
  }

  // 6. Add 21 Exact Real Students into BSIT-5E (first 17 Paid, last 4 Unpaid)
  bsit5SecE.students = bsit5SecE.students || [];
  for (const stu of BSIT5E_STUDENTS) {
    const exists = params.students.some(
      (x) =>
        x.id === stu.id ||
        x.rollNumber.trim().toUpperCase() === stu.rollNumber.trim().toUpperCase()
    );
    if (!exists) {
      const record: StudentAccount & { passwordHash?: string } = {
        ...stu,
        departmentId: itDept.id,
        classId: bsit5Class.id,
        sectionId: bsit5SecE.id,
        ...(params.defaultStudentPasswordHash ? { passwordHash: params.defaultStudentPasswordHash } : {}),
      };
      params.students.push(record);
      changed = true;
    }
    if (!bsit5SecE.students.some((s) => s.rollNumber === stu.rollNumber)) {
      bsit5SecE.students.push({ id: stu.id, rollNumber: stu.rollNumber, name: stu.name });
      changed = true;
    }
  }
  bsit5SecE.enrolledStudents = Math.max(bsit5SecE.enrolledStudents || 0, BSIT5E_STUDENTS.length);

  // 7. Ensure 40+ demo students in OTHER sections (beyond the 21 real BSIT-5E students)
  const otherSections = params.sections.filter((s) => s.id !== bsit5SecE.id);
  const currentOtherCount = params.students.filter((s) => s.sectionId !== bsit5SecE.id).length;
  const targetOtherStudents = 42;
  if (otherSections.length > 0 && currentOtherCount < targetOtherStudents) {
    let addedIdx = 0;
    for (let i = currentOtherCount; i < targetOtherStudents; i++) {
      addedIdx++;
      const roll = `CG-F26-${String(i + 101).padStart(3, '0')}`;
      const id = `stu-demo-other-${i + 1}`;
      if (params.students.some((s) => s.id === id || s.rollNumber === roll)) continue;
      const sec = otherSections[i % otherSections.length];
      const cls = params.classes.find((c) => c.id === sec.classId);
      const first = EXTRA_DEMO_STUDENTS_FIRST[i % EXTRA_DEMO_STUDENTS_FIRST.length];
      const last = EXTRA_DEMO_STUDENTS_LAST[Math.floor(i / EXTRA_DEMO_STUDENTS_FIRST.length) % EXTRA_DEMO_STUDENTS_LAST.length];
      const feePaid = i % 4 !== 0;
      const demoStu: StudentAccount & { passwordHash?: string } = {
        id,
        rollNumber: roll,
        name: `${first} ${last}`,
        email: `${roll.toLowerCase()}@student.campusgrid.edu`,
        departmentId: sec.departmentId,
        classId: sec.classId,
        sectionId: sec.id,
        semester: cls?.semester || 1,
        section: sec.name,
        shift: cls?.shift || 'Morning',
        admissionApplicationId: null,
        feeStatus: feePaid ? 'Paid' : 'Unpaid',
        feeAmount: 72000,
        feeDueDate: '2026-12-30',
        feePaidAt: feePaid ? CREATED_AT : null,
        challanNumber: `CH-DEMO-${String(i + 101).padStart(3, '0')}`,
        status: 'Active',
        createdAt: CREATED_AT,
        ...(params.defaultStudentPasswordHash ? { passwordHash: params.defaultStudentPasswordHash } : {}),
      };
      params.students.push(demoStu);
      sec.students = sec.students || [];
      if (!sec.students.some((st) => st.rollNumber === roll)) {
        sec.students.push({ id, rollNumber: roll, name: demoStu.name });
      }
      changed = true;
    }
  }

  return { changed };
}
