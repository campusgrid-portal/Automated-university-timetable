import type { QrAttendanceSession, Room } from '../types/timetable';

export const QR_GRACE_WINDOW_MS = 10_000;
export const ACTIVE_QR_STORAGE_KEY = 'campusgrid_active_qr_sessions_v1';

export function normalizeQrToken(token: string | undefined | null): string {
  return String(token || '').trim().toUpperCase();
}

export function isQrSessionWithinGraceWindow(
  expiresAt: string,
  nowMs: number = Date.now(),
  graceMs: number = QR_GRACE_WINDOW_MS
): boolean {
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return false;
  return nowMs <= expMs + graceMs;
}

export function saveActiveQrSessionsToStorage(sessions: QrAttendanceSession[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    const clean = (Array.isArray(sessions) ? sessions : [])
      .filter((q) => q && typeof q.token === 'string' && q.token.trim().length > 0)
      .slice(0, 30)
      .map((q) => ({ ...q, token: normalizeQrToken(q.token) }));
    localStorage.setItem(ACTIVE_QR_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

export function loadActiveQrSessionsFromStorage(): QrAttendanceSession[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ACTIVE_QR_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((q) => q && typeof q.token === 'string' && typeof q.expiresAt === 'string')
      .map((q) => ({ ...q, token: normalizeQrToken(q.token) }));
  } catch {
    return [];
  }
}

export function mergeActiveQrSessions(
  primary: QrAttendanceSession[] | undefined,
  secondary: QrAttendanceSession[] | undefined
): QrAttendanceSession[] {
  const byId = new Map<string, QrAttendanceSession>();
  const addAll = (list: QrAttendanceSession[] | undefined) => {
    for (const item of list || []) {
      if (!item || !item.id || !item.token) continue;
      const norm = { ...item, token: normalizeQrToken(item.token) };
      const existing = byId.get(norm.id);
      if (!existing) {
        byId.set(norm.id, norm);
      } else {
        const mergedIds = Array.from(
          new Set([...(existing.verifiedStudentIds || []), ...(norm.verifiedStudentIds || [])])
        );
        const existingExp = Date.parse(existing.expiresAt) || 0;
        const normExp = Date.parse(norm.expiresAt) || 0;
        byId.set(norm.id, {
          ...(normExp >= existingExp ? norm : existing),
          verifiedStudentIds: mergedIds,
        });
      }
    }
  };
  addAll(secondary);
  addAll(primary);
  return Array.from(byId.values())
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
    .slice(0, 30);
}

/** Deterministic 4-character uppercase hex/alphanumeric hash (Node + Browser safe) */
function computeShortHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const combined = ((h1 ^ (h2 >>> 13)) >>> 0).toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return combined.padStart(4, 'X').slice(-4);
}

export function cleanRollForPassword(rollNumber: string): string {
  const cleaned = String(rollNumber || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return cleaned || 'STU';
}

export function computeStudentRollPassword(
  rollNumber: string,
  passwordVersion: number = 1
): string {
  const ver = Math.max(1, Math.floor(Number(passwordVersion) || 1));
  const cleanRoll = cleanRollForPassword(rollNumber);
  const hash4 = computeShortHash(`CG-STU:${cleanRoll}:V${ver}`);
  return `CG-${cleanRoll}-${hash4}`;
}

export function computeAdminGeneratedPassword(
  identifier: string,
  deptCode: string = 'DEPT',
  passwordVersion: number = 1
): string {
  const ver = Math.max(1, Math.floor(Number(passwordVersion) || 1));
  const cleanDept = String(deptCode || 'DEPT')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || 'DEPT';
  const cleanId = String(identifier || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const hash4 = computeShortHash(`CG-ADM:${cleanDept}:${cleanId}:V${ver}`);
  return `CG-${cleanDept}-${hash4}`;
}

export const FLOOR_OPTIONS = [
  'Ground Floor',
  '1st Floor',
  '2nd Floor',
  '3rd Floor',
  '4th Floor',
  'Basement',
] as const;

export const BUILDING_BLOCK_PRESETS = [
  'Computer Science / IT Block',
  'CTB Block 1 (IT Block)',
  'CTB Block 2',
  'Computing Labs Wing',
  'Main Academic Block',
  'Science & Engineering Block',
  'Business & Humanities Block',
] as const;

export function inferDefaultRoomBlock(room: {
  code?: string;
  name?: string;
  type?: string;
  building?: string;
  departmentId?: string | null;
}): string {
  const existing = String(room.building || '').trim();
  const code = String(room.code || '').toUpperCase();
  if (code === 'CTB1-05' || code === 'CTB1-08' || code === 'CTB1-01') {
    return existing && existing !== 'CTB Block 1' ? existing : 'IT Block (CTB1)';
  }
  if (code === 'CTB2-09') {
    return existing && existing !== 'CTB Block 2' ? existing : 'Academic Block 2 (CTB2)';
  }
  if (code === 'CLAB-04' || code.startsWith('CLAB')) {
    return existing || 'Computer Science / IT Block (Labs)';
  }
  if (existing) return existing;
  if (room.type === 'Lab') return 'Computer Science / IT Block';
  return 'Main Academic Block';
}

export function inferDefaultRoomFloor(room: {
  code?: string;
  name?: string;
  type?: string;
  building?: string;
  floor?: string;
}): string {
  const existing = String(room.floor || '').trim();
  if (existing) return existing;
  const code = String(room.code || '').toUpperCase();
  if (code === 'CTB1-05' || code === 'CTB1-08') return '1st Floor';
  if (code === 'CTB1-01') return 'Ground Floor';
  if (code === 'CTB2-09') return '2nd Floor';
  if (code === 'CLAB-04') return '2nd Floor';
  if (code === 'CAMPUS') return 'Ground Floor';
  const digitMatch = code.match(/(\d{3})/);
  if (digitMatch) {
    const hundreds = Number(digitMatch[1][0]);
    if (hundreds === 0) return 'Ground Floor';
    if (hundreds === 1) return '1st Floor';
    if (hundreds === 2) return '2nd Floor';
    if (hundreds === 3) return '3rd Floor';
    if (hundreds >= 4) return '4th Floor';
  }
  if (room.type === 'Lab') return '1st Floor';
  return 'Ground Floor';
}

export function formatRoomLocationBadge(
  room?: Partial<Room> | null
): string {
  if (!room) return '';
  const code = String(room.code || room.id || '').trim();
  const block = inferDefaultRoomBlock(room);
  const floor = inferDefaultRoomFloor(room);
  const parts = [block, floor].filter(Boolean).join(', ');
  if (!code) return parts;
  return parts ? `${code} • ${parts}` : code;
}

export function formatRoomBlockFloor(
  room?: Partial<Room> | null
): string {
  if (!room) return '';
  const block = inferDefaultRoomBlock(room);
  const floor = inferDefaultRoomFloor(room);
  return [block, floor].filter(Boolean).join(', ');
}
