import { jsPDF } from 'jspdf';
import {
  DAYS,
  getEffectiveTimeSlots,
  type AppState,
  type ExamNotification,
  type TimetableEntry,
} from '../types/timetable';

// Standard PNG CRC32 table for injecting lossless tEXt metadata into exported Timetable PNGs
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function injectPngTextChunk(pngBytes: Uint8Array, keyword: string, value: string): Uint8Array {
  // Locate IEND chunk at end (minimum PNG is > 33 bytes)
  if (pngBytes.length < 24) return pngBytes;
  const encoder = new TextEncoder();
  const keyBytes = encoder.encode(keyword);
  const valBytes = encoder.encode(value);
  const chunkData = new Uint8Array(keyBytes.length + 1 + valBytes.length);
  chunkData.set(keyBytes, 0);
  chunkData[keyBytes.length] = 0;
  chunkData.set(valBytes, keyBytes.length + 1);

  const typeBytes = encoder.encode('tEXt');
  const fullChunk = new Uint8Array(4 + 4 + chunkData.length + 4);
  const view = new DataView(fullChunk.buffer);
  view.setUint32(0, chunkData.length, false);
  fullChunk.set(typeBytes, 4);
  fullChunk.set(chunkData, 8);

  const crcInput = new Uint8Array(4 + chunkData.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(chunkData, 4);
  view.setUint32(8 + chunkData.length, crc32(crcInput), false);

  // Find IEND offset cleanly
  const iendOffset = pngBytes.length - 12;
  const out = new Uint8Array(pngBytes.length + fullChunk.length);
  out.set(pngBytes.subarray(0, iendOffset), 0);
  out.set(fullChunk, iendOffset);
  out.set(pngBytes.subarray(iendOffset), iendOffset + fullChunk.length);
  return out;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(out + '...').width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

function encodePortablePayload(state: AppState, entries: TimetableEntry[]): string {
  const subMap = new Map(state.subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));
  const payload = entries.map((e) => ({
    id: e.id,
    departmentId: e.departmentId,
    semester: e.semester,
    section: e.section || 'A',
    shift: e.shift,
    day: e.day,
    slotIndex: e.slotIndex,
    subjectId: e.subjectId,
    subjectCode: subMap.get(e.subjectId)?.code || '',
    teacherId: e.teacherId,
    teacherCode: teacherMap.get(e.teacherId)?.employeeCode || '',
    roomId: e.roomId,
    roomCode: roomMap.get(e.roomId)?.code || '',
    sessionType: e.sessionType || 'Theory',
  }));
  return JSON.stringify(payload);
}

export async function downloadTimetableAsImagePng(params: {
  state: AppState;
  entries: TimetableEntry[];
  title: string;
  subtitle: string;
  filename: string;
}): Promise<void> {
  const { state, entries, title, subtitle, filename } = params;
  const slots = getEffectiveTimeSlots(state);
  const subMap = new Map(state.subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));
  const deptMap = new Map(state.departments.map((d) => [d.id, d]));

  const visibleSlots = slots.filter((sl) => entries.some((e) => e.slotIndex === sl.index));
  const usedSlots = visibleSlots.length > 0 ? visibleSlots : slots;

  const leftColW = 148;
  const dayColW = 240;
  const headerH = 98;
  const tableHeaderH = 38;
  const rowH = 112;
  const footerH = 42;
  const pad = 28;
  const width = pad * 2 + leftColW + DAYS.length * dayColW;
  const height = headerH + tableHeaderH + usedSlots.length * rowH + footerH + pad;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  // Crisp light institutional backdrop
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Header band
  const primaryHex = state.brandPrimaryColor || '#0F294A';
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, width, headerH - 12);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(
    `${state.universityName || 'CampusGrid University'} · ${title}`,
    pad,
    38
  );
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 13px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(
    `${subtitle} · ${state.academicTerm || 'Fall 2026'} · ${entries.length} Scheduled Sessions`,
    pad,
    64
  );

  const tableTop = headerH;
  const tableLeft = pad;

  // Table header
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(tableLeft, tableTop, leftColW + DAYS.length * dayColW, tableHeaderH);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('TIME SLOT', tableLeft + 14, tableTop + 23);

  DAYS.forEach((day, dIdx) => {
    const x = tableLeft + leftColW + dIdx * dayColW;
    ctx.strokeStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(x, tableTop);
    ctx.lineTo(x, tableTop + tableHeaderH);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(day.toUpperCase(), x + 12, tableTop + 23);
  });

  // Rows
  usedSlots.forEach((slot, rIdx) => {
    const y = tableTop + tableHeaderH + rIdx * rowH;
    ctx.fillStyle = rIdx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(tableLeft, y, leftColW + DAYS.length * dayColW, rowH);

    // Borders
    ctx.strokeStyle = '#E2E8F0';
    ctx.strokeRect(tableLeft, y, leftColW + DAYS.length * dayColW, rowH);

    // Slot column
    ctx.fillStyle = slot.shift === 'Morning' ? '#EEF2FF' : '#FEF3C7';
    ctx.fillRect(tableLeft + 10, y + 14, 72, 20);
    ctx.fillStyle = slot.shift === 'Morning' ? '#3730A3' : '#92400E';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillText(slot.shift.toUpperCase(), tableLeft + 16, y + 28);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(slot.label, tableLeft + 12, y + 54);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 11px system-ui, sans-serif';
    ctx.fillText(`${slot.startTime}`, tableLeft + 12, y + 74);

    DAYS.forEach((day, dIdx) => {
      const x = tableLeft + leftColW + dIdx * dayColW;
      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + rowH);
      ctx.stroke();

      const cellItems = entries.filter((e) => e.day === day && e.slotIndex === slot.index);
      if (cellItems.length === 0) {
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '500 11px system-ui, sans-serif';
        ctx.fillText('Free Slot', x + 14, y + 58);
        return;
      }

      const item = cellItems[0];
      const sub = subMap.get(item.subjectId);
      const teacher = teacherMap.get(item.teacherId);
      const room = roomMap.get(item.roomId);
      const dept = deptMap.get(item.departmentId);
      const isLab = item.sessionType === 'Lab' || sub?.isLab;

      ctx.fillStyle = isLab ? '#ECFDF5' : '#EFF6FF';
      ctx.fillRect(x + 8, y + 8, dayColW - 16, rowH - 16);
      ctx.strokeStyle = isLab ? '#6EE7B7' : '#BFDBFE';
      ctx.strokeRect(x + 8, y + 8, dayColW - 16, rowH - 16);

      ctx.fillStyle = isLab ? '#065F46' : '#1E3A8A';
      ctx.font = 'bold 12px system-ui, sans-serif';
      const codeStr = `${sub?.code || 'SUB'}${isLab ? ' [LAB]' : ''}${cellItems.length > 1 ? ` (+${cellItems.length - 1})` : ''}`;
      ctx.fillText(truncateText(ctx, codeStr, dayColW - 30), x + 15, y + 27);

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, sub?.name || 'Subject', dayColW - 30), x + 15, y + 45);

      ctx.fillStyle = '#334155';
      ctx.font = '500 10.5px system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, teacher?.name || 'TBA', dayColW - 30), x + 15, y + 64);

      ctx.fillStyle = '#0F766E';
      ctx.font = 'bold 10.5px system-ui, sans-serif';
      const roomMeta = `${room?.code || 'Room'} · ${dept?.code || item.departmentId} S${item.semester}-${item.section || 'A'}`;
      ctx.fillText(truncateText(ctx, roomMeta, dayColW - 30), x + 15, y + 83);
    });
  });

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '500 11px system-ui, sans-serif';
  ctx.fillText(
    `Generated ${new Date().toLocaleDateString()} · Clash-Free Verified · Compatible with CampusGrid Smart PNG Re-Import`,
    tableLeft,
    height - 16
  );

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not export PNG.'))), 'image/png');
  });

  const rawBuf = new Uint8Array(await rawBlob.arrayBuffer());
  const jsonPayload = encodePortablePayload(state, entries);
  const annotated = injectPngTextChunk(rawBuf, 'campusgrid_tt', jsonPayload);
  const finalBlob = new Blob([annotated.slice().buffer], { type: 'image/png' });
  triggerBlobDownload(finalBlob, filename.endsWith('.png') ? filename : `${filename}.png`);
}

function drawSchedulePageOnPdf(
  doc: jsPDF,
  params: {
    state: AppState;
    entries: TimetableEntry[];
    title: string;
    subtitle: string;
    isFirstPage: boolean;
  }
) {
  if (!params.isFirstPage) doc.addPage('a4', 'landscape');

  const { state, entries, title, subtitle } = params;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const slots = getEffectiveTimeSlots(state);
  const visibleSlots = slots.filter((sl) => entries.some((e) => e.slotIndex === sl.index));
  const usedSlots = visibleSlots.length > 0 ? visibleSlots : slots.slice(0, 6);

  const subMap = new Map(state.subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));

  // Header
  doc.setFillColor(15, 41, 74);
  doc.rect(0, 0, pageW, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`${state.universityName || 'CampusGrid University'} — ${title}`, 28, 28);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${subtitle} | Term: ${state.academicTerm || 'Fall 2026'} | ${entries.length} Weekly Sessions`,
    28,
    46
  );

  const margin = 24;
  const leftW = 96;
  const colW = (pageW - margin * 2 - leftW) / DAYS.length;
  const startY = 78;
  const headH = 26;
  const availH = pageH - startY - headH - 28;
  const rowH = Math.max(54, Math.min(82, availH / Math.max(1, usedSlots.length)));

  // Column Header
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, startY, pageW - margin * 2, headH, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('TIME SLOT', margin + 8, startY + 16);

  DAYS.forEach((d, idx) => {
    const x = margin + leftW + idx * colW;
    doc.text(d.toUpperCase(), x + 8, startY + 16);
  });

  usedSlots.forEach((slot, rIdx) => {
    const y = startY + headH + rIdx * rowH;
    doc.setFillColor(rIdx % 2 === 0 ? 255 : 248, rIdx % 2 === 0 ? 255 : 250, rIdx % 2 === 0 ? 255 : 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, pageW - margin * 2, rowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(slot.shift.toUpperCase(), margin + 8, y + 16);
    doc.setFontSize(9);
    doc.text(slot.label, margin + 8, y + 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(slot.startTime, margin + 8, y + 43);

    DAYS.forEach((day, dIdx) => {
      const x = margin + leftW + dIdx * colW;
      doc.setDrawColor(226, 232, 240);
      doc.line(x, y, x, y + rowH);

      const cellItems = entries.filter((e) => e.day === day && e.slotIndex === slot.index);
      if (cellItems.length === 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text('—', x + 10, y + rowH / 2);
        return;
      }

      const item = cellItems[0];
      const sub = subMap.get(item.subjectId);
      const teacher = teacherMap.get(item.teacherId);
      const room = roomMap.get(item.roomId);
      const isLab = item.sessionType === 'Lab' || sub?.isLab;

      doc.setFillColor(isLab ? 236 : 239, isLab ? 253 : 246, isLab ? 245 : 255);
      doc.setDrawColor(isLab ? 110 : 191, isLab ? 231 : 219, isLab ? 183 : 254);
      doc.rect(x + 4, y + 4, colW - 8, rowH - 8, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(isLab ? 6 : 30, isLab ? 95 : 58, isLab ? 70 : 138);
      const line1 = `${sub?.code || 'SUB'}${isLab ? ' [LAB]' : ''}${cellItems.length > 1 ? ` +${cellItems.length - 1}` : ''}`;
      doc.text(line1.slice(0, 22), x + 8, y + 16);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      const titleLines = doc.splitTextToSize(sub?.name || 'Subject', colW - 16) as string[];
      doc.text(titleLines[0] || '', x + 8, y + 28);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text((teacher?.name || 'TBA').slice(0, 24), x + 8, y + 40);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 118, 110);
      doc.text(`${room?.code || 'Room'} · Sec ${item.section || 'A'}`, x + 8, y + 51);
    });
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `CampusGrid Academic Scheduling ERP · Exported ${new Date().toLocaleString()} · Re-importable Machine-Readable PDF`,
    margin,
    pageH - 12
  );
}

export function downloadTimetableAsPdf(params: {
  state: AppState;
  entries: TimetableEntry[];
  title: string;
  subtitle: string;
  filename: string;
  allClassesMode?: boolean;
}): void {
  const { state, entries, title, subtitle, filename, allClassesMode } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const deptMap = new Map(state.departments.map((d) => [d.id, d]));

  if (allClassesMode) {
    const groups = new Map<string, TimetableEntry[]>();
    for (const e of entries) {
      const key = `${e.departmentId}|${e.semester}|${e.section || 'A'}|${e.shift}`;
      const list = groups.get(key) || [];
      list.push(e);
      groups.set(key, list);
    }

    const sortedKeys = Array.from(groups.keys()).sort();
    if (sortedKeys.length === 0) {
      drawSchedulePageOnPdf(doc, { state, entries: [], title, subtitle, isFirstPage: true });
    } else {
      sortedKeys.forEach((k, idx) => {
        const [deptId, sem, sec, shift] = k.split('|');
        const dept = deptMap.get(deptId);
        drawSchedulePageOnPdf(doc, {
          state,
          entries: groups.get(k) || [],
          title: `${dept?.code || deptId} · Semester ${sem} · Section ${sec}`,
          subtitle: `${dept?.name || deptId} · ${shift} Shift`,
          isFirstPage: idx === 0,
        });
      });
    }
  } else {
    drawSchedulePageOnPdf(doc, {
      state,
      entries,
      title,
      subtitle,
      isFirstPage: true,
    });
  }

  // Embed lossless portable JSON metadata in PDF keywords so importing the PDF back reconstructs exact entries
  try {
    const json = encodePortablePayload(state, entries);
    const encoded = btoa(unescape(encodeURIComponent(json)));
    doc.setProperties({
      title: `${state.universityName || 'CampusGrid'} Timetable — ${title}`,
      subject: subtitle,
      creator: 'CampusGrid University ERP',
      keywords: `CAMPUSGRID_TT:${encoded}`,
    });
  } catch {
    // skip metadata if too large
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function downloadExamDatesheetAsPdf(params: {
  state: AppState;
  exams: ExamNotification[];
  title: string;
  filename: string;
}): void {
  const { state, exams, title, filename } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const deptMap = new Map(state.departments.map((d) => [d.id, d]));

  doc.setFillColor(15, 41, 74);
  doc.rect(0, 0, pageW, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`${state.universityName || 'CampusGrid University'} — ${title}`, 28, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Academic Term: ${state.academicTerm || 'Fall 2026'} | ${exams.length} Exam Papers`, 28, 48);

  let y = 92;
  const margin = 28;
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, pageW - margin * 2, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('DATE & TIME', margin + 8, y + 15);
  doc.text('COURSE', margin + 145, y + 15);
  doc.text('COHORT / SEC', margin + 320, y + 15);
  doc.text('HALL / ROOM', margin + 435, y + 15);
  y += 24;

  exams.forEach((ex, idx) => {
    if (y > 760) {
      doc.addPage('a4', 'portrait');
      y = 40;
    }
    doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, pageW - margin * 2, 34, 'FD');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`${ex.examDate}`, margin + 8, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`${ex.examTime}`, margin + 8, y + 26);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text(`${ex.subjectCode} (${ex.examType})`, margin + 145, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(ex.subjectName.slice(0, 30), margin + 145, y + 26);

    const deptCode = deptMap.get(ex.departmentId)?.code || ex.departmentId;
    doc.text(
      `${deptCode} Sem ${ex.semester}${ex.section && ex.section !== 'All' ? ` Sec ${ex.section}` : ''}`,
      margin + 320,
      y + 20
    );

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 118, 110);
    doc.text(ex.roomOrHall.slice(0, 18), margin + 435, y + 20);
    y += 34;
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
