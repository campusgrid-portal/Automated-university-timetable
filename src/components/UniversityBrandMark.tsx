import React, { useEffect, useState } from 'react';
import type { AppState } from '../types/timetable';
import { getBrandTheme } from '../utils/branding';

interface UniversityBrandMarkProps {
  state?: Partial<AppState> | null;
  overrideLogoUrl?: string;
  overrideShortName?: string;
  overrideAccentColor?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-8 w-8 rounded-lg text-[11px]',
  md: 'h-9 w-9 rounded-xl text-xs',
  lg: 'h-11 w-11 rounded-xl text-sm',
};

export const UniversityBrandMark: React.FC<UniversityBrandMarkProps> = ({
  state,
  overrideLogoUrl,
  overrideShortName,
  overrideAccentColor,
  size = 'md',
  className = '',
}) => {
  const brand = getBrandTheme(state);
  const logoSrc = overrideLogoUrl !== undefined ? overrideLogoUrl : brand.logoDataUrl;
  const shortName = (overrideShortName !== undefined ? overrideShortName : brand.shortName) || 'CG';
  const accentColor =
    (overrideAccentColor !== undefined ? overrideAccentColor : brand.accentColor) || '#D97706';

  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoSrc]);

  const sizeClass = SIZE_CLASSES[size];
  const displayCode = shortName.slice(0, 4).toUpperCase();

  if (logoSrc && !imgFailed) {
    return (
      <span
        className={`flex shrink-0 items-center justify-center overflow-hidden bg-white p-0.5 shadow-xs ring-1 ring-black/10 ${sizeClass} ${className}`}
      >
        <img
          src={logoSrc}
          alt={`${brand.name} logo`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span
      style={{ backgroundColor: accentColor }}
      className={`flex shrink-0 items-center justify-center font-display font-extrabold text-white shadow-xs ${sizeClass} ${className}`}
    >
      {displayCode}
    </span>
  );
};
