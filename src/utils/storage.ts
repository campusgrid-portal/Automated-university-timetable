import { AppState } from '../types/timetable';

const STORAGE_KEY = 'campusgrid_university_state_v3';

export function createInitialDemoState(): AppState {
  return {
    universityName: 'CampusGrid University',
    universityShortName: 'CG',
    universityTagline: 'University Academic Scheduling ERP',
    logoDataUrl: '',
    brandPrimaryColor: '#0F294A',
    brandAccentColor: '#D97706',
    academicTerm: 'Fall 2026',
    departments: [
      { id: 'dept-cs', code: 'CS', name: 'Computer Science', faculty: 'Science' },
      { id: 'dept-phy', code: 'PHY', name: 'Physics', faculty: 'Science' },
      { id: 'dept-eng', code: 'ENG', name: 'English', faculty: 'Arts' },
      { id: 'dept-eco', code: 'ECO', name: 'Economics', faculty: 'Arts' },
    ],
    semestersCount: 8,
    teachers: [],
    rooms: [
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
    ],
    subjects: [],
    timetable: [],
    verification: {
      isValid: true,
      teacherClashes: 0,
      studentClashes: 0,
      roomClashes: 0,
      capacityMismatches: 0,
      freeGaps: 0,
      labMismatches: 0,
      labEquipmentMismatches: 0,
      availabilityViolations: 0,
      shiftMismatches: 0,
      dailyLimitViolations: 0,
      workloadImbalanceCount: 0,
      avgTeacherWeeklyLoad: 0,
      minTeacherWeeklyLoad: 0,
      maxTeacherWeeklyLoad: 0,
      totalScheduledSessions: 0,
      unscheduledSessions: 0,
      morningSessions: 0,
      eveningSessions: 0,
      labSessions: 0,
      conflicts: [],
      generatedAt: new Date().toISOString(),
    },
    absentRecords: [],
  };
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialDemoState();
      saveAppState(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as AppState;
    if (
      !parsed ||
      !Array.isArray(parsed.departments) ||
      !Array.isArray(parsed.teachers) ||
      !Array.isArray(parsed.rooms) ||
      !Array.isArray(parsed.subjects) ||
      !Array.isArray(parsed.timetable)
    ) {
      const initial = createInitialDemoState();
      saveAppState(initial);
      return initial;
    }
    return {
      ...parsed,
      absentRecords: Array.isArray(parsed.absentRecords) ? parsed.absentRecords : [],
    };
  } catch {
    const initial = createInitialDemoState();
    saveAppState(initial);
    return initial;
  }
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function resetToDemoState(): AppState {
  const fresh = createInitialDemoState();
  saveAppState(fresh);
  return fresh;
}
