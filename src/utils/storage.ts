import { AppState } from '../types/timetable';
import { createRichInitialAppState } from './seedData';

const STORAGE_KEY = 'campusgrid_university_state_v7';

export function createInitialDemoState(): AppState {
  return createRichInitialAppState();
}

export function loadAppState(): AppState {
  if (typeof localStorage === 'undefined') {
    return createInitialDemoState();
  }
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
  if (typeof localStorage === 'undefined') return;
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
