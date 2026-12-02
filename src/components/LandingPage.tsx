import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, GraduationCap } from 'lucide-react';
import type { AppState } from '../types/timetable';
import { PWAInstallButton } from './PWAInstallButton';

import { getBrandTheme } from '../utils/branding';
import { UniversityBrandMark } from './UniversityBrandMark';

export type PortalFocusTarget = 'student' | 'teacher' | 'admin';

interface LandingPageProps {
  state: AppState;
  onEnterPortals: (focus?: PortalFocusTarget) => void;
  onOpenTeacherForm: () => void;
  onOpenAdmissionForm?: () => void;
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

const TIMETABLE_SLOTS = [
  {
    row: 0,
    time: '09:00',
    timeTone: 'text-[#312E81] bg-indigo-50',
    cells: [
      {
        code: 'IT-101',
        cls: 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-sm shadow-indigo-500/25',
        delay: 0.05,
      },
      {
        code: 'CS-101',
        cls: 'bg-gradient-to-br from-cyan-500 to-sky-600 text-white shadow-sm shadow-cyan-500/25',
        delay: 0.4,
      },
      {
        code: 'SE-201',
        cls: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/25',
        delay: 0.75,
      },
    ],
  },
  {
    row: 1,
    time: '10:30',
    timeTone: 'text-[#4338CA] bg-indigo-50',
    cells: [
      {
        code: 'DS-102',
        cls: 'bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-sm shadow-rose-500/25',
        delay: 0.25,
      },
      {
        code: 'IT-301',
        cls: 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-sm shadow-violet-500/25',
        delay: 0.6,
      },
      {
        code: 'CS-202',
        cls: 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-500/25',
        delay: 0.95,
      },
    ],
  },
  {
    row: 2,
    time: '01:00',
    timeTone: 'text-[#0891B2] bg-cyan-50',
    cells: [
      {
        code: 'SE-301',
        cls: 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-sm shadow-teal-500/25',
        delay: 0.5,
      },
      {
        code: 'DS-204',
        cls: 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25',
        delay: 0.85,
      },
      {
        code: 'IT-401',
        cls: 'bg-gradient-to-br from-cyan-600 to-blue-600 text-white shadow-sm shadow-cyan-500/25',
        delay: 1.2,
      },
    ],
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  state,
  onEnterPortals,
  onOpenAdmissionForm,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [isExiting, setIsExiting] = useState(false);
  const brand = getBrandTheme(state);
  const isCustomBrand =
    Boolean(brand.logoDataUrl) ||
    (state.universityName && state.universityName.trim() !== 'CampusGrid University');

  const handleEnterWebsite = () => {
    if (isExiting) return;
    setIsExiting(true);
    window.setTimeout(
      () => {
        onEnterPortals();
      },
      prefersReducedMotion ? 40 : 220
    );
  };

  return (
    <motion.div
      animate={
        isExiting
          ? { opacity: 0, scale: prefersReducedMotion ? 1 : 1.025 }
          : { opacity: 1, scale: 1 }
      }
      transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
      className="relative min-h-[100dvh] w-full overflow-x-clip bg-gradient-to-br from-[#EEF2FF] via-[#FFFFFF] to-[#E0F7FA] text-[#1E1B4B] flex flex-col items-center justify-center px-3 sm:px-4 py-4 sm:py-8"
    >
      {/* Ambient Studio Lighting (Electric Blue, Indigo, Violet, Cyan, Mint — Zero Gold) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : { scale: [1, 1.14, 1], opacity: [0.55, 0.85, 0.55] }
          }
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-28 -left-24 h-[260px] w-[260px] sm:h-[360px] sm:w-[360px] rounded-full bg-gradient-to-br from-[#2563EB]/25 via-[#7C3AED]/20 to-transparent blur-3xl will-change-transform"
        />
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : { scale: [1.08, 0.94, 1.08], opacity: [0.5, 0.8, 0.5] }
          }
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
          className="absolute -bottom-24 -right-24 h-[280px] w-[280px] sm:h-[380px] sm:w-[380px] rounded-full bg-gradient-to-tl from-[#06B6D4]/26 via-[#10B981]/18 to-transparent blur-3xl will-change-transform"
        />
      </div>

      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-col items-center justify-center gap-3.5 sm:gap-7">
        {/* 1. TOP: Project / University Brand */}
        <motion.div
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
          className="flex items-center justify-center gap-2.5 sm:gap-3 text-center"
        >
          {brand.logoDataUrl ? (
            <UniversityBrandMark state={state} size="lg" />
          ) : (
            <span className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-xl sm:rounded-2xl bg-gradient-to-br from-[#312E81] via-[#2563EB] to-[#06B6D4] font-display text-xs sm:text-sm font-extrabold text-white shadow-lg shadow-indigo-900/25">
              {brand.shortName.slice(0, 4)}
            </span>
          )}
          {isCustomBrand ? (
            <h1 className="font-display text-[1.5rem] leading-[1.1] sm:text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold tracking-tight text-[#1E1B4B] max-w-xl">
              {brand.name}
            </h1>
          ) : (
            <h1 className="font-display text-[1.75rem] leading-[1.05] sm:text-[clamp(2.4rem,4.5vw,3.4rem)] font-extrabold tracking-tight text-[#1E1B4B]">
              Campus
              <span className="bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#06B6D4] bg-clip-text text-transparent">
                Grid
              </span>
            </h1>
          )}
        </motion.div>

        {/* 2. MIDDLE: Fast, Seamless 3.2s 3D Timetable Animation */}
        <div className="relative flex h-[260px] sm:h-[420px] w-full max-w-[356px] sm:max-w-[660px] items-center justify-center">
          {/* Vibrant Radial Halo Behind Central Timetable */}
          <motion.div
            aria-hidden="true"
            animate={
              prefersReducedMotion
                ? undefined
                : { scale: [0.94, 1.1, 0.94], opacity: [0.65, 0.95, 0.65] }
            }
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute h-48 w-48 sm:h-96 sm:w-96 rounded-full bg-gradient-to-tr from-[#2563EB]/30 via-[#7C3AED]/24 to-[#06B6D4]/30 blur-3xl will-change-transform"
          />

          {/* Orbital Rings */}
          <svg
            aria-hidden="true"
            viewBox="0 0 640 420"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-75"
          >
            <defs>
              <linearGradient id="orbitGradPrimary" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563EB" stopOpacity="0.7" />
                <stop offset="50%" stopColor="#7C3AED" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.7" />
              </linearGradient>
              <linearGradient id="orbitGradSecondary" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#F43F5E" stopOpacity="0.5" />
              </linearGradient>
            </defs>
            <motion.ellipse
              cx="320"
              cy="210"
              rx="258"
              ry="154"
              fill="none"
              stroke="url(#orbitGradPrimary)"
              strokeWidth="2.2"
              strokeDasharray="8 10"
              animate={prefersReducedMotion ? undefined : { strokeDashoffset: [0, -72] }}
              transition={{ duration: 3.2, repeat: Infinity, ease: 'linear' }}
            />
            <motion.ellipse
              cx="320"
              cy="210"
              rx="208"
              ry="120"
              fill="none"
              stroke="url(#orbitGradSecondary)"
              strokeWidth="1.6"
              strokeDasharray="5 11"
              animate={prefersReducedMotion ? undefined : { strokeDashoffset: [0, 64] }}
              transition={{ duration: 3.2, repeat: Infinity, ease: 'linear' }}
            />
          </svg>

          {/* LEFT: 3D Academic Calendar Card */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -45, scale: 0.82, rotate: -10 }}
            animate={{ opacity: 1, x: 0, scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 16, delay: 0.04 }}
            whileHover={prefersReducedMotion ? undefined : { scale: 1.05, y: -4 }}
            className="absolute left-0 sm:left-2 top-9 sm:top-14 z-20"
          >
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      x: [-4, 3, -4],
                      y: [5, -7, 5],
                      rotate: [-6, -1, -6],
                      scale: [0.98, 1.03, 0.98],
                    }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              className="w-[82px] sm:w-40 rounded-xl sm:rounded-2xl border-2 border-white bg-gradient-to-b from-white to-indigo-50 p-1.5 sm:p-2.5 shadow-[0_16px_30px_rgba(49,46,129,0.22),0_4px_0_#A5B4FC] sm:shadow-[0_22px_42px_rgba(49,46,129,0.24),0_5px_0_#A5B4FC] will-change-transform"
            >
              <div className="rounded-lg sm:rounded-xl bg-gradient-to-r from-[#F43F5E] via-[#EC4899] to-[#7C3AED] px-1.5 sm:px-2.5 py-1 sm:py-1.5 text-center text-[7px] sm:text-[10px] font-extrabold tracking-wider text-white shadow-sm">
                MON – FRI
              </div>
              <div className="mt-1.5 sm:mt-2 grid grid-cols-5 gap-0.5 sm:gap-1 text-center text-[7px] sm:text-[9px] font-bold">
                {['M', 'T', 'W', 'T', 'F'].map((d, i) => (
                  <span key={i} className="text-indigo-400">
                    {d}
                  </span>
                ))}
                {[
                  { n: 12, c: 'bg-indigo-100 text-[#312E81]' },
                  { n: 13, c: 'bg-[#2563EB] text-white shadow-xs', pulse: true },
                  { n: 14, c: 'bg-cyan-100 text-cyan-900' },
                  { n: 15, c: 'bg-emerald-100 text-emerald-800' },
                  { n: 16, c: 'bg-violet-100 text-violet-800' },
                  { n: 19, c: 'bg-slate-100 text-slate-600' },
                  { n: 20, c: 'bg-rose-100 text-rose-700' },
                  { n: 21, c: 'bg-indigo-100 text-[#312E81]' },
                  { n: 22, c: 'bg-[#10B981] text-white shadow-xs', pulse: true },
                  { n: 23, c: 'bg-cyan-50 text-cyan-800' },
                ].map((cell, idx) => (
                  <motion.span
                    key={idx}
                    animate={
                      cell.pulse && !prefersReducedMotion
                        ? { scale: [1, 1.18, 1] }
                        : undefined
                    }
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut', delay: idx * 0.1 }}
                    className={`flex h-3.5 sm:h-5 items-center justify-center rounded sm:rounded-md tabular-nums ${cell.c}`}
                  >
                    {cell.n}
                  </motion.span>
                ))}
              </div>
            </motion.div>
          </motion.div>

          {/* TOP: Floating Subject Cards */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -40, scale: 0.84 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 310, damping: 16, delay: 0.08 }}
            className="absolute top-0 sm:top-1 z-20 flex items-center gap-2 sm:gap-3.5"
          >
            <motion.div
              whileHover={prefersReducedMotion ? undefined : { scale: 1.08, y: -3 }}
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [-5, 3, -5], rotate: [-5, 0, -5] }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              className="rounded-lg sm:rounded-xl border-2 border-white bg-gradient-to-br from-[#7C3AED] to-[#4338CA] px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-white shadow-[0_10px_20px_rgba(124,58,237,0.3),0_3px_0_#312E81] sm:shadow-[0_14px_28px_rgba(124,58,237,0.34),0_4px_0_#312E81] will-change-transform"
            >
              <p className="font-mono text-[9px] sm:text-[11px] font-extrabold whitespace-nowrap">CS-101</p>
            </motion.div>

            <motion.div
              whileHover={prefersReducedMotion ? undefined : { scale: 1.08, y: -3 }}
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [3, -6, 3], scale: [0.98, 1.05, 0.98] }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.35 }}
              className="rounded-lg sm:rounded-xl border-2 border-white bg-gradient-to-br from-[#06B6D4] to-[#2563EB] px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-white shadow-[0_10px_20px_rgba(6,182,212,0.3),0_3px_0_#1E40AF] sm:shadow-[0_14px_28px_rgba(6,182,212,0.34),0_4px_0_#1E40AF] will-change-transform"
            >
              <p className="font-mono text-[9px] sm:text-[11px] font-extrabold whitespace-nowrap">PHY-204</p>
            </motion.div>

            <motion.div
              whileHover={prefersReducedMotion ? undefined : { scale: 1.08, y: -3 }}
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [-6, 6, -6], rotate: [5, 0, 5] }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.7 }}
              className="hidden sm:block rounded-xl border-2 border-white bg-gradient-to-br from-[#10B981] to-[#0891B2] px-3.5 py-1.5 text-white shadow-[0_14px_28px_rgba(16,185,129,0.32),0_4px_0_#047857] will-change-transform"
            >
              <p className="font-mono text-[11px] font-extrabold whitespace-nowrap">ECO-301</p>
            </motion.div>
          </motion.div>

          {/* RIGHT: 3D Clock & Time-Slot Cards */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: 45, scale: 0.82, rotate: 10 }}
            animate={{ opacity: 1, x: 0, scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 16, delay: 0.06 }}
            whileHover={prefersReducedMotion ? undefined : { scale: 1.04, y: -3 }}
            className="absolute right-0 sm:right-2 top-8 sm:top-14 z-20 flex flex-col items-end gap-1.5 sm:gap-2"
          >
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      x: [4, -3, 4],
                      y: [-6, 5, -6],
                      rotate: [6, 1, 6],
                    }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              className="flex flex-col items-end gap-1.5 sm:gap-2 will-change-transform"
            >
              <div className="flex h-12 w-12 sm:h-24 sm:w-24 items-center justify-center rounded-2xl sm:rounded-3xl border-2 border-white bg-gradient-to-br from-[#2563EB] via-[#4F46E5] to-[#06B6D4] p-1 sm:p-2 shadow-[0_14px_28px_rgba(37,99,235,0.3),0_4px_0_#1E40AF] sm:shadow-[0_22px_42px_rgba(37,99,235,0.34),0_5px_0_#1E40AF]">
                <svg viewBox="0 0 80 80" className="h-full w-full">
                  <circle cx="40" cy="40" r="33" fill="#FFFFFF" />
                  <circle cx="40" cy="13" r="2.5" fill="#2563EB" />
                  <circle cx="67" cy="40" r="2.5" fill="#7C3AED" />
                  <circle cx="40" cy="67" r="2.5" fill="#06B6D4" />
                  <circle cx="13" cy="40" r="2.5" fill="#F43F5E" />
                  <motion.line
                    x1="40"
                    y1="40"
                    x2="40"
                    y2="21"
                    stroke="#312E81"
                    strokeWidth="3.8"
                    strokeLinecap="round"
                    animate={prefersReducedMotion ? undefined : { rotate: [0, 360] }}
                    transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
                    style={{ transformOrigin: '40px 40px' }}
                  />
                  <motion.line
                    x1="40"
                    y1="40"
                    x2="58"
                    y2="40"
                    stroke="#F43F5E"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    animate={prefersReducedMotion ? undefined : { rotate: [0, 360] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: 'linear' }}
                    style={{ transformOrigin: '40px 40px' }}
                  />
                  <circle cx="40" cy="40" r="4" fill="#2563EB" />
                </svg>
              </div>

              <div className="rounded-lg sm:rounded-xl border-2 border-white bg-white px-2 sm:px-3 py-1 sm:py-1.5 shadow-[0_10px_20px_rgba(37,99,235,0.18),0_3px_0_#BFDBFE] sm:shadow-[0_14px_26px_rgba(37,99,235,0.20),0_4px_0_#BFDBFE]">
                <p className="font-mono text-[8px] sm:text-[10px] font-extrabold text-[#2563EB] tabular-nums">
                  09:00 – 12:00
                </p>
              </div>
              <div className="hidden sm:block rounded-xl border-2 border-white bg-white px-3 py-1.5 shadow-[0_14px_26px_rgba(6,182,212,0.22),0_4px_0_#A5F3FC]">
                <p className="font-mono text-[10px] font-extrabold text-[#0891B2] tabular-nums">
                  01:00 – 04:00
                </p>
              </div>
            </motion.div>
          </motion.div>

          {/* BOTTOM-LEFT: 3D Teacher Illustration Card */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -45, y: 30, scale: 0.84 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 16, delay: 0.12 }}
            whileHover={prefersReducedMotion ? undefined : { scale: 1.06, y: -4 }}
            className="absolute bottom-0 sm:bottom-2 left-0 sm:left-4 z-20"
          >
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      x: [-4, 3, -4],
                      y: [5, -3, 5],
                      rotate: [-4, 2, -4],
                    }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
              className="flex items-center gap-1.5 sm:gap-2.5 rounded-xl sm:rounded-2xl border-2 border-white bg-gradient-to-br from-white to-violet-50 p-1.5 sm:p-2.5 shadow-[0_14px_28px_rgba(124,58,237,0.22),0_4px_0_#C4B5FD] sm:shadow-[0_20px_38px_rgba(124,58,237,0.24),0_5px_0_#C4B5FD] will-change-transform"
            >
              <div className="flex h-7 w-7 sm:h-10 sm:w-10 items-center justify-center rounded-lg sm:rounded-xl bg-gradient-to-br from-[#7C3AED] to-[#2563EB] shadow-inner shrink-0">
                <svg viewBox="0 0 40 40" className="h-4 w-4 sm:h-6 sm:w-6">
                  <circle cx="20" cy="14" r="6.5" fill="#FFFFFF" />
                  <path d="M9 32 C9 25, 31 25, 31 32" fill="#E0E7FF" />
                  <path d="M12 10 L20 6 L28 10 L20 13 Z" fill="#34D399" />
                </svg>
              </div>
              <p className="pr-1 text-[10px] sm:text-xs font-extrabold text-[#1E1B4B]">Faculty</p>
            </motion.div>
          </motion.div>

          {/* BOTTOM-RIGHT: 3D Classroom & Books Illustration Card */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: 45, y: 30, scale: 0.84 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 16, delay: 0.16 }}
            whileHover={prefersReducedMotion ? undefined : { scale: 1.06, y: -4 }}
            className="absolute bottom-0 sm:bottom-2 right-0 sm:right-4 z-20"
          >
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      x: [4, -3, 4],
                      y: [6, -3, 6],
                      rotate: [4, -2, 4],
                    }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
              className="flex items-center gap-1.5 sm:gap-2.5 rounded-xl sm:rounded-2xl border-2 border-white bg-gradient-to-br from-white to-emerald-50 p-1.5 sm:p-2.5 shadow-[0_14px_28px_rgba(16,185,129,0.22),0_4px_0_#6EE7B7] sm:shadow-[0_20px_38px_rgba(16,185,129,0.24),0_5px_0_#6EE7B7] will-change-transform"
            >
              <div className="flex h-7 w-7 sm:h-10 sm:w-10 items-center justify-center rounded-lg sm:rounded-xl bg-gradient-to-br from-[#10B981] to-[#06B6D4] shadow-inner shrink-0">
                <svg viewBox="0 0 40 40" className="h-4 w-4 sm:h-6 sm:w-6">
                  <rect x="6" y="8" width="28" height="16" rx="3" fill="#FFFFFF" />
                  <rect x="10" y="12" width="12" height="3" rx="1.5" fill="#2563EB" />
                  <rect x="10" y="17" width="18" height="3" rx="1.5" fill="#7C3AED" />
                  <rect x="9" y="27" width="22" height="4" rx="1.5" fill="#F43F5E" />
                  <rect x="11" y="31" width="18" height="4" rx="1.5" fill="#312E81" />
                </svg>
              </div>
              <p className="pr-1 text-[10px] sm:text-xs font-extrabold text-[#1E1B4B]">Classrooms</p>
            </motion.div>
          </motion.div>

          {/* CENTER FOCAL ANCHOR: Prominent 3D Weekly Timetable */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.86, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 310, damping: 18, delay: 0.02 }}
            className="relative z-10"
          >
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      scale: [0.99, 1.025, 0.99],
                      y: [0, -5, 0],
                    }
              }
              transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              className="w-[216px] sm:w-[370px] rounded-2xl sm:rounded-3xl border-2 border-white bg-white/95 p-2.5 sm:p-4 shadow-[0_22px_48px_rgba(37,99,235,0.22),0_6px_0_#C7D2FE] sm:shadow-[0_34px_72px_rgba(37,99,235,0.26),0_9px_0_#C7D2FE] backdrop-blur-md will-change-transform"
            >
              <div className="border-b border-indigo-100 pb-1.5 sm:pb-2 text-center">
                <p className="font-display text-[11px] sm:text-sm font-extrabold text-[#1E1B4B]">
                  Weekly Timetable
                </p>
              </div>

              <div className="mt-2 sm:mt-2.5 grid grid-cols-4 gap-1 sm:gap-1.5 text-[8px] sm:text-[10px]">
                <div className="rounded-md sm:rounded-lg bg-[#1E1B4B] py-1 sm:py-1.5 text-center font-bold text-white">
                  Time
                </div>
                <div className="rounded-md sm:rounded-lg bg-[#312E81] py-1 sm:py-1.5 text-center font-bold text-white">
                  Mon
                </div>
                <div className="rounded-md sm:rounded-lg bg-[#2563EB] py-1 sm:py-1.5 text-center font-bold text-white">
                  Tue
                </div>
                <div className="rounded-md sm:rounded-lg bg-[#7C3AED] py-1 sm:py-1.5 text-center font-bold text-white">
                  Wed
                </div>

                {TIMETABLE_SLOTS.map((row) => (
                  <React.Fragment key={row.row}>
                    <div
                      className={`flex items-center justify-center rounded-md sm:rounded-lg py-1.5 sm:py-2 font-mono font-extrabold tabular-nums ${row.timeTone}`}
                    >
                      {row.time}
                    </div>

                    {row.cells.map((cell) => (
                      <motion.div
                        key={cell.code}
                        whileHover={prefersReducedMotion ? undefined : { scale: 1.08, y: -2 }}
                        animate={
                          prefersReducedMotion
                            ? undefined
                            : {
                                y: [0, -3, 0],
                                scale: [1, 1.04, 1],
                              }
                        }
                        transition={{
                          duration: 1.6,
                          repeat: Infinity,
                          ease: 'easeInOut',
                          delay: cell.delay,
                        }}
                        className={`flex items-center justify-center rounded-lg sm:rounded-xl py-1.5 sm:py-2 font-extrabold tracking-tight cursor-default will-change-transform ${cell.cls}`}
                      >
                        {cell.code}
                      </motion.div>
                    ))}
                  </React.Fragment>
                ))}
              </div>
            </motion.div>
          </motion.div>
        </div>

        {/* 3. BOTTOM: Enter Website + Download Mobile App CTA */}
        <motion.div
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: EASE_OUT_EXPO, delay: 0.1 }}
          className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1"
        >
          <motion.button
            type="button"
            whileHover={prefersReducedMotion ? undefined : { y: -3, scale: 1.04 }}
            whileTap={{ scale: 0.97 }}
            onClick={handleEnterWebsite}
            className="inline-flex min-h-[44px] sm:min-h-[52px] items-center gap-2 sm:gap-3 rounded-xl sm:rounded-2xl bg-gradient-to-r from-[#312E81] via-[#2563EB] to-[#06B6D4] px-5 sm:px-9 py-2.5 sm:py-3.5 text-xs sm:text-sm font-extrabold tracking-wide text-white shadow-xl shadow-indigo-900/25 transition-opacity hover:opacity-95 whitespace-nowrap cursor-pointer"
          >
            <span>ENTER WEBSITE</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </motion.button>

          {onOpenAdmissionForm && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { y: -3, scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={onOpenAdmissionForm}
              className="inline-flex min-h-[44px] sm:min-h-[52px] items-center gap-2 rounded-xl sm:rounded-2xl border-2 border-[#0F294A] bg-white px-4 sm:px-6 py-2.5 sm:py-3.5 text-xs sm:text-sm font-extrabold tracking-wide text-[#0F294A] shadow-md transition-colors hover:bg-[#0F294A] hover:text-white whitespace-nowrap cursor-pointer"
            >
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
              <span>ONLINE ADMISSIONS</span>
            </motion.button>
          )}

          <PWAInstallButton variant="hero" />
        </motion.div>
      </main>
    </motion.div>
  );
};
