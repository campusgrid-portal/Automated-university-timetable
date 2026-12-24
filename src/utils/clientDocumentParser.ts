import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  DAYS,
  getEffectiveTimeSlots,
  type AppState,
  type CourseRegistrationTag,
  type DayOfWeek,
  type FeeStatus,
  type ShiftType,
  type TimetableEntry,
} from '../types/timetable';
import {
  isBreakLikeSubject,
  isFridayJummahBlockedSlot,
  verifyTimetable,
} from './scheduler';

let workerConfigured = false;
function ensurePdfWorker(): void {
  if (workerConfigured) return;
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerConfigured = true;
  } catch {
    // Fallback if workerSrc cannot be assigned
  }
}

export interface StagedContinuingStudentRow {
  tempId: string;
  rollNumber: string;
  name: string;
  fatherName: string;
  email: string;
  section: string;
  feeStatus: FeeStatus;
  feeAmount: number;
  academicTag: CourseRegistrationTag;
  selected: boolean;
}

export interface ExtractedDocumentResult {
  text: string;
  method: 'pdf_text' | 'pdf_ocr' | 'image_ocr' | 'plain_text' | 'json' | 'csv' | 'png_metadata' | 'pdf_metadata';
  previewDataUrl?: string;
  embeddedTimetableJson?: string;
  errorNote?: string;
}

export async function readFileAsDataUrl(file: File, maxBytes = 4 * 1024 * 1024): Promise<string> {
  if (file.size > maxBytes) {
    throw new Error(
      `File "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Max supported size for local browser persistence is ${(maxBytes / (1024 * 1024)).toFixed(1)} MB.`
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read file contents.'));
    };
    reader.onerror = () => reject(new Error('File reading failed.'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 1400,
  quality = 0.82
): Promise<{ dataUrl: string; fileSizeBytes: number; mimeType: string }> {
  const rawDataUrl = await readFileAsDataUrl(file, 10 * 1024 * 1024);
  if (typeof document === 'undefined') {
    return { dataUrl: rawDataUrl, fileSizeBytes: file.size, mimeType: file.type || 'image/png' };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: rawDataUrl, fileSizeBytes: file.size, mimeType: file.type || 'image/png' });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const targetMime = file.type === 'image/png' && rawDataUrl.length < 280000 ? 'image/png' : 'image/jpeg';
        const outUrl = canvas.toDataURL(targetMime, targetMime === 'image/jpeg' ? quality : undefined);
        const approxBytes = Math.round((outUrl.length * 3) / 4);
        resolve({ dataUrl: outUrl, fileSizeBytes: approxBytes, mimeType: targetMime });
      } catch {
        resolve({ dataUrl: rawDataUrl, fileSizeBytes: file.size, mimeType: file.type || 'image/png' });
      }
    };
    img.onerror = () => {
      resolve({ dataUrl: rawDataUrl, fileSizeBytes: file.size, mimeType: file.type || 'image/png' });
    };
    img.src = rawDataUrl;
  });
}

export function readPngEmbeddedMetadata(buffer: ArrayBuffer, targetKeyword = 'campusgrid_tt'): string | null {
  try {
    const bytes = new Uint8Array(buffer);
    if (
      bytes.length < 8 ||
      bytes[0] !== 0x89 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x4e ||
      bytes[3] !== 0x47
    ) {
      return null;
    }
    const view = new DataView(buffer);
    let offset = 8;
    const decoder = new TextDecoder('utf-8');
    while (offset + 8 <= bytes.length) {
      const length = view.getUint32(offset, false);
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      if (dataEnd + 4 > bytes.length) break;
      if (type === 'tEXt') {
        const chunkData = bytes.subarray(dataStart, dataEnd);
        const nulIdx = chunkData.indexOf(0);
        if (nulIdx > 0) {
          const keyword = decoder.decode(chunkData.subarray(0, nulIdx));
          if (keyword === targetKeyword) {
            return decoder.decode(chunkData.subarray(nulIdx + 1));
          }
        }
      }
      if (type === 'IEND') break;
      offset = dataEnd + 4;
    }
    return null;
  } catch {
    return null;
  }
}

async function runTesseractOcrWithTimeout(
  imageInput: string | HTMLCanvasElement | Blob,
  onProgress?: (status: string) => void,
  timeoutMs = 20000
): Promise<{ text: string; errorNote?: string }> {
  let worker: Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>> | null = null;
  try {
    onProgress?.('Initializing OCR text recognizer...');
    const { createWorker } = await import('tesseract.js');
    const ocrPromise = (async () => {
      worker = await createWorker('eng');
      onProgress?.('Scanning document lines via OCR...');
      const result = await worker.recognize(imageInput);
      return result?.data?.text || '';
    })();

    const timeoutPromise = new Promise<string>((_, reject) => {
      setTimeout(() => reject(new Error('OCR timed out — edit or paste rows directly below.')), timeoutMs);
    });

    const text = await Promise.race([ocrPromise, timeoutPromise]);
    return { text: text.trim() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'OCR unavailable in offline sandbox.';
    return { text: '', errorNote: msg };
  } finally {
    if (worker) {
      try {
        await (worker as { terminate: () => Promise<unknown> }).terminate();
      } catch {
        // ignore termination errors
      }
    }
  }
}

export async function extractTextFromUploadedPdfOrImage(
  file: File,
  onProgress?: (status: string) => void
): Promise<ExtractedDocumentResult> {
  const lowerName = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') || /\.(png|jpg|jpeg|webp|bmp|gif)$/i.test(lowerName);
  const isJson = file.type === 'application/json' || lowerName.endsWith('.json');

  if (isJson) {
    const text = await file.text();
    return { text, method: 'json' };
  }

  if (!isPdf && !isImage) {
    const text = await file.text();
    return {
      text,
      method: lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') ? 'csv' : 'plain_text',
    };
  }

  if (isImage) {
    onProgress?.('Preparing image preview...');
    const compressed = await compressImageFileToDataUrl(file);
    try {
      const buf = await file.arrayBuffer();
      const embedded = readPngEmbeddedMetadata(buf, 'campusgrid_tt');
      if (embedded) {
        return {
          text: embedded,
          method: 'png_metadata',
          previewDataUrl: compressed.dataUrl,
          embeddedTimetableJson: embedded,
        };
      }
    } catch {
      // continue to OCR
    }

    const ocr = await runTesseractOcrWithTimeout(compressed.dataUrl, onProgress);
    return {
      text: ocr.text,
      method: 'image_ocr',
      previewDataUrl: compressed.dataUrl,
      errorNote: ocr.errorNote,
    };
  }

  // PDF branch
  ensurePdfWorker();
  onProgress?.('Reading PDF pages...');
  const buf = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
  const pdfDoc = await loadingTask.promise;

  let embeddedTimetableJson: string | undefined;
  try {
    const meta = await pdfDoc.getMetadata();
    const infoObj = (meta?.info || {}) as Record<string, unknown>;
    const keywords = String(infoObj.Keywords || infoObj.Subject || '');
    const marker = 'CAMPUSGRID_TT:';
    const markerIdx = keywords.indexOf(marker);
    if (markerIdx >= 0) {
      const encoded = keywords.slice(markerIdx + marker.length).trim().split(/\s+/)[0];
      if (encoded) {
        embeddedTimetableJson = decodeURIComponent(escape(atob(encoded)));
      }
    }
  } catch {
    // metadata optional
  }

  const pageTexts: string[] = [];
  const totalPages = Math.min(pdfDoc.numPages, 25);

  for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
    const page = await pdfDoc.getPage(pageNo);
    const content = await page.getTextContent();
    const rowsByY = new Map<number, Array<{ x: number; str: string }>>();

    for (const rawItem of content.items) {
      const item = rawItem as { str?: string; transform?: number[] };
      if (!item.str || !item.str.trim()) continue;
      const x = Array.isArray(item.transform) ? item.transform[4] : 0;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5] / 4) * 4 : 0;
      const list = rowsByY.get(y) || [];
      list.push({ x, str: item.str.trim() });
      rowsByY.set(y, list);
    }

    const sortedYs = Array.from(rowsByY.keys()).sort((a, b) => b - a);
    const lines = sortedYs.map((y) => {
      const cols = (rowsByY.get(y) || []).sort((a, b) => a.x - b.x);
      return cols.map((c) => c.str).join('  ');
    });
    const joined = lines.join('\n').trim();
    if (joined) pageTexts.push(joined);
  }

  const combinedText = pageTexts.join('\n').trim();
  if (embeddedTimetableJson) {
    return {
      text: combinedText || embeddedTimetableJson,
      method: 'pdf_metadata',
      embeddedTimetableJson,
    };
  }

  if (combinedText.length > 20) {
    return {
      text: combinedText,
      method: 'pdf_text',
    };
  }

  // Scanned PDF without text layer -> render first up to 3 pages & run OCR
  onProgress?.('No text layer found in PDF; running OCR on scanned pages...');
  const ocrChunks: string[] = [];
  let lastErrorNote: string | undefined;
  let firstPreview: string | undefined;

  const scanPages = Math.min(pdfDoc.numPages, 3);
  for (let p = 1; p <= scanPages; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    if (p === 1) {
      firstPreview = canvas.toDataURL('image/jpeg', 0.8);
    }
    const ocr = await runTesseractOcrWithTimeout(canvas, onProgress);
    if (ocr.text) ocrChunks.push(ocr.text);
    if (ocr.errorNote) lastErrorNote = ocr.errorNote;
  }

  return {
    text: ocrChunks.join('\n').trim(),
    method: 'pdf_ocr',
    previewDataUrl: firstPreview,
    errorNote: lastErrorNote,
  };
}

function splitFlexibleCsvLine(line: string, delimiter = ','): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeTag(raw?: unknown): CourseRegistrationTag {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'repeater' || v === 'repeat') return 'Repeater';
  if (v === 'improver' || v === 'improve') return 'Improver';
  return 'Regular';
}

function normalizeFeeStatus(raw?: unknown, fallback: FeeStatus = 'Paid'): FeeStatus {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'unpaid' || v === 'pending' || v === 'due') return 'Unpaid';
  if (v === 'paid' || v === 'cleared') return 'Paid';
  return fallback;
}

export function parseContinuingStudentsFromText(
  rawText: string,
  defaults: {
    section: string;
    feeStatus: FeeStatus;
    feeAmount: number;
    academicTag: CourseRegistrationTag;
  }
): StagedContinuingStudentRow[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const rows: StagedContinuingStudentRow[] = [];
  const makeId = (idx: number) => `stg-${Date.now()}-${idx}`;

  // 1. JSON array or { students: [...] }
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { students?: unknown[] }).students)
        ? (parsed as { students: unknown[] }).students
        : [];
      arr.forEach((rawItem, idx) => {
        if (!rawItem || typeof rawItem !== 'object') return;
        const item = rawItem as Record<string, unknown>;
        const lc: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(item)) {
          lc[k.trim().toLowerCase().replace(/[^a-z0-9]/g, '')] = v;
        }
        const roll = String(
          lc.rollnumber || lc.rollno || lc.roll || lc.regno || lc.registrationno || ''
        )
          .trim()
          .toUpperCase();
        const name = String(lc.name || lc.fullname || lc.studentname || '').trim();
        if (!roll && !name) return;
        const finalRoll = roll || `CONT-${String(idx + 1).padStart(3, '0')}`;
        const email =
          String(lc.email || '').trim().toLowerCase() ||
          `${finalRoll.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.campusgrid.edu`;
        rows.push({
          tempId: makeId(idx),
          rollNumber: finalRoll,
          name: name || finalRoll,
          fatherName: String(lc.fathername || lc.guardianname || lc.father || '').trim(),
          email,
          section: String(lc.section || defaults.section || 'A').trim().toUpperCase(),
          feeStatus: normalizeFeeStatus(lc.feestatus || lc.status, defaults.feeStatus),
          feeAmount: Math.max(0, Number(lc.feeamount || lc.fee) || defaults.feeAmount || 78500),
          academicTag: normalizeTag(lc.academictag || lc.tag || defaults.academicTag),
          selected: true,
        });
      });
      if (rows.length > 0) return rows;
    } catch {
      // fall through to text/CSV parsing
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  if (lines.length === 0) return [];

  // 2. Delimited CSV / TSV / Semicolon
  const firstDelimiter = lines[0].includes('\t')
    ? '\t'
    : lines[0].includes(';')
    ? ';'
    : lines[0].includes(',')
    ? ','
    : null;

  if (firstDelimiter) {
    const headerCols = splitFlexibleCsvLine(lines[0], firstDelimiter).map((h) =>
      h.toLowerCase().replace(/[^a-z0-9]/g, '')
    );
    const hasHeader = headerCols.some((h) =>
      ['roll', 'rollno', 'rollnumber', 'regno', 'name', 'fullname', 'studentname', 'email'].includes(h)
    );

    const startIdx = hasHeader ? 1 : 0;
    const findIdx = (...names: string[]) => headerCols.findIndex((h) => names.includes(h));

    const rollIdx = hasHeader ? findIdx('rollnumber', 'rollno', 'roll', 'regno', 'registrationno', 'id') : 0;
    const nameIdx = hasHeader ? findIdx('name', 'fullname', 'studentname', 'student') : 1;
    const fatherIdx = hasHeader ? findIdx('fathername', 'father', 'guardianname', 'fname') : 2;
    const emailIdx = hasHeader ? findIdx('email', 'mail', 'studentemail') : 3;
    const secIdx = hasHeader ? findIdx('section', 'sec') : -1;
    const feeIdx = hasHeader ? findIdx('feestatus', 'fee', 'status') : -1;
    const tagIdx = hasHeader ? findIdx('academictag', 'tag') : -1;

    for (let i = startIdx; i < lines.length; i++) {
      const cols = splitFlexibleCsvLine(lines[i], firstDelimiter);
      if (cols.every((c) => !c)) continue;
      let roll = (rollIdx >= 0 ? cols[rollIdx] : '') || '';
      let name = (nameIdx >= 0 ? cols[nameIdx] : '') || '';
      if (!hasHeader && cols.length === 2) {
        // Heuristic: if col 0 has spaces & no digits while col 1 looks like roll number, swap
        if (/\s/.test(cols[0]) && !/\d/.test(cols[0]) && /[0-9]/.test(cols[1])) {
          name = cols[0];
          roll = cols[1];
        }
      }
      if (!roll && !name) continue;
      const cleanRoll = (roll || `CONT-${String(i + 1).padStart(3, '0')}`).toUpperCase();
      const emailRaw = emailIdx >= 0 ? cols[emailIdx] : '';
      const email =
        emailRaw && emailRaw.includes('@')
          ? emailRaw.toLowerCase()
          : `${cleanRoll.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.campusgrid.edu`;
      rows.push({
        tempId: makeId(i),
        rollNumber: cleanRoll,
        name: name || cleanRoll,
        fatherName: fatherIdx >= 0 ? cols[fatherIdx] || '' : '',
        email,
        section: secIdx >= 0 && cols[secIdx] ? cols[secIdx].toUpperCase() : defaults.section,
        feeStatus: feeIdx >= 0 ? normalizeFeeStatus(cols[feeIdx], defaults.feeStatus) : defaults.feeStatus,
        feeAmount: defaults.feeAmount || 78500,
        academicTag: tagIdx >= 0 ? normalizeTag(cols[tagIdx]) : defaults.academicTag,
        selected: true,
      });
    }
    if (rows.length > 0) return rows;
  }

  // 3. Unstructured PDF / OCR lines (e.g. "1  BSCS-F24-001  Ali Raza  Muhammad Tariq  Paid")
  const rollPattern = /\b([A-Z]{2,6}[-_/]?(?:[FS]\d{2}|\d{2,4})[-_/]?[A-Z0-9]{1,5}[-_/]?\d{1,5}|\d{4}[-_/][A-Z]{2,5}[-_/]\d{2,5})\b/i;
  const emailPattern = /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/;

  lines.forEach((rawLine, idx) => {
    const lower = rawLine.toLowerCase();
    if (
      lower.includes('roll number') &&
      (lower.includes('student name') || lower.includes('father'))
    ) {
      return; // skip header line
    }
    const cleaned = rawLine.replace(/^\d+[.)]\s*/, '').trim();
    const rollMatch = cleaned.match(rollPattern);
    const emailMatch = cleaned.match(emailPattern);

    let feeStatus: FeeStatus = defaults.feeStatus;
    if (/\bunpaid\b/i.test(cleaned)) feeStatus = 'Unpaid';
    else if (/\bpaid\b/i.test(cleaned)) feeStatus = 'Paid';

    let tag: CourseRegistrationTag = defaults.academicTag;
    if (/\brepeater\b/i.test(cleaned)) tag = 'Repeater';
    else if (/\bimprover\b/i.test(cleaned)) tag = 'Improver';

    // Split by multi-spaces or pipe
    const tokens = cleaned
      .split(/\s{2,}|\s*\|\s*/)
      .map((t) => t.trim())
      .filter(Boolean);

    let rollNumber = rollMatch ? rollMatch[1].toUpperCase() : '';
    let name = '';
    let fatherName = '';

    if (tokens.length >= 2) {
      const rollTokenIdx = tokens.findIndex((t) => rollPattern.test(t) || /\d/.test(t));
      if (!rollNumber && rollTokenIdx >= 0) {
        rollNumber = tokens[rollTokenIdx].toUpperCase();
      }
      const textTokens = tokens.filter(
        (t, tIdx) =>
          tIdx !== rollTokenIdx &&
          !emailPattern.test(t) &&
          !/^(paid|unpaid|regular|repeater|improver)$/i.test(t) &&
          !/^[a-d]$/i.test(t)
      );
      name = textTokens[0] || '';
      fatherName = textTokens[1] || '';
    } else if (rollMatch) {
      const rest = cleaned
        .replace(rollMatch[0], '')
        .replace(emailPattern, '')
        .replace(/\b(paid|unpaid|regular|repeater|improver)\b/gi, '')
        .trim();
      name = rest;
    } else {
      return;
    }

    if (!rollNumber && !name) return;
    const finalRoll = rollNumber || `CONT-${String(idx + 1).padStart(3, '0')}`;
    const email = emailMatch
      ? emailMatch[0].toLowerCase()
      : `${finalRoll.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.campusgrid.edu`;

    rows.push({
      tempId: makeId(idx),
      rollNumber: finalRoll,
      name: name || finalRoll,
      fatherName,
      email,
      section: defaults.section,
      feeStatus,
      feeAmount: defaults.feeAmount || 78500,
      academicTag: tag,
      selected: true,
    });
  });

  return rows;
}

export interface TimetableImportParseResult {
  entries: TimetableEntry[];
  warnings: string[];
  method: ExtractedDocumentResult['method'];
  clashesCount: number;
  unmappedLines: string[];
}

export async function parseTimetableEntriesFromFile(
  file: File,
  state: AppState,
  targetScope?: {
    departmentId?: string;
    semester?: number;
    section?: string;
    shift?: ShiftType;
  },
  onProgress?: (status: string) => void
): Promise<TimetableImportParseResult> {
  const extracted = await extractTextFromUploadedPdfOrImage(file, onProgress);
  const warnings: string[] = [];
  const unmappedLines: string[] = [];
  if (extracted.errorNote) warnings.push(extracted.errorNote);

  const timeSlots = getEffectiveTimeSlots(state);
  const subjectById = new Map(state.subjects.map((s) => [s.id, s]));
  const subjectByCode = new Map(state.subjects.map((s) => [s.code.trim().toLowerCase(), s]));
  const teacherById = new Map(state.teachers.map((t) => [t.id, t]));
  const teacherByCode = new Map(state.teachers.map((t) => [t.employeeCode.trim().toLowerCase(), t]));
  const teacherByName = new Map(state.teachers.map((t) => [t.name.trim().toLowerCase(), t]));
  const roomById = new Map(state.rooms.map((r) => [r.id, r]));
  const roomByCode = new Map(state.rooms.map((r) => [r.code.trim().toLowerCase(), r]));
  const roomByName = new Map(state.rooms.map((r) => [r.name.trim().toLowerCase(), r]));

  const resolveDay = (raw: string): DayOfWeek | null => {
    const v = raw.trim().toLowerCase();
    for (const d of DAYS) {
      if (d.toLowerCase() === v || d.slice(0, 3).toLowerCase() === v.slice(0, 3)) {
        return d;
      }
    }
    return null;
  };

  const resolveSlotIndex = (raw: string): number | null => {
    const clean = raw.trim().toLowerCase();
    if (!clean) return null;
    const numMatch = clean.match(/^(?:slot\s*#?\s*)?(\d+)$/i);
    if (numMatch) {
      const idx = Number(numMatch[1]);
      if (idx >= 0 && idx < timeSlots.length) return idx;
      if (idx >= 1 && idx <= timeSlots.length) return idx - 1;
    }
    const found = timeSlots.find(
      (s) =>
        s.label.toLowerCase().includes(clean) ||
        clean.includes(s.label.toLowerCase()) ||
        s.startTime.toLowerCase() === clean
    );
    return found ? found.index : null;
  };

  let rawEntries: TimetableEntry[] = [];

  // A. Lossless JSON from .json, PNG tEXt chunk, or PDF metadata
  const jsonSource =
    extracted.embeddedTimetableJson ||
    (extracted.method === 'json' ? extracted.text.trim() : '');

  if (jsonSource) {
    try {
      const parsed = JSON.parse(jsonSource) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { entries?: unknown[] }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { timetable?: unknown[] }).timetable)
        ? (parsed as { timetable: unknown[] }).timetable
        : [];

      rawEntries = arr
        .map((item, idx): TimetableEntry | null => {
          if (!item || typeof item !== 'object') return null;
          const r = item as Record<string, unknown>;
          const sub =
            subjectById.get(String(r.subjectId || '')) ||
            subjectByCode.get(String(r.subjectCode || '').trim().toLowerCase()) ||
            state.subjects.find(
              (s) =>
                s.code.toLowerCase() === String(r.subjectCode || '').trim().toLowerCase() &&
                (!targetScope?.departmentId || s.departmentId === targetScope.departmentId)
            );
          const day = resolveDay(String(r.day || ''));
          const slotIndex =
            typeof r.slotIndex === 'number'
              ? r.slotIndex
              : resolveSlotIndex(String(r.slotLabel || r.slotIndex || ''));
          const room =
            roomById.get(String(r.roomId || '')) ||
            roomByCode.get(String(r.roomCode || '').trim().toLowerCase()) ||
            state.rooms[0];
          const teacher =
            teacherById.get(String(r.teacherId || '')) ||
            teacherByCode.get(String(r.teacherCode || '').trim().toLowerCase()) ||
            teacherByName.get(String(r.teacherName || '').trim().toLowerCase()) ||
            (sub ? teacherById.get(sub.teacherId) : undefined);

          if (!sub || !day || slotIndex === null || !room) {
            unmappedLines.push(`Row ${idx + 1}: missing subject, day, slot, or room.`);
            return null;
          }

          return {
            id: String(r.id || `tt-imp-${Date.now()}-${idx}`),
            departmentId: targetScope?.departmentId || String(r.departmentId || sub.departmentId),
            classId: sub.classId,
            sectionId: sub.sectionId,
            semester: targetScope?.semester || Number(r.semester) || sub.semester,
            section: targetScope?.section || String(r.section || sub.section || 'A'),
            shift: (targetScope?.shift ||
              (r.shift === 'Evening' ? 'Evening' : 'Morning')) as ShiftType,
            day,
            slotIndex,
            subjectId: sub.id,
            teacherId: teacher?.id || sub.teacherId || '',
            roomId: room.id,
            sessionType: r.sessionType === 'Lab' || sub.isLab ? 'Lab' : 'Theory',
          };
        })
        .filter((e): e is TimetableEntry => e !== null);
    } catch {
      warnings.push('Embedded JSON could not be parsed; falling back to text/CSV rows.');
    }
  }

  // B. CSV / PDF text / OCR text row parser
  if (rawEntries.length === 0 && extracted.text.trim()) {
    const lines = extracted.text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const isCsv = lines[0].includes(',');
    if (isCsv) {
      const headers = splitFlexibleCsvLine(lines[0], ',').map((h) =>
        h.toLowerCase().replace(/[^a-z0-9]/g, '')
      );
      const hasHeader = headers.some((h) => h.includes('day') || h.includes('subject') || h.includes('code'));
      const findH = (...keys: string[]) => headers.findIndex((h) => keys.some((k) => h.includes(k)));
      const dayIdx = hasHeader ? findH('day') : 0;
      const slotIdxCol = hasHeader ? findH('time', 'slot') : 1;
      const subIdx = hasHeader ? findH('subjectcode', 'code', 'course') : 4;
      const teacherIdx = hasHeader ? findH('teacher', 'faculty', 'instructor') : 6;
      const roomIdx = hasHeader ? findH('room', 'lab') : 7;
      const secIdx = hasHeader ? findH('section', 'sec') : 3;
      const semIdx = hasHeader ? findH('semester', 'sem') : 2;
      const shiftIdx = hasHeader ? findH('shift') : -1;

      for (let i = hasHeader ? 1 : 0; i < lines.length; i++) {
        const cols = splitFlexibleCsvLine(lines[i], ',');
        const day = resolveDay(cols[dayIdx] || '');
        const slotIndex = resolveSlotIndex(cols[slotIdxCol] || '');
        const subRaw = (cols[subIdx] || '').trim().toLowerCase();
        const sub =
          subjectByCode.get(subRaw) ||
          state.subjects.find(
            (s) =>
              (s.code.toLowerCase() === subRaw || subRaw.includes(s.code.toLowerCase())) &&
              (!targetScope?.departmentId || s.departmentId === targetScope.departmentId)
          );
        const teacherRaw = (teacherIdx >= 0 ? cols[teacherIdx] || '' : '').trim().toLowerCase();
        const teacher =
          teacherByName.get(teacherRaw) ||
          teacherByCode.get(teacherRaw) ||
          (sub ? teacherById.get(sub.teacherId) : undefined);
        const roomRaw = (roomIdx >= 0 ? cols[roomIdx] || '' : '').trim().toLowerCase();
        const room =
          roomByCode.get(roomRaw) ||
          roomByName.get(roomRaw) ||
          state.rooms.find((r) => roomRaw && roomRaw.includes(r.code.toLowerCase())) ||
          state.rooms[0];

        if (!day || slotIndex === null || !sub || !room) {
          unmappedLines.push(lines[i]);
          continue;
        }
        const semVal = semIdx >= 0 ? Number(cols[semIdx]) || sub.semester : sub.semester;
        const secVal = secIdx >= 0 && cols[secIdx] ? cols[secIdx].toUpperCase() : sub.section || 'A';
        const shiftVal: ShiftType =
          shiftIdx >= 0 && /evening/i.test(cols[shiftIdx] || '') ? 'Evening' : sub.shift;

        rawEntries.push({
          id: `tt-imp-${Date.now()}-${i}`,
          departmentId: targetScope?.departmentId || sub.departmentId,
          classId: sub.classId,
          sectionId: sub.sectionId,
          semester: targetScope?.semester || semVal,
          section: targetScope?.section || secVal,
          shift: targetScope?.shift || shiftVal,
          day,
          slotIndex,
          subjectId: sub.id,
          teacherId: teacher?.id || sub.teacherId || '',
          roomId: room.id,
          sessionType: sub.isLab ? 'Lab' : 'Theory',
        });
      }
    } else {
      // Unstructured PDF/OCR line scan: look for Day + SubjectCode + RoomCode
      lines.forEach((line, idx) => {
        const dayMatch = line.match(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Mon|Tue|Wed|Thu|Fri)\b/i);
        if (!dayMatch) return;
        const day = resolveDay(dayMatch[1]);
        if (!day) return;

        const sub = state.subjects.find(
          (s) =>
            (!targetScope?.departmentId || s.departmentId === targetScope.departmentId) &&
            new RegExp(`\\b${s.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(line)
        );
        if (!sub) {
          unmappedLines.push(line);
          return;
        }

        let slotIndex: number | null = null;
        for (const sl of timeSlots) {
          if (line.includes(sl.label) || line.toLowerCase().includes(sl.startTime.toLowerCase())) {
            slotIndex = sl.index;
            break;
          }
        }
        if (slotIndex === null) slotIndex = 0;

        const room =
          state.rooms.find((r) =>
            new RegExp(`\\b${r.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(line)
          ) || state.rooms[0];

        const teacher =
          state.teachers.find((t) => line.toLowerCase().includes(t.name.toLowerCase())) ||
          teacherById.get(sub.teacherId);

        rawEntries.push({
          id: `tt-imp-${Date.now()}-${idx}`,
          departmentId: targetScope?.departmentId || sub.departmentId,
          classId: sub.classId,
          sectionId: sub.sectionId,
          semester: targetScope?.semester || sub.semester,
          section: targetScope?.section || sub.section || 'A',
          shift: targetScope?.shift || sub.shift,
          day,
          slotIndex,
          subjectId: sub.id,
          teacherId: teacher?.id || sub.teacherId || '',
          roomId: room.id,
          sessionType: sub.isLab ? 'Lab' : 'Theory',
        });
      });
    }
  }

  const skippedJummahCount = rawEntries.filter((entry) => {
    const sub = subjectById.get(entry.subjectId);
    return !isBreakLikeSubject(sub) && isFridayJummahBlockedSlot(entry.day, entry.slotIndex, timeSlots);
  }).length;
  rawEntries = rawEntries.filter((entry) => {
    const sub = subjectById.get(entry.subjectId);
    if (isBreakLikeSubject(sub)) return false;
    if (isFridayJummahBlockedSlot(entry.day, entry.slotIndex, timeSlots)) return false;
    return true;
  });
  if (skippedJummahCount > 0) {
    warnings.push(
      `Skipped ${skippedJummahCount} session(s) overlapping Friday Jummah Prayer Break (12:40 PM – 02:00 PM).`
    );
  }

  const verification = verifyTimetable({
    timetable: rawEntries,
    teachers: state.teachers,
    rooms: state.rooms,
    subjects: state.subjects,
    timeSlots,
  });

  const clashesCount =
    verification.teacherClashes + verification.studentClashes + verification.roomClashes;
  if (rawEntries.length === 0) {
    warnings.push(
      'No valid timetable rows could be matched to existing University Subjects/Rooms. Use an exported CampusGrid PDF/PNG/JSON/CSV or match existing course codes.'
    );
  }

  return {
    entries: rawEntries,
    warnings,
    method: extracted.method,
    clashesCount,
    unmappedLines: unmappedLines.slice(0, 8),
  };
}
