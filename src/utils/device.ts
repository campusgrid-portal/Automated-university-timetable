import { useEffect, useState } from 'react';

export const MOBILE_ADMIN_RESTRICTION_MESSAGE =
  'Admin management runs on the Website. The Android / Mobile App is dedicated to full Teacher and Student access—open the Website on desktop to manage classes, branding, or timetables.';

const MOBILE_UA_REGEX =
  /Android.*Mobile|Android.*; wv\)|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i;

export function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  return MOBILE_UA_REGEX.test(navigator.userAgent || '');
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const isNarrow = window.matchMedia('(max-width: 767px)').matches;
  const hasCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  return isNarrow && hasCoarsePointer;
}

export function isMobileInterface(): boolean {
  return isMobileUserAgent() || isMobileViewport();
}

export function useIsMobileExperience(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => isMobileInterface());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(max-width: 767px)');

    const update = () => {
      setIsMobile(isMobileInterface());
    };

    update();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', update);
      window.addEventListener('resize', update);
      return () => {
        mql.removeEventListener('change', update);
        window.removeEventListener('resize', update);
      };
    }

    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
    };
  }, []);

  return isMobile;
}
