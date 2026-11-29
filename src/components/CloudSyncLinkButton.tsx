import React, { useEffect, useState } from 'react';
import { Check, Link2, Loader2 } from 'lucide-react';
import {
  CLOUD_SYNC_UPDATED_EVENT,
  ensureCloudSyncUrl,
  getCloudSyncInfo,
} from '../utils/api';

interface CloudSyncLinkButtonProps {
  variant?: 'light' | 'dark';
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for non-secure or restricted contexts
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export const CloudSyncLinkButton: React.FC<CloudSyncLinkButtonProps> = ({
  variant = 'light',
}) => {
  const [blobId, setBlobId] = useState<string | null>(() => getCloudSyncInfo().blobId);
  const [status, setStatus] = useState<'idle' | 'creating' | 'copied' | 'error'>('idle');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const refresh = () => {
      setBlobId(getCloudSyncInfo().blobId);
    };
    refresh();
    window.addEventListener(CLOUD_SYNC_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(CLOUD_SYNC_UPDATED_EVENT, refresh);
    };
  }, []);

  const handleCopySyncLink = async () => {
    if (status === 'creating' || typeof window === 'undefined') return;
    setStatus('creating');
    try {
      const info = await ensureCloudSyncUrl();
      if (!info.blobId) {
        setStatus('error');
        window.setTimeout(() => setStatus('idle'), 2200);
        return;
      }
      setBlobId(info.blobId);
      const shareUrl =
        window.location.origin + window.location.pathname + '?db=' + info.blobId;
      const copied = await copyTextToClipboard(shareUrl);
      if (copied) {
        setStatus('copied');
        window.setTimeout(() => setStatus('idle'), 2500);
      } else {
        setStatus('error');
        window.setTimeout(() => setStatus('idle'), 2200);
      }
    } catch {
      setStatus('error');
      window.setTimeout(() => setStatus('idle'), 2200);
    }
  };

  const label =
    status === 'creating'
      ? 'Syncing...'
      : status === 'copied'
      ? 'Copied!'
      : status === 'error'
      ? 'Offline'
      : 'Sync Link';

  const classes =
    variant === 'dark'
      ? status === 'copied'
        ? 'inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-emerald-300/60 bg-emerald-500/25 px-2.5 text-xs font-bold text-emerald-100 whitespace-nowrap cursor-pointer'
        : 'inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20 whitespace-nowrap cursor-pointer'
      : status === 'copied'
      ? 'inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-700 whitespace-nowrap cursor-pointer'
      : 'inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-[#0F294A] transition-colors hover:border-[#1D4ED8]/40 hover:bg-blue-50 hover:text-[#1D4ED8] whitespace-nowrap cursor-pointer';

  return (
    <button
      type="button"
      onClick={handleCopySyncLink}
      disabled={status === 'creating'}
      title={
        blobId
          ? `Copy cross-device Share Sync URL (?db=${blobId})`
          : 'Create & copy cross-device Share Sync URL'
      }
      aria-label="Copy Share Sync URL for mobile and other devices"
      className={classes}
    >
      {status === 'creating' ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
      ) : status === 'copied' ? (
        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </button>
  );
};
