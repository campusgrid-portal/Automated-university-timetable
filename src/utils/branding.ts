import type { AppState } from '../types/timetable';

export interface UniversityBrandTheme {
  name: string;
  shortName: string;
  tagline: string;
  logoDataUrl: string;
  primaryColor: string;
  accentColor: string;
}

export const BRAND_COLOR_PRESETS: Array<{
  label: string;
  primaryColor: string;
  accentColor: string;
}> = [
  { label: 'Chancellor Navy', primaryColor: '#0F294A', accentColor: '#D97706' },
  { label: 'Royal Indigo', primaryColor: '#312E81', accentColor: '#06B6D4' },
  { label: 'Academic Emerald', primaryColor: '#064E3B', accentColor: '#D97706' },
  { label: 'Oxbridge Crimson', primaryColor: '#6B1229', accentColor: '#CA8A04' },
  { label: 'Modern Teal', primaryColor: '#134E4A', accentColor: '#0284C7' },
  { label: 'Slate Executive', primaryColor: '#1E293B', accentColor: '#2563EB' },
];

export function isValidHexColor(val?: string): val is string {
  return Boolean(val && /^#[0-9A-Fa-f]{6}$/.test(val.trim()));
}

export function isSafeLogoSrc(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed.length <= 450_000;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function deriveShortName(universityName?: string): string {
  const clean = (universityName || '').trim();
  if (!clean) return 'CG';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  const initials = words
    .filter((w) => !['of', 'and', 'the', 'for', '&'].includes(w.toLowerCase()))
    .slice(0, 4)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
  return (initials || words[0].slice(0, 3).toUpperCase()).slice(0, 8);
}

export function getBrandTheme(state?: Partial<AppState> | null): UniversityBrandTheme {
  const name = (state?.universityName || '').trim() || 'CampusGrid University';
  const shortName =
    (state?.universityShortName || '').trim().slice(0, 8) || deriveShortName(name);
  const tagline =
    (state?.universityTagline || '').trim() || 'University Academic Scheduling ERP';
  const logoDataUrl = isSafeLogoSrc(state?.logoDataUrl) ? state!.logoDataUrl!.trim() : '';
  const primaryColor = isValidHexColor(state?.brandPrimaryColor)
    ? state!.brandPrimaryColor!.trim().toUpperCase()
    : '#0F294A';
  const accentColor = isValidHexColor(state?.brandAccentColor)
    ? state!.brandAccentColor!.trim().toUpperCase()
    : '#D97706';

  return {
    name,
    shortName,
    tagline,
    logoDataUrl,
    primaryColor,
    accentColor,
  };
}

export function getSafeExportPrefix(state?: Partial<AppState> | null): string {
  const brand = getBrandTheme(state);
  const cleaned = brand.shortName.replace(/[^A-Za-z0-9_-]+/g, '');
  return cleaned || 'University';
}

export function shiftHexBrightness(hex: string, amount: number): string {
  if (!isValidHexColor(hex)) return '#1E3F72';
  const clean = hex.replace('#', '');
  const r = Math.min(255, Math.max(0, parseInt(clean.slice(0, 2), 16) + amount));
  const g = Math.min(255, Math.max(0, parseInt(clean.slice(2, 4), 16) + amount));
  const b = Math.min(255, Math.max(0, parseInt(clean.slice(4, 6), 16) + amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`;
}

export function getHeaderGradientStyle(primaryColor: string) {
  const base = isValidHexColor(primaryColor) ? primaryColor : '#0F294A';
  const darker = shiftHexBrightness(base, -14);
  const lighter = shiftHexBrightness(base, 24);
  return {
    background: `linear-gradient(135deg, ${darker} 0%, ${base} 55%, ${lighter} 100%)`,
  };
}

export async function processLogoImageFile(file: File): Promise<string> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('Logo image file must be under 4 MB.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Unsupported or unreadable image file.'));
      image.src = objectUrl;
    });

    const targetSize = 192;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not process image in browser.');
    }

    ctx.clearRect(0, 0, targetSize, targetSize);
    const scale = Math.min(targetSize / Math.max(1, img.width), targetSize / Math.max(1, img.height));
    const drawW = Math.round(img.width * scale);
    const drawH = Math.round(img.height * scale);
    const offsetX = Math.round((targetSize - drawW) / 2);
    const offsetY = Math.round((targetSize - drawH) / 2);
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    const pngDataUrl = canvas.toDataURL('image/png');
    if (pngDataUrl.length <= 420_000) {
      return pngDataUrl;
    }
    return canvas.toDataURL('image/webp', 0.88);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
