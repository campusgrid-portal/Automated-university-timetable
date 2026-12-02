import {
  DEFAULT_SHIFT_CONFIG,
  computeDynamicTimeSlots,
  type AcademicClass,
  type AdmissionApplication,
  type AppState,
  type AttendanceRecord,
  type ClassSection,
  type Department,
  type ExamNotification,
  type FeedbackWindowConfig,
  type NoticeItem,
  type Room,
  type ShiftConfig,
  type ShiftType,
  type StudentAccount,
  type Subject,
  type SubjectCategory,
  type Teacher,
  type TeacherShift,
  type TimeSlot,
  type TimetableEntry,
  type VerificationReport,
} from '../types/timetable';
import { generateTimetable } from './scheduler';

export const DEFAULT_DEPARTMENTS: Department[] = [
  { id: 'dept-it', code: 'IT', name: 'Information Technology', faculty: 'Science' },
  { id: 'dept-cs', code: 'CS', name: 'Computer Science', faculty: 'Science' },
  { id: 'dept-se', code: 'SE', name: 'Software Engineering', faculty: 'Science' },
  { id: 'dept-ds', code: 'DS', name: 'Data Science', faculty: 'Science' },
  { id: 'dept-bba', code: 'BBA', name: 'Business Administration', faculty: 'Arts' },
];

export const DEFAULT_PASSWORDS: Record<string, string> = {
  'dept-it': 'Admin@123',
  'dept-cs': 'Admin@123',
  'dept-se': 'Admin@123',
  'dept-ds': 'Admin@123',
  'dept-bba': 'Admin@123',
};

// 30 Lecture Rooms (Room 101–115, Room 201–215, capacities 50–70)
// + 14 Dedicated Labs (explicitly type: 'Lab') = 44 Rooms Total
const LECTURE_ROOMS: Room[] = [
  ...[101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115].map((num, idx): Room => ({
    id: `rm-lh-${num}`,
    code: `Room ${num}`,
    name: `Lecture Room ${num}`,
    type: 'Lecture Hall',
    capacity: 50 + (idx % 5) * 5,
    building: 'Academic Block A',
    departmentId: null,
    equipment: idx % 2 === 0 ? ['Projector', 'Smart Board', 'Whiteboard'] : ['Projector', 'Whiteboard'],
    isOperational: true,
  })),
  ...[201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215].map((num, idx): Room => ({
    id: `rm-lh-${num}`,
    code: `Room ${num}`,
    name: `Lecture Room ${num}`,
    type: 'Lecture Hall',
    capacity: 50 + ((idx + 2) % 5) * 5,
    building: 'Academic Block B',
    departmentId: null,
    equipment: idx % 2 === 0 ? ['Projector', 'Multimedia', 'Whiteboard'] : ['Projector', 'Whiteboard'],
    isOperational: true,
  })),
];

const DEDICATED_LABS: Room[] = [
  {
    id: 'rm-lab-prog1',
    code: 'LAB-01',
    name: 'Programming Lab 1',
    type: 'Lab',
    capacity: 52,
    building: 'Computing Block',
    departmentId: 'dept-cs',
    equipment: ['Workstations', 'Projector', 'C++/Python IDE'],
    isOperational: true,
  },
  {
    id: 'rm-lab-prog2',
    code: 'LAB-02',
    name: 'Programming Lab 2',
    type: 'Lab',
    capacity: 52,
    building: 'Computing Block',
    departmentId: 'dept-it',
    equipment: ['Workstations', 'Projector', 'VS Code'],
    isOperational: true,
  },
  {
    id: 'rm-lab-net',
    code: 'LAB-03',
    name: 'Networking Lab',
    type: 'Lab',
    capacity: 50,
    building: 'IT & Networks Wing',
    departmentId: 'dept-it',
    equipment: ['Cisco Routers', 'Switches', 'Workstations', 'Packet Tracer'],
    isOperational: true,
  },
  {
    id: 'rm-lab-db',
    code: 'LAB-04',
    name: 'Database Lab',
    type: 'Lab',
    capacity: 52,
    building: 'Computing Block',
    departmentId: 'dept-cs',
    equipment: ['Workstations', 'PostgreSQL Server', 'Projector'],
    isOperational: true,
  },
  {
    id: 'rm-lab-aids',
    code: 'LAB-05',
    name: 'AI & Data Science Lab',
    type: 'Lab',
    capacity: 52,
    building: 'Data Science Center',
    departmentId: 'dept-ds',
    equipment: ['GPU Workstations', 'JupyterHub', 'Projector'],
    isOperational: true,
  },
  {
    id: 'rm-lab-se',
    code: 'LAB-06',
    name: 'Software Engineering Lab',
    type: 'Lab',
    capacity: 52,
    building: 'SE Innovation Wing',
    departmentId: 'dept-se',
    equipment: ['Workstations', 'CASE Tools', 'Projector'],
    isOperational: true,
  },
  {
    id: 'rm-lab-dld',
    code: 'LAB-07',
    name: 'Hardware & Digital Logic Lab',
    type: 'Lab',
    capacity: 50,
    building: 'Electronics & DLD Wing',
    departmentId: null,
    equipment: ['Oscilloscopes', 'Logic Trainers', 'FPGA Kits', 'Multimeters'],
    isOperational: true,
  },
  {
    id: 'rm-lab-web',
    code: 'LAB-08',
    name: 'Web & Mobile App Lab',
    type: 'Lab',
    capacity: 52,
    building: 'IT & SE Wing',
    departmentId: 'dept-it',
    equipment: ['Workstations', 'Android Emulators', 'Projector'],
    isOperational: true,
  },
  {
    id: 'rm-lab-cyber',
    code: 'LAB-09',
    name: 'Cyber Security & Forensics Lab',
    type: 'Lab',
    capacity: 50,
    building: 'IT & Networks Wing',
    departmentId: 'dept-it',
    equipment: ['Workstations', 'Virtualization Sandbox', 'Wireshark Suite'],
    isOperational: true,
  },
  {
    id: 'rm-lab-bigdata',
    code: 'LAB-10',
    name: 'Big Data & Cloud Computing Lab',
    type: 'Lab',
    capacity: 52,
    building: 'Data Science Center',
    departmentId: 'dept-ds',
    equipment: ['Cluster Nodes', 'GPU Workstations', 'Docker Swarm'],
    isOperational: true,
  },
  {
    id: 'rm-lab-os',
    code: 'LAB-11',
    name: 'Operating Systems & Architecture Lab',
    type: 'Lab',
    capacity: 52,
    building: 'Computing Block',
    departmentId: 'dept-cs',
    equipment: ['Linux Workstations', 'Assembly Simulators', 'Projector'],
    isOperational: true,
  },
  {
    id: 'rm-lab-ml',
    code: 'LAB-12',
    name: 'Machine Learning & Vision Lab',
    type: 'Lab',
    capacity: 50,
    building: 'Data Science Center',
    departmentId: 'dept-ds',
    equipment: ['RTX GPU Workstations', 'Python ML Stack', 'Smart Board'],
    isOperational: true,
  },
  {
    id: 'rm-lab-sqa',
    code: 'LAB-13',
    name: 'Software Quality & Testing Lab',
    type: 'Lab',
    capacity: 50,
    building: 'SE Innovation Wing',
    departmentId: 'dept-se',
    equipment: ['Workstations', 'Selenium/CI Suites', 'Projector'],
    isOperational: true,
  },
  {
    id: 'rm-lab-fyp',
    code: 'LAB-14',
    name: 'FYP & Computing Innovation Lab',
    type: 'Lab',
    capacity: 56,
    building: 'Central Computing Complex',
    departmentId: null,
    equipment: ['Workstations', 'Smart Board', 'IoT Kits', 'Projector'],
    isOperational: true,
  },
];

export const DEFAULT_ROOMS: Room[] = [...LECTURE_ROOMS, ...DEDICATED_LABS];

interface TeacherSeedSpec {
  name: string;
  qualification: string;
  departmentId: string;
  shift: TeacherShift;
  isCompulsory?: boolean;
}

const TEACHER_SPECS: TeacherSeedSpec[] = [
  // ================= IT DEPARTMENT (27 Teachers: 0..26) =================
  { name: 'Dr. Muhammad Tariq', qualification: 'PhD Information Technology', departmentId: 'dept-it', shift: 'Both' },
  { name: 'Dr. Ayesha Siddiqui', qualification: 'PhD Computer Networks', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Prof. Kamran Ahmed', qualification: 'PhD Cyber Security', departmentId: 'dept-it', shift: 'Both' },
  { name: 'Dr. Zeeshan Haider', qualification: 'PhD Cloud Computing', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Ms. Fatima Noor', qualification: 'MS Information Technology', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Mr. Bilal Mahmood', qualification: 'MS Network Security', departmentId: 'dept-it', shift: 'Evening' },
  { name: 'Dr. Saima Khalid', qualification: 'PhD Distributed Systems', departmentId: 'dept-it', shift: 'Both' },
  { name: 'Mr. Usman Ghani', qualification: 'MS Web Engineering', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Ms. Hina Pervaiz', qualification: 'MS Mobile Computing', departmentId: 'dept-it', shift: 'Evening' },
  { name: 'Dr. Rizwanullah', qualification: 'PhD Artificial Intelligence', departmentId: 'dept-it', shift: 'Both' },
  { name: 'Dr. Tariq Mehmood Qureshi', qualification: 'PhD Information Systems', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Engr. Saadullah Khan', qualification: 'MS Telecommunication & Networks', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Ms. Sadia Jabeen', qualification: 'MS Information Technology', departmentId: 'dept-it', shift: 'Both' },
  { name: 'Mr. Hamza Farooq', qualification: 'MS Cyber Forensics', departmentId: 'dept-it', shift: 'Evening' },
  { name: 'Dr. Noman Yousaf', qualification: 'PhD Enterprise Systems', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Ms. Mahnoor Raza', qualification: 'MS Human Computer Interaction', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Mr. Waqas Anwar', qualification: 'MS Cloud Infrastructure', departmentId: 'dept-it', shift: 'Evening' },
  { name: 'Dr. Farah Deeba', qualification: 'PhD Software & IT Systems', departmentId: 'dept-it', shift: 'Both' },
  { name: 'Mr. Adeel ur Rehman', qualification: 'MS Computer Networks', departmentId: 'dept-it', shift: 'Morning' },
  { name: 'Ms. Zainab Bukhari', qualification: 'MS Database Systems', departmentId: 'dept-it', shift: 'Evening' },
  { name: 'Dr. Kashif Raza', qualification: 'PhD Internet of Things', departmentId: 'dept-it', shift: 'Both' },
  { name: 'Mr. Sohail Akhtar', qualification: 'MS Information Security', departmentId: 'dept-it', shift: 'Evening' },
  { name: 'Ms. Rabia Basri', qualification: 'MS Web Technologies', departmentId: 'dept-it', shift: 'Morning' },
  // Compulsory & Visiting Faculty anchored in IT (4)
  { name: 'Dr. Hafiz Abdul Rehman', qualification: 'PhD Islamic Studies (Visiting/Compulsory)', departmentId: 'dept-it', shift: 'Both', isCompulsory: true },
  { name: 'Prof. Nasreen Akhter', qualification: 'MPhil English Linguistics (Visiting/Compulsory)', departmentId: 'dept-it', shift: 'Both', isCompulsory: true },
  { name: 'Dr. Shahid Nadeem', qualification: 'PhD Applied Mathematics (Visiting/Compulsory)', departmentId: 'dept-it', shift: 'Both', isCompulsory: true },
  { name: 'Mr. Faisal Masood', qualification: 'MPhil Pakistan Studies (Visiting/Compulsory)', departmentId: 'dept-it', shift: 'Both', isCompulsory: true },

  // ================= CS DEPARTMENT (27 Teachers: 27..53) =================
  { name: 'Prof. Dr. Arshad Ali', qualification: 'PhD Computer Science', departmentId: 'dept-cs', shift: 'Both' },
  { name: 'Dr. Humaira Naz', qualification: 'PhD Algorithms & Complexity', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Dr. Imranullah Jan', qualification: 'PhD Operating Systems', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Dr. Zubair Ahmed Shaikh', qualification: 'PhD Compiler Construction', departmentId: 'dept-cs', shift: 'Both' },
  { name: 'Ms. Amna Bibi', qualification: 'MS Computer Science', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Mr. Salman Haider', qualification: 'MS Parallel Computing', departmentId: 'dept-cs', shift: 'Evening' },
  { name: 'Dr. Tahira Yasmin', qualification: 'PhD Machine Learning', departmentId: 'dept-cs', shift: 'Both' },
  { name: 'Mr. Danial Qureshi', qualification: 'MS Computer Architecture', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Ms. Iqra Shoukat', qualification: 'MS Data Structures & AI', departmentId: 'dept-cs', shift: 'Evening' },
  { name: 'Dr. Mudassar Iqbal', qualification: 'PhD Computer Vision', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Mr. Talha Bin Tariq', qualification: 'MS Information Security', departmentId: 'dept-cs', shift: 'Both' },
  { name: 'Ms. Nimra Waheed', qualification: 'MS Database Management', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Dr. Asifullah Khan', qualification: 'PhD Deep Learning', departmentId: 'dept-cs', shift: 'Both' },
  { name: 'Mr. Yasir Arafat', qualification: 'MS Computer Networks', departmentId: 'dept-cs', shift: 'Evening' },
  { name: 'Ms. Arooj Fatima', qualification: 'MS Digital Logic & Systems', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Dr. Khalid Javed', qualification: 'PhD Theory of Computation', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Mr. Fahadullah Afridi', qualification: 'MS Distributed Computing', departmentId: 'dept-cs', shift: 'Evening' },
  { name: 'Ms. Sumaira Tabassum', qualification: 'MS Computer Science', departmentId: 'dept-cs', shift: 'Both' },
  { name: 'Dr. Sajjad Hussain', qualification: 'PhD Embedded Systems', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Mr. Haris Bin Khalid', qualification: 'MS Mobile & Web Systems', departmentId: 'dept-cs', shift: 'Evening' },
  { name: 'Ms. Mariam Nawazish', qualification: 'MS Artificial Intelligence', departmentId: 'dept-cs', shift: 'Morning' },
  { name: 'Dr. Awais Majeed', qualification: 'PhD High Performance Computing', departmentId: 'dept-cs', shift: 'Both' },
  { name: 'Mr. Junaid Jamshedi', qualification: 'MS Cloud & DevOps', departmentId: 'dept-cs', shift: 'Evening' },
  // Compulsory & Visiting Faculty anchored in CS (4)
  { name: 'Mufti Dr. Habibullah Chishti', qualification: 'PhD Quranic & Islamic Studies (Visiting/Compulsory)', departmentId: 'dept-cs', shift: 'Both', isCompulsory: true },
  { name: 'Ms. Shazia Kausar', qualification: 'MPhil English Literature (Visiting/Compulsory)', departmentId: 'dept-cs', shift: 'Both', isCompulsory: true },
  { name: 'Dr. Munir Ahmad', qualification: 'PhD Probability & Statistics (Visiting/Compulsory)', departmentId: 'dept-cs', shift: 'Both', isCompulsory: true },
  { name: 'Mr. Abrar Hussain Shah', qualification: 'MS Entrepreneurship & Management (Visiting/Compulsory)', departmentId: 'dept-cs', shift: 'Both', isCompulsory: true },

  // ================= SE DEPARTMENT (26 Teachers: 54..79) =================
  { name: 'Prof. Dr. Naveed Ikram', qualification: 'PhD Software Engineering', departmentId: 'dept-se', shift: 'Both' },
  { name: 'Dr. Rubina Kausar', qualification: 'PhD Software Architecture', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Dr. Wasif Nisar', qualification: 'PhD Software Quality Assurance', departmentId: 'dept-se', shift: 'Both' },
  { name: 'Ms. Bushra Tariq', qualification: 'MS Software Engineering', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Mr. Owais Ahmed', qualification: 'MS Agile & DevOps', departmentId: 'dept-se', shift: 'Evening' },
  { name: 'Dr. Ghulam Mustafa', qualification: 'PhD Formal Methods', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Ms. Sanaullah Malik', qualification: 'MS Requirements Engineering', departmentId: 'dept-se', shift: 'Both' },
  { name: 'Mr. Rehan Raza', qualification: 'MS Web Application Engineering', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Dr. Samina Nazir', qualification: 'PhD Empirical Software Engineering', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Mr. Hassan Raza Kazmi', qualification: 'MS Software Testing', departmentId: 'dept-se', shift: 'Evening' },
  { name: 'Ms. Laiba Arif', qualification: 'MS UI/UX & HCI', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Dr. Mazhar Javed', qualification: 'PhD Model-Driven Engineering', departmentId: 'dept-se', shift: 'Both' },
  { name: 'Mr. Umair Abdullah', qualification: 'MS Cloud Native Architecture', departmentId: 'dept-se', shift: 'Evening' },
  { name: 'Ms. Sidra Tul Muntaha', qualification: 'MS Software Project Management', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Dr. Adnan Amin', qualification: 'PhD Software Analytics', departmentId: 'dept-se', shift: 'Both' },
  { name: 'Mr. Shahzad Alam', qualification: 'MS Mobile Software Systems', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Ms. Mehwish Hayat Gillani', qualification: 'MS Software Security', departmentId: 'dept-se', shift: 'Evening' },
  { name: 'Dr. Farhan Aadil', qualification: 'PhD Intelligent Software Systems', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Mr. Qaiser Abbas', qualification: 'MS Enterprise Integration', departmentId: 'dept-se', shift: 'Evening' },
  { name: 'Ms. Kiran Zahra', qualification: 'MS Software Construction', departmentId: 'dept-se', shift: 'Both' },
  { name: 'Dr. Khurram Shahzad', qualification: 'PhD Business Process Modeling', departmentId: 'dept-se', shift: 'Morning' },
  { name: 'Mr. Tayyab Nawaz', qualification: 'MS Distributed Software Systems', departmentId: 'dept-se', shift: 'Evening' },
  // Compulsory & Visiting Faculty anchored in SE (4)
  { name: 'Dr. Maulana Zafar Iqbal', qualification: 'PhD Islamic Studies & Tafseer (Visiting/Compulsory)', departmentId: 'dept-se', shift: 'Both', isCompulsory: true },
  { name: 'Ms. Humera Sadiq', qualification: 'MPhil Applied Linguistics (Visiting/Compulsory)', departmentId: 'dept-se', shift: 'Both', isCompulsory: true },
  { name: 'Dr. Rashid Mahmood', qualification: 'PhD Linear Algebra & Calculus (Visiting/Compulsory)', departmentId: 'dept-se', shift: 'Both', isCompulsory: true },
  { name: 'Mr. Tariq Aziz', qualification: 'MPhil Constitutional & Pak Studies (Visiting/Compulsory)', departmentId: 'dept-se', shift: 'Both', isCompulsory: true },

  // ================= DS DEPARTMENT (25 Teachers: 80..104) =================
  { name: 'Prof. Dr. Wajid Ali', qualification: 'PhD Data Science', departmentId: 'dept-ds', shift: 'Both' },
  { name: 'Dr. Zunaira Aslam', qualification: 'PhD Big Data Analytics', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Dr. Babar Shahzaad', qualification: 'PhD Deep Learning & NLP', departmentId: 'dept-ds', shift: 'Both' },
  { name: 'Ms. Komal Iftikhar', qualification: 'MS Data Science', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Mr. Shehryar Khan', qualification: 'MS Data Engineering', departmentId: 'dept-ds', shift: 'Evening' },
  { name: 'Dr. Naeem Iqbal', qualification: 'PhD Statistical Learning', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Ms. Areeba Saleem', qualification: 'MS Business Intelligence', departmentId: 'dept-ds', shift: 'Both' },
  { name: 'Mr. Arsalan Tariq', qualification: 'MS Machine Learning Operations', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Dr. Sumbal Rehman', qualification: 'PhD Computational Statistics', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Mr. Mohsin Ali Shah', qualification: 'MS Data Mining & Warehousing', departmentId: 'dept-ds', shift: 'Evening' },
  { name: 'Ms. Wardah Javed', qualification: 'MS Predictive Analytics', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Dr. Attique ur Rehman', qualification: 'PhD Computer Vision & AI', departmentId: 'dept-ds', shift: 'Both' },
  { name: 'Mr. Hamza Suleman', qualification: 'MS Cloud Data Platforms', departmentId: 'dept-ds', shift: 'Evening' },
  { name: 'Ms. Duaa Fatima', qualification: 'MS Natural Language Processing', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Dr. Yasir Mehmood', qualification: 'PhD Recommender Systems', departmentId: 'dept-ds', shift: 'Both' },
  { name: 'Mr. Muneeb Ahmad', qualification: 'MS Quantitative Data Science', departmentId: 'dept-ds', shift: 'Evening' },
  { name: 'Ms. Rimsha Khalid', qualification: 'MS Data Visualization', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Dr. Jawad Shafi', qualification: 'PhD Graph & Network Analytics', departmentId: 'dept-ds', shift: 'Morning' },
  { name: 'Mr. Zohaib Hassan', qualification: 'MS Applied AI & Robotics', departmentId: 'dept-ds', shift: 'Evening' },
  { name: 'Ms. Alishba Tariq', qualification: 'MS Big Data Systems', departmentId: 'dept-ds', shift: 'Both' },
  { name: 'Dr. Waqas Haider Bangyal', qualification: 'PhD Swarm Intelligence & ML', departmentId: 'dept-ds', shift: 'Morning' },
  // Compulsory & Visiting Faculty anchored in DS (4)
  { name: 'Dr. Muhammad Ilyas Azami', qualification: 'PhD Islamic Studies & Quran (Visiting/Compulsory)', departmentId: 'dept-ds', shift: 'Both', isCompulsory: true },
  { name: 'Ms. Naila Ambreen', qualification: 'MPhil Technical English (Visiting/Compulsory)', departmentId: 'dept-ds', shift: 'Both', isCompulsory: true },
  { name: 'Dr. Sajid Iqbal', qualification: 'PhD Statistics & Stochastic Models (Visiting/Compulsory)', departmentId: 'dept-ds', shift: 'Both', isCompulsory: true },
  { name: 'Mr. Kamran Yousafzai', qualification: 'MBA / MPhil Engineering Management (Visiting/Compulsory)', departmentId: 'dept-ds', shift: 'Both', isCompulsory: true },

  // ================= BBA DEPARTMENT (15 Teachers: 105..119) =================
  { name: 'Prof. Dr. Shakeel Ahmed', qualification: 'PhD Management Sciences', departmentId: 'dept-bba', shift: 'Both' },
  { name: 'Dr. Naila Qureshi', qualification: 'PhD Finance & Banking', departmentId: 'dept-bba', shift: 'Morning' },
  { name: 'Dr. Salman Raza', qualification: 'PhD Marketing Strategy', departmentId: 'dept-bba', shift: 'Both' },
  { name: 'Ms. Ayesha Farooqui', qualification: 'MS Human Resource Management', departmentId: 'dept-bba', shift: 'Morning' },
  { name: 'Mr. Kamran Siddiqui', qualification: 'MS Supply Chain Management', departmentId: 'dept-bba', shift: 'Evening' },
  { name: 'Dr. Nadia Hussain', qualification: 'PhD Organizational Behavior', departmentId: 'dept-bba', shift: 'Morning' },
  { name: 'Mr. Razaullah Khan', qualification: 'MS Corporate Accounting', departmentId: 'dept-bba', shift: 'Both' },
  { name: 'Ms. Hira Tariq', qualification: 'MBA / MS Digital Marketing', departmentId: 'dept-bba', shift: 'Morning' },
  { name: 'Dr. Faisal Mahmood', qualification: 'PhD Business Economics', departmentId: 'dept-bba', shift: 'Both' },
  { name: 'Mr. Adeel Shah', qualification: 'MS Management Information Systems', departmentId: 'dept-bba', shift: 'Evening' },
  { name: 'Ms. Sana Javed', qualification: 'MS Entrepreneurship & Innovation', departmentId: 'dept-bba', shift: 'Morning' },
  { name: 'Dr. Farhan Raza', qualification: 'PhD Operations & Quality Management', departmentId: 'dept-bba', shift: 'Morning' },
  // Compulsory & Visiting Faculty anchored in BBA (3)
  { name: 'Dr. Muhammad Azam', qualification: 'PhD Islamic Studies & Ethics (Visiting/Compulsory)', departmentId: 'dept-bba', shift: 'Both', isCompulsory: true },
  { name: 'Ms. Sadia Noor', qualification: 'MPhil Business English (Visiting/Compulsory)', departmentId: 'dept-bba', shift: 'Both', isCompulsory: true },
  { name: 'Mr. Waqar Younas', qualification: 'MPhil Quantitative & Business Stats (Visiting/Compulsory)', departmentId: 'dept-bba', shift: 'Both', isCompulsory: true },
  // Additional Dedicated Visiting / General Education Faculty (6) for balanced cross-department load
  { name: 'Qari Dr. Abdul Quddus', qualification: 'PhD Quranic Studies & Tafseer (Visiting/Compulsory)', departmentId: 'dept-it', shift: 'Both', isCompulsory: true },
  { name: 'Dr. Rukhsana Kausar', qualification: 'PhD Applied Statistics & Probability (Visiting/Compulsory)', departmentId: 'dept-cs', shift: 'Both', isCompulsory: true },
  { name: 'Prof. Anwar ul Haq', qualification: 'MPhil English Communication (Visiting/Compulsory)', departmentId: 'dept-se', shift: 'Both', isCompulsory: true },
  { name: 'Dr. Zulfiqar Ali Shah', qualification: 'PhD Mathematics & Statistics (Visiting/Compulsory)', departmentId: 'dept-ds', shift: 'Both', isCompulsory: true },
  { name: 'Dr. Tahira Bibi', qualification: 'PhD Islamic & Quranic Sciences (Visiting/Compulsory)', departmentId: 'dept-cs', shift: 'Both', isCompulsory: true },
  { name: 'Mr. Kamran Qureshi', qualification: 'MPhil Pakistan Studies & Ethics (Visiting/Compulsory)', departmentId: 'dept-bba', shift: 'Both', isCompulsory: true },
];

export const DEFAULT_TEACHERS: Teacher[] = TEACHER_SPECS.map((spec, idx) => {
  const num = 101 + idx;
  const slug = spec.name
    .toLowerCase()
    .replace(/^(prof\.|dr\.|ms\.|mr\.|engr\.|mufti|maulana)\s+/g, '')
    .replace(/^(prof\.|dr\.|ms\.|mr\.|engr\.)\s+/g, '')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');

  return {
    id: `tch-${num}`,
    employeeCode: `FAC-${num}`,
    name: spec.name,
    email: `${slug}.${num}@campusgrid.edu`,
    qualification: spec.qualification,
    departmentId: spec.departmentId,
    shift: spec.shift,
    maxLecturesPerDay: spec.shift === 'Both' ? 4 : 3,
    maxLecturesPerWeek: spec.shift === 'Both' ? 16 : 12,
    unavailableDays: [],
    unavailableSlots: [],
  };
});

interface CourseBlueprint {
  codePrefix: string;
  name: string;
  category: SubjectCategory;
  parentDepartmentId?: string;
  lecturesPerWeek: number;
  isLab: boolean;
  labHoursPerWeek?: number;
  requiredEquipment?: string;
}

const COMPULSORY_SEMS: Record<number, CourseBlueprint[]> = {
  1: [
    { codePrefix: 'ENG-101', name: 'Functional English', category: 'Arts & Humanities', parentDepartmentId: 'English & Humanities', lecturesPerWeek: 3, isLab: false },
    { codePrefix: 'FQ-101', name: 'Fahm-e-Quran-I', category: 'General Education', parentDepartmentId: 'Islamic Studies', lecturesPerWeek: 2, isLab: false },
    { codePrefix: 'MTH-101', name: 'Calculus & Analytical Geometry', category: 'Math & Science', parentDepartmentId: 'Mathematics & Statistics', lecturesPerWeek: 3, isLab: false },
  ],
  2: [
    { codePrefix: 'ENG-102', name: 'Expository Writing', category: 'Arts & Humanities', parentDepartmentId: 'English & Humanities', lecturesPerWeek: 3, isLab: false },
    { codePrefix: 'PST-101', name: 'Ideology and Constitution of Pakistan', category: 'General Education', parentDepartmentId: 'Pakistan Studies', lecturesPerWeek: 2, isLab: false },
    { codePrefix: 'FQ-102', name: 'Fahm-e-Quran-II', category: 'General Education', parentDepartmentId: 'Islamic Studies', lecturesPerWeek: 2, isLab: false },
  ],
  3: [
    { codePrefix: 'MTH-201', name: 'Linear Algebra', category: 'Math & Science', parentDepartmentId: 'Mathematics & Statistics', lecturesPerWeek: 3, isLab: false },
    { codePrefix: 'ISL-201', name: 'Islamic Studies', category: 'General Education', parentDepartmentId: 'Islamic Studies', lecturesPerWeek: 2, isLab: false },
  ],
  4: [
    { codePrefix: 'STA-202', name: 'Probability & Statistics', category: 'Math & Science', parentDepartmentId: 'Mathematics & Statistics', lecturesPerWeek: 3, isLab: false },
  ],
  5: [
    { codePrefix: 'ENG-301', name: 'Technical & Business Writing', category: 'Arts & Humanities', parentDepartmentId: 'English & Humanities', lecturesPerWeek: 3, isLab: false },
  ],
  6: [
    { codePrefix: 'GEN-302', name: 'Professional Practices & Ethics', category: 'General Education', parentDepartmentId: 'General Education', lecturesPerWeek: 3, isLab: false },
  ],
  7: [
    { codePrefix: 'MGT-401', name: 'Entrepreneurship', category: 'Interdisciplinary', parentDepartmentId: 'Management Sciences', lecturesPerWeek: 3, isLab: false },
  ],
  8: [
    { codePrefix: 'MGT-402', name: 'IT Management & Leadership', category: 'Interdisciplinary', parentDepartmentId: 'Management Sciences', lecturesPerWeek: 3, isLab: false },
  ],
};

const CORE_CURRICULUM: Record<string, Record<number, CourseBlueprint[]>> = {
  'dept-it': {
    1: [
      { codePrefix: 'IT-101', name: 'Programming Fundamentals', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-102', name: 'Digital Logic Design', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1 },
    ],
    2: [
      { codePrefix: 'IT-103', name: 'Object Oriented Programming', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-104', name: 'Discrete Structures', category: 'Math & Science', parentDepartmentId: 'Mathematics & Statistics', lecturesPerWeek: 3, isLab: false },
    ],
    3: [
      { codePrefix: 'IT-201', name: 'Data Structures & Algorithms', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-202', name: 'Database Systems', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-203', name: 'Software Engineering', category: 'Core', parentDepartmentId: 'dept-se', lecturesPerWeek: 3, isLab: false },
    ],
    4: [
      { codePrefix: 'IT-204', name: 'Operating Systems', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-205', name: 'Computer Networks', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-206', name: 'System & Network Administration', category: 'Interdisciplinary', parentDepartmentId: 'dept-cs', lecturesPerWeek: 3, isLab: false },
    ],
    5: [
      { codePrefix: 'IT-301', name: 'Web Technologies', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-302', name: 'Cyber Security & Forensics', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-303', name: 'Information Security', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    6: [
      { codePrefix: 'IT-304', name: 'Mobile Application Development', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-305', name: 'Artificial Intelligence', category: 'Core', parentDepartmentId: 'dept-ds', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-306', name: 'Cloud Computing', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    7: [
      { codePrefix: 'IT-401', name: 'Final Year Project - I', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 3 },
      { codePrefix: 'IT-402', name: 'Virtualization & Cloud Infrastructure', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-403', name: 'IT Project Management', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    8: [
      { codePrefix: 'IT-404', name: 'Final Year Project - II', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 3 },
      { codePrefix: 'IT-405', name: 'Enterprise Systems Architecture', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'IT-406', name: 'Internet of Things & Edge Computing', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
  },
  'dept-cs': {
    1: [
      { codePrefix: 'CS-101', name: 'Programming Fundamentals', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-102', name: 'Digital Logic Design', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1 },
    ],
    2: [
      { codePrefix: 'CS-103', name: 'Object Oriented Programming', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-104', name: 'Discrete Structures', category: 'Math & Science', parentDepartmentId: 'Mathematics & Statistics', lecturesPerWeek: 3, isLab: false },
    ],
    3: [
      { codePrefix: 'CS-201', name: 'Data Structures & Algorithms', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-202', name: 'Database Systems', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-203', name: 'Computer Organization & Assembly', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    4: [
      { codePrefix: 'CS-204', name: 'Operating Systems', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-205', name: 'Computer Networks', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-206', name: 'Software Engineering', category: 'Core', parentDepartmentId: 'dept-se', lecturesPerWeek: 3, isLab: false },
    ],
    5: [
      { codePrefix: 'CS-301', name: 'Web Technologies', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-302', name: 'Design & Analysis of Algorithms', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'CS-303', name: 'Information Security', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 3, isLab: false },
    ],
    6: [
      { codePrefix: 'CS-304', name: 'Artificial Intelligence', category: 'Core', parentDepartmentId: 'dept-ds', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-305', name: 'Compiler Construction', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-306', name: 'Cloud Computing', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    7: [
      { codePrefix: 'CS-401', name: 'Final Year Project - I', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 3 },
      { codePrefix: 'CS-402', name: 'Machine Learning', category: 'Core', parentDepartmentId: 'dept-ds', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-403', name: 'Parallel & Distributed Computing', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    8: [
      { codePrefix: 'CS-404', name: 'Final Year Project - II', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 3 },
      { codePrefix: 'CS-405', name: 'Mobile Application Development', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'CS-406', name: 'Automata & Formal Languages', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
  },
  'dept-se': {
    1: [
      { codePrefix: 'SE-101', name: 'Programming Fundamentals', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-102', name: 'Digital Logic Design', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1 },
    ],
    2: [
      { codePrefix: 'SE-103', name: 'Object Oriented Programming', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-104', name: 'Software Engineering', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    3: [
      { codePrefix: 'SE-201', name: 'Data Structures & Algorithms', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-202', name: 'Database Systems', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-203', name: 'Software Requirements Engineering', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    4: [
      { codePrefix: 'SE-204', name: 'Operating Systems', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-205', name: 'Software Design & Architecture', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-206', name: 'Computer Networks', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 3, isLab: false },
    ],
    5: [
      { codePrefix: 'SE-301', name: 'Web Technologies', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-302', name: 'Software Construction & Development', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-303', name: 'Information Security', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 3, isLab: false },
    ],
    6: [
      { codePrefix: 'SE-304', name: 'Mobile Application Development', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-305', name: 'Software Quality Engineering', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-306', name: 'Cloud Computing', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 3, isLab: false },
    ],
    7: [
      { codePrefix: 'SE-401', name: 'Final Year Project - I', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 3 },
      { codePrefix: 'SE-402', name: 'Artificial Intelligence', category: 'Core', parentDepartmentId: 'dept-ds', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-403', name: 'Software Project Management', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    8: [
      { codePrefix: 'SE-404', name: 'Final Year Project - II', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 3 },
      { codePrefix: 'SE-405', name: 'DevOps & Continuous Delivery', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'SE-406', name: 'Software Re-Engineering', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
  },
  'dept-ds': {
    1: [
      { codePrefix: 'DS-101', name: 'Programming Fundamentals', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-102', name: 'Introduction to Data Science', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1 },
    ],
    2: [
      { codePrefix: 'DS-103', name: 'Object Oriented Programming', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-104', name: 'Discrete Structures', category: 'Math & Science', parentDepartmentId: 'Mathematics & Statistics', lecturesPerWeek: 3, isLab: false },
    ],
    3: [
      { codePrefix: 'DS-201', name: 'Data Structures & Algorithms', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-202', name: 'Database Systems', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-203', name: 'Statistical Computing with Python & R', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    4: [
      { codePrefix: 'DS-204', name: 'Operating Systems', category: 'Core', parentDepartmentId: 'dept-cs', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-205', name: 'Data Mining & Warehousing', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-206', name: 'Software Engineering', category: 'Core', parentDepartmentId: 'dept-se', lecturesPerWeek: 3, isLab: false },
    ],
    5: [
      { codePrefix: 'DS-301', name: 'Web Technologies', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-302', name: 'Artificial Intelligence', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-303', name: 'Information Security', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 3, isLab: false },
    ],
    6: [
      { codePrefix: 'DS-304', name: 'Big Data Analytics', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-305', name: 'Data Visualization & Dashboards', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-306', name: 'Cloud Computing', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 3, isLab: false },
    ],
    7: [
      { codePrefix: 'DS-401', name: 'Final Year Project - I', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 3 },
      { codePrefix: 'DS-402', name: 'Deep Learning & Neural Networks', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-403', name: 'Computer Networks', category: 'Core', parentDepartmentId: 'dept-it', lecturesPerWeek: 3, isLab: false },
    ],
    8: [
      { codePrefix: 'DS-404', name: 'Final Year Project - II', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 3 },
      { codePrefix: 'DS-405', name: 'Natural Language Processing', category: 'Core', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'DS-406', name: 'Data Privacy & Governance', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
  },
  'dept-bba': {
    1: [
      { codePrefix: 'BBA-101', name: 'Introduction to Business', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-102', name: 'Introduction to Computing & Office Automation', category: 'Interdisciplinary', parentDepartmentId: 'dept-cs', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 1 },
    ],
    2: [
      { codePrefix: 'BBA-103', name: 'Principles of Accounting', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-104', name: 'Microeconomics', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    3: [
      { codePrefix: 'BBA-201', name: 'Financial Accounting', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-202', name: 'Macroeconomics', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-203', name: 'Principles of Marketing', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    4: [
      { codePrefix: 'BBA-204', name: 'Human Resource Management', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-205', name: 'Business Finance', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-206', name: 'Management Information Systems', category: 'Interdisciplinary', parentDepartmentId: 'dept-it', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
    ],
    5: [
      { codePrefix: 'BBA-301', name: 'Cost & Management Accounting', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-302', name: 'Operations & Production Management', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-303', name: 'Organizational Behavior', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    6: [
      { codePrefix: 'BBA-304', name: 'Financial Management', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-305', name: 'E-Commerce & Digital Marketing', category: 'Interdisciplinary', parentDepartmentId: 'dept-it', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
      { codePrefix: 'BBA-306', name: 'Business Research Methods', category: 'Core', lecturesPerWeek: 3, isLab: false },
    ],
    7: [
      { codePrefix: 'BBA-401', name: 'Strategic Management', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-402', name: 'Supply Chain Management', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-403', name: 'Business Analytics & BI', category: 'Interdisciplinary', parentDepartmentId: 'dept-ds', lecturesPerWeek: 4, isLab: true, labHoursPerWeek: 1 },
    ],
    8: [
      { codePrefix: 'BBA-404', name: 'Corporate & Business Law', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-405', name: 'International Business & Trade', category: 'Core', lecturesPerWeek: 3, isLab: false },
      { codePrefix: 'BBA-406', name: 'Final Year Business Research Project', category: 'Core', lecturesPerWeek: 3, isLab: true, labHoursPerWeek: 2 },
    ],
  },
};

function isCompulsoryTeacher(t: Teacher): boolean {
  return (t.qualification || '').includes('Compulsory');
}

function buildCohortsAndSubjects(
  departments: Department[],
  teachers: Teacher[]
): {
  classes: AcademicClass[];
  sections: ClassSection[];
  subjects: Subject[];
} {
  const classes: AcademicClass[] = [];
  const sections: ClassSection[] = [];
  const subjects: Subject[] = [];
  const createdAt = '2026-08-15T08:00:00.000Z';

  // Track assigned lecture count per teacher so no teacher ever exceeds weekly cap
  const teacherAssignedHours = new Map<string, number>();
  for (const t of teachers) teacherAssignedHours.set(t.id, 0);

  const pickTeacher = (
    deptId: string,
    parentDeptId: string | undefined,
    shift: ShiftType,
    isCompulsorySubject: boolean,
    weeklyHours: number,
    seedCursor: number
  ): string => {
    const eligibleShift = teachers.filter(
      (t) => t.shift === 'Both' || t.shift === shift
    );

    const parent = (parentDeptId || '').trim();
    const isRealParentDept = departments.some((d) => d.id === parent);

    const matchesParentDiscipline = (t: Teacher): boolean => {
      const q = (t.qualification || '').toLowerCase();
      if (parent === 'Islamic Studies') return q.includes('islamic') || q.includes('quran') || q.includes('tafseer');
      if (parent === 'Mathematics & Statistics') return q.includes('math') || q.includes('stat') || q.includes('algebra') || q.includes('calculus');
      if (parent === 'English & Humanities') return q.includes('english') || q.includes('linguistics');
      if (parent === 'Pakistan Studies') return q.includes('pakistan') || q.includes('constitutional');
      if (parent === 'Management Sciences' || parent === 'General Education') {
        return q.includes('management') || q.includes('ethics') || t.departmentId === 'dept-bba';
      }
      return false;
    };

    const parentDisciplinePool = parent ? eligibleShift.filter(matchesParentDiscipline) : [];
    const parentDeptPool = isRealParentDept
      ? eligibleShift.filter((t) => t.departmentId === parent && !isCompulsoryTeacher(t))
      : [];
    const sameDeptCompulsory = eligibleShift.filter(
      (t) => t.departmentId === deptId && isCompulsoryTeacher(t)
    );
    const anyDeptCompulsory = eligibleShift.filter((t) => isCompulsoryTeacher(t));
    const sameDeptCore = eligibleShift.filter(
      (t) => t.departmentId === deptId && !isCompulsoryTeacher(t)
    );

    const pools = isCompulsorySubject
      ? [parentDisciplinePool, sameDeptCompulsory, anyDeptCompulsory, parentDeptPool, sameDeptCore, eligibleShift]
      : isRealParentDept
      ? [parentDeptPool, sameDeptCore, eligibleShift]
      : [sameDeptCore, eligibleShift];

    for (const pool of pools) {
      if (pool.length === 0) continue;
      const sorted = [...pool].sort((a, b) => {
        const loadA = teacherAssignedHours.get(a.id) || 0;
        const loadB = teacherAssignedHours.get(b.id) || 0;
        if (loadA !== loadB) return loadA - loadB;
        return a.id.localeCompare(b.id);
      });
      const softCapOk = sorted.find((t) => {
        const cur = teacherAssignedHours.get(t.id) || 0;
        const cap = t.maxLecturesPerWeek ?? (t.shift === 'Both' ? 16 : 12);
        return cur + weeklyHours <= Math.max(weeklyHours, cap - 3);
      });
      const hardCapOk =
        softCapOk ||
        sorted.find((t) => {
          const cur = teacherAssignedHours.get(t.id) || 0;
          const cap = t.maxLecturesPerWeek ?? (t.shift === 'Both' ? 16 : 12);
          return cur + weeklyHours <= cap;
        });
      if (hardCapOk) {
        teacherAssignedHours.set(
          hardCapOk.id,
          (teacherAssignedHours.get(hardCapOk.id) || 0) + weeklyHours
        );
        return hardCapOk.id;
      }
    }

    const fallbackPool = eligibleShift.length > 0 ? eligibleShift : teachers;
    const chosen = fallbackPool[seedCursor % fallbackPool.length];
    if (chosen) {
      teacherAssignedHours.set(
        chosen.id,
        (teacherAssignedHours.get(chosen.id) || 0) + weeklyHours
      );
      return chosen.id;
    }
    return teachers[0]?.id || '';
  };

  let cursor = 0;

  for (const dept of departments) {
    const eveningSemesters =
      dept.id === 'dept-it' || dept.id === 'dept-cs' ? [1, 2, 3, 4] : [1, 2];

    const cohorts: Array<{ semester: number; shift: ShiftType }> = [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((semester) => ({
        semester,
        shift: 'Morning' as ShiftType,
      })),
      ...eveningSemesters.map((semester) => ({
        semester,
        shift: 'Evening' as ShiftType,
      })),
    ];

    for (const { semester, shift } of cohorts) {
      const shiftTag = shift === 'Morning' ? 'm' : 'e';
      const classId = `cls-${dept.id}-sem${semester}-${shiftTag}`;
      const sectionId = `sec-${dept.id}-sem${semester}-${shiftTag}-a`;
      const program = dept.code === 'BBA' ? 'BBA (Hons) Business Administration' : `BS ${dept.name}`;
      const enrolled = shift === 'Morning' ? 42 : 38;

      classes.push({
        id: classId,
        departmentId: dept.id,
        name: dept.code === 'BBA' ? `BBA Semester ${semester}` : `BS-${dept.code} Semester ${semester}`,
        program,
        semester,
        shift,
        createdAt,
      });

      sections.push({
        id: sectionId,
        classId,
        departmentId: dept.id,
        name: 'A',
        enrolledStudents: enrolled,
        maxCapacity: 50,
        students: [],
        createdAt,
      });

      const coreList = CORE_CURRICULUM[dept.id]?.[semester] || [];
      const compList = COMPULSORY_SEMS[semester] || [];
      const combined = [...coreList, ...compList];

      for (const bp of combined) {
        cursor++;
        const isCompulsory =
          bp.category === 'General Education' ||
          bp.category === 'Arts & Humanities' ||
          bp.category === 'Math & Science' ||
          (bp.category === 'Interdisciplinary' && !departments.some((d) => d.id === bp.parentDepartmentId));
        const code =
          bp.category !== 'Core'
            ? `${dept.code}-${bp.codePrefix}${shift === 'Evening' ? 'E' : ''}`
            : `${bp.codePrefix}${shift === 'Evening' ? 'E' : ''}`;

        const subId = `sub-${dept.id}-s${semester}-${shiftTag}-${bp.codePrefix.toLowerCase()}`;
        const teacherId = pickTeacher(
          dept.id,
          bp.parentDepartmentId,
          shift,
          isCompulsory,
          bp.lecturesPerWeek,
          cursor
        );

        subjects.push({
          id: subId,
          code,
          name: bp.name,
          departmentId: dept.id,
          parentDepartmentId: bp.parentDepartmentId || dept.id,
          assignedDepartmentIds: [dept.id],
          classId,
          sectionId,
          semester,
          section: 'A',
          enrolledStudents: enrolled,
          shift,
          subjectCategory: bp.category,
          isLab: bp.isLab,
          labHoursPerWeek: bp.isLab ? bp.labHoursPerWeek ?? 1 : undefined,
          preferredLabType: bp.isLab ? 'Lab' : undefined,
          requiredEquipment: bp.requiredEquipment,
          lecturesPerWeek: bp.lecturesPerWeek,
          teacherId,
        });
      }
    }
  }

  return { classes, sections, subjects };
}

export interface ErpSeedData {
  shiftConfig: ShiftConfig;
  dynamicTimeSlots: TimeSlot[];
  students: StudentAccount[];
  admissions: AdmissionApplication[];
  examNotifications: ExamNotification[];
  feedbackWindow: FeedbackWindowConfig;
  attendanceRecords: AttendanceRecord[];
  notices: NoticeItem[];
}

export function buildErpSeedData(params: {
  departments: Department[];
  classes: AcademicClass[];
  sections: ClassSection[];
  subjects: Subject[];
  teachers: Teacher[];
}): ErpSeedData {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const startsAt = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const endsAt = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();

  const shiftConfig: ShiftConfig = { ...DEFAULT_SHIFT_CONFIG };
  const dynamicTimeSlots = computeDynamicTimeSlots(shiftConfig);

  const pickSection = (deptId: string, sem: number, shift: ShiftType) => {
    const cls =
      params.classes.find(
        (c) => c.departmentId === deptId && c.semester === sem && c.shift === shift
      ) || params.classes.find((c) => c.departmentId === deptId);
    const sec = cls ? params.sections.find((s) => s.classId === cls.id) : undefined;
    return { cls, sec };
  };

  const rawStudentsSpec: Array<{
    id: string;
    rollNumber: string;
    name: string;
    email: string;
    deptId: string;
    semester: number;
    shift: ShiftType;
    feeStatus: 'Paid' | 'Unpaid';
    feeAmount: number;
    challanNumber: string;
  }> = [
    {
      id: 'stu-cs-001',
      rollNumber: 'BSCS-F26-001',
      name: 'Hamza Tariq',
      email: 'hamza.tariq@student.campusgrid.edu',
      deptId: 'dept-cs',
      semester: 1,
      shift: 'Morning',
      feeStatus: 'Paid',
      feeAmount: 78500,
      challanNumber: 'CH-2026-1001',
    },
    {
      id: 'stu-cs-002',
      rollNumber: 'BSCS-F26-002',
      name: 'Ayesha Khan',
      email: 'ayesha.khan@student.campusgrid.edu',
      deptId: 'dept-cs',
      semester: 1,
      shift: 'Morning',
      feeStatus: 'Unpaid',
      feeAmount: 78500,
      challanNumber: 'CH-2026-1002',
    },
    {
      id: 'stu-cs-003',
      rollNumber: 'BSCS-F26-003',
      name: 'Bilal Ahmed',
      email: 'bilal.ahmed@student.campusgrid.edu',
      deptId: 'dept-cs',
      semester: 1,
      shift: 'Morning',
      feeStatus: 'Paid',
      feeAmount: 78500,
      challanNumber: 'CH-2026-1003',
    },
    {
      id: 'stu-it-001',
      rollNumber: 'BSIT-F26-001',
      name: 'Zainab Fatima',
      email: 'zainab.fatima@student.campusgrid.edu',
      deptId: 'dept-it',
      semester: 1,
      shift: 'Morning',
      feeStatus: 'Paid',
      feeAmount: 75000,
      challanNumber: 'CH-2026-1004',
    },
    {
      id: 'stu-it-002',
      rollNumber: 'BSIT-F26-002',
      name: 'Saad Mahmood',
      email: 'saad.mahmood@student.campusgrid.edu',
      deptId: 'dept-it',
      semester: 1,
      shift: 'Morning',
      feeStatus: 'Unpaid',
      feeAmount: 75000,
      challanNumber: 'CH-2026-1005',
    },
    {
      id: 'stu-se-001',
      rollNumber: 'BSSE-F26-001',
      name: 'Hira Siddiqui',
      email: 'hira.siddiqui@student.campusgrid.edu',
      deptId: 'dept-se',
      semester: 1,
      shift: 'Morning',
      feeStatus: 'Paid',
      feeAmount: 79000,
      challanNumber: 'CH-2026-1006',
    },
    {
      id: 'stu-ds-001',
      rollNumber: 'BSDS-F26-001',
      name: 'Usman Raza',
      email: 'usman.raza@student.campusgrid.edu',
      deptId: 'dept-ds',
      semester: 1,
      shift: 'Morning',
      feeStatus: 'Unpaid',
      feeAmount: 82000,
      challanNumber: 'CH-2026-1007',
    },
    {
      id: 'stu-bba-001',
      rollNumber: 'BBA-F26-001',
      name: 'Maham Qureshi',
      email: 'maham.qureshi@student.campusgrid.edu',
      deptId: 'dept-bba',
      semester: 1,
      shift: 'Morning',
      feeStatus: 'Paid',
      feeAmount: 68000,
      challanNumber: 'CH-2026-1008',
    },
  ];

  const students: StudentAccount[] = rawStudentsSpec.map((spec) => {
    const { cls, sec } = pickSection(spec.deptId, spec.semester, spec.shift);
    if (sec) {
      const existingList = sec.students || [];
      if (!existingList.some((st) => st.rollNumber === spec.rollNumber)) {
        sec.students = [
          ...existingList,
          { id: spec.id, rollNumber: spec.rollNumber, name: spec.name },
        ];
      }
    }
    return {
      id: spec.id,
      rollNumber: spec.rollNumber,
      name: spec.name,
      email: spec.email,
      departmentId: spec.deptId,
      classId: cls?.id || `cls-${spec.deptId}-sem${spec.semester}-m`,
      sectionId: sec?.id || `sec-${spec.deptId}-sem${spec.semester}-m-a`,
      semester: cls?.semester || spec.semester,
      section: sec?.name || 'A',
      shift: cls?.shift || spec.shift,
      admissionApplicationId: null,
      feeStatus: spec.feeStatus,
      feeAmount: spec.feeAmount,
      feeDueDate: '2026-12-15',
      feePaidAt: spec.feeStatus === 'Paid' ? nowIso : null,
      challanNumber: spec.challanNumber,
      status: 'Active',
      createdAt: nowIso,
    };
  });

  const admissions: AdmissionApplication[] = [
    {
      id: 'adm-app-101',
      applicationCode: 'ADM-2026-0101',
      fullName: 'Daniyal Akram',
      email: 'daniyal.akram@applicant.edu',
      phone: '+92-300-4112201',
      cnicOrId: '35202-7748291-1',
      departmentId: 'dept-cs',
      preferredShift: 'Morning',
      marksObtained: 1004,
      totalMarks: 1100,
      percentage: 91.27,
      minRequiredPercentage: 60,
      documentsSubmitted: { transcript: true, idCard: true, photo: true },
      documentsVerified: false,
      meritRank: null,
      status: 'Pending',
      createdAt: new Date(nowMs - 4 * 86400000).toISOString(),
    },
    {
      id: 'adm-app-102',
      applicationCode: 'ADM-2026-0102',
      fullName: 'Sanaullah Javed',
      email: 'sana.javed@applicant.edu',
      phone: '+92-321-8891202',
      cnicOrId: '35201-6642198-2',
      departmentId: 'dept-cs',
      preferredShift: 'Morning',
      marksObtained: 946,
      totalMarks: 1100,
      percentage: 86.0,
      minRequiredPercentage: 60,
      documentsSubmitted: { transcript: true, idCard: true, photo: true },
      documentsVerified: false,
      meritRank: null,
      status: 'Pending',
      createdAt: new Date(nowMs - 3 * 86400000).toISOString(),
    },
    {
      id: 'adm-app-103',
      applicationCode: 'ADM-2026-0103',
      fullName: 'Eman Shahid',
      email: 'eman.shahid@applicant.edu',
      phone: '+92-333-5521903',
      cnicOrId: '61101-8832104-4',
      departmentId: 'dept-it',
      preferredShift: 'Morning',
      marksObtained: 869,
      totalMarks: 1100,
      percentage: 79.0,
      minRequiredPercentage: 60,
      documentsSubmitted: { transcript: true, idCard: true, photo: true },
      documentsVerified: false,
      meritRank: null,
      status: 'Pending',
      createdAt: new Date(nowMs - 2 * 86400000).toISOString(),
    },
    {
      id: 'adm-app-104',
      applicationCode: 'ADM-2026-0104',
      fullName: 'Raza Haider',
      email: 'raza.haider@applicant.edu',
      phone: '+92-301-9918273',
      cnicOrId: '42101-1293847-5',
      departmentId: 'dept-se',
      preferredShift: 'Morning',
      marksObtained: 902,
      totalMarks: 1100,
      percentage: 82.0,
      minRequiredPercentage: 60,
      documentsSubmitted: { transcript: true, idCard: false, photo: true },
      documentsVerified: false,
      meritRank: null,
      status: 'Pending',
      createdAt: new Date(nowMs - 2 * 86400000).toISOString(),
    },
    {
      id: 'adm-app-105',
      applicationCode: 'ADM-2026-0105',
      fullName: 'Taha Mansoor',
      email: 'taha.mansoor@applicant.edu',
      phone: '+92-345-6671230',
      cnicOrId: '37405-4451209-7',
      departmentId: 'dept-ds',
      preferredShift: 'Morning',
      marksObtained: 594,
      totalMarks: 1100,
      percentage: 54.0,
      minRequiredPercentage: 60,
      documentsSubmitted: { transcript: true, idCard: true, photo: true },
      documentsVerified: false,
      meritRank: null,
      status: 'Pending',
      createdAt: new Date(nowMs - 1 * 86400000).toISOString(),
    },
  ];

  const examNotifications: ExamNotification[] = [
    {
      id: 'exm-cs-101',
      title: 'Fall 2026 Midterm Examination — BS-CS Sem 1',
      examType: 'Midterm',
      departmentId: 'dept-cs',
      semester: 1,
      subjectCode: 'CS-101',
      subjectName: 'Programming Fundamentals',
      examDate: '2026-12-18',
      examTime: '09:00 AM – 11:00 AM',
      roomOrHall: 'Main Examination Hall A',
      instructions: 'Bring printed Roll Number Slip & University Student Card. Calculators not allowed.',
      createdBy: 'Controller of Examinations',
      createdAt: nowIso,
    },
    {
      id: 'exm-cs-102',
      title: 'Fall 2026 Midterm Examination — BS-CS Sem 1',
      examType: 'Midterm',
      departmentId: 'dept-cs',
      semester: 1,
      subjectCode: 'CS-102',
      subjectName: 'Information & Communication Tech',
      examDate: '2026-12-20',
      examTime: '09:00 AM – 11:00 AM',
      roomOrHall: 'Room 101 (Block A)',
      instructions: 'Report 15 minutes before exam start time.',
      createdBy: 'Controller of Examinations',
      createdAt: nowIso,
    },
    {
      id: 'exm-it-101',
      title: 'Fall 2026 Midterm Examination — BS-IT Sem 1',
      examType: 'Midterm',
      departmentId: 'dept-it',
      semester: 1,
      subjectCode: 'IT-101',
      subjectName: 'Programming Fundamentals',
      examDate: '2026-12-19',
      examTime: '09:00 AM – 11:00 AM',
      roomOrHall: 'Room 103 (Block A)',
      instructions: 'Fee-cleared candidates only. Keep mobile phones switched off.',
      createdBy: 'Controller of Examinations',
      createdAt: nowIso,
    },
    {
      id: 'exm-se-101',
      title: 'Fall 2026 Midterm Examination — BS-SE Sem 1',
      examType: 'Midterm',
      departmentId: 'dept-se',
      semester: 1,
      subjectCode: 'SE-101',
      subjectName: 'Programming Fundamentals',
      examDate: '2026-12-19',
      examTime: '11:30 AM – 01:30 PM',
      roomOrHall: 'Room 105 (Block A)',
      instructions: 'Bring blue/black ballpoint pen and verified roll slip.',
      createdBy: 'Controller of Examinations',
      createdAt: nowIso,
    },
    {
      id: 'exm-ds-101',
      title: 'Fall 2026 Midterm Examination — BS-DS Sem 1',
      examType: 'Midterm',
      departmentId: 'dept-ds',
      semester: 1,
      subjectCode: 'DS-101',
      subjectName: 'Programming Fundamentals',
      examDate: '2026-12-21',
      examTime: '09:00 AM – 11:00 AM',
      roomOrHall: 'Room 201 (Block B)',
      instructions: 'Fee clearance required prior to seating.',
      createdBy: 'Controller of Examinations',
      createdAt: nowIso,
    },
    {
      id: 'exm-bba-101',
      title: 'Fall 2026 Midterm Examination — BBA Sem 1',
      examType: 'Midterm',
      departmentId: 'dept-bba',
      semester: 1,
      subjectCode: 'MGT-101',
      subjectName: 'Principles of Management',
      examDate: '2026-12-21',
      examTime: '09:00 AM – 11:00 AM',
      roomOrHall: 'Room 204 (Block B)',
      instructions: 'Present verified Roll Number Slip at the entrance.',
      createdBy: 'Controller of Examinations',
      createdAt: nowIso,
    },
  ];

  const feedbackWindow: FeedbackWindowConfig = {
    isOpen: true,
    title: 'Fall 2026 End-of-Term Faculty Evaluation',
    academicTerm: 'Fall 2026',
    startsAt,
    endsAt,
    updatedBy: 'University Super Admin',
    updatedAt: nowIso,
  };

  const csSem1Subjects = params.subjects.filter(
    (s) => s.departmentId === 'dept-cs' && s.semester === 1 && s.shift === 'Morning'
  );
  const csSampleSub = csSem1Subjects[0];
  const csStudents = students.filter((s) => s.departmentId === 'dept-cs');
  const attendanceRecords: AttendanceRecord[] =
    csSampleSub && csStudents.length > 0
      ? [
          {
            id: 'att-seed-cs-1',
            date: new Date(nowMs - 86400000).toISOString().slice(0, 10),
            departmentId: 'dept-cs',
            classId: csSampleSub.classId || 'cls-dept-cs-sem1-m',
            sectionId: csSampleSub.sectionId || 'sec-dept-cs-sem1-m-a',
            semester: 1,
            section: 'A',
            subjectId: csSampleSub.id,
            subjectCode: csSampleSub.code,
            subjectName: csSampleSub.name,
            teacherId: csSampleSub.teacherId,
            slotIndex: 0,
            entries: csStudents.map((st, idx) => ({
              studentId: st.id,
              rollNumber: st.rollNumber,
              studentName: st.name,
              status: idx === 1 ? 'Late' : 'Present',
            })),
            markedBy: params.teachers.find((t) => t.id === csSampleSub.teacherId)?.name || 'Faculty',
            createdAt: new Date(nowMs - 86400000).toISOString(),
          },
        ]
      : [];

  const notices: NoticeItem[] = [
    {
      id: 'not-001',
      title: 'Fall 2026 Midterm Examination Date Sheet & Fee Clearance Policy',
      body: 'Midterm examinations commence December 18, 2026. Only students with Paid fee status can view the official exam date sheet and download Roll Number Slips.',
      category: 'Exam',
      audience: 'Students',
      departmentId: null,
      isPinned: true,
      postedBy: 'Controller of Examinations',
      createdAt: nowIso,
    },
    {
      id: 'not-002',
      title: 'Time-Bound Faculty Feedback Window Active (7 Days Remaining)',
      body: 'Students are invited to evaluate their current semester instructors before the countdown window closes. One verified submission per teacher per semester/course is permitted.',
      category: 'Academic',
      audience: 'Students',
      departmentId: null,
      isPinned: true,
      postedBy: 'Quality Enhancement Cell (QEC)',
      createdAt: new Date(nowMs - 3600000).toISOString(),
    },
    {
      id: 'not-003',
      title: 'Updated 50-Minute Lecture Timing Active Across Morning & Evening Shifts',
      body: 'Morning shift runs 08:30 AM – 12:00 PM (50-min slots) and Evening shift runs 01:00 PM – 04:30 PM (50-min slots) across all departments.',
      category: 'General',
      audience: 'All',
      departmentId: null,
      isPinned: false,
      postedBy: 'Registrar Office',
      createdAt: new Date(nowMs - 7200000).toISOString(),
    },
    {
      id: 'not-004',
      title: 'Fall 2026 Automated Admission & Merit Selection Open',
      body: 'New applicants can submit admission applications online. Merit lists and section allocations are generated automatically after document & percentage verification.',
      category: 'Admission',
      audience: 'All',
      departmentId: null,
      isPinned: false,
      postedBy: 'Admissions Directorate',
      createdAt: new Date(nowMs - 86400000).toISOString(),
    },
  ];

  return {
    shiftConfig,
    dynamicTimeSlots,
    students,
    admissions,
    examNotifications,
    feedbackWindow,
    attendanceRecords,
    notices,
  };
}

export interface RichUniversitySeed {
  departments: Department[];
  classes: AcademicClass[];
  sections: ClassSection[];
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  timetable: TimetableEntry[];
  verification: VerificationReport;
  erp: ErpSeedData;
}

let cachedRichSeed: RichUniversitySeed | null = null;

export function getRichUniversitySeed(): RichUniversitySeed {
  if (cachedRichSeed) return cachedRichSeed;

  const departments = DEFAULT_DEPARTMENTS.map((d) => ({ ...d }));
  const teachers = DEFAULT_TEACHERS.map((t) => ({ ...t }));
  const rooms = DEFAULT_ROOMS.map((r) => ({ ...r }));
  const { classes, sections, subjects } = buildCohortsAndSubjects(departments, teachers);
  const erp = buildErpSeedData({ departments, classes, sections, subjects, teachers });

  // Pre-generate clash-free initial timetable across ALL departments and semesters
  // using the 50-minute default shift slots so every subject is live on first load.
  const { timetable, verification } = generateTimetable({
    departments,
    semestersCount: 8,
    teachers,
    rooms,
    subjects,
    timeSlots: erp.dynamicTimeSlots,
    seed: 202611,
  });

  cachedRichSeed = {
    departments,
    classes,
    sections,
    teachers,
    rooms,
    subjects,
    timetable,
    verification,
    erp,
  };
  return cachedRichSeed;
}

export function createRichInitialAppState(): AppState {
  const seed = getRichUniversitySeed();
  return {
    universityName: 'CampusGrid University',
    universityShortName: 'CG',
    universityTagline: 'University Academic Scheduling ERP',
    logoDataUrl: '',
    brandPrimaryColor: '#0F294A',
    brandAccentColor: '#D97706',
    academicTerm: 'Fall 2026',
    shiftConfig: seed.erp.shiftConfig,
    dynamicTimeSlots: seed.erp.dynamicTimeSlots,
    semestersCount: 8,
    departments: seed.departments,
    classes: seed.classes,
    sections: seed.sections,
    teachers: seed.teachers,
    rooms: seed.rooms,
    subjects: seed.subjects,
    timetable: seed.timetable,
    verification: seed.verification,
    absentRecords: [],
    feedbackWindow: seed.erp.feedbackWindow,
    notices: seed.erp.notices,
    students: seed.erp.students,
    admissions: seed.erp.admissions,
    attendanceRecords: seed.erp.attendanceRecords,
  };
}

