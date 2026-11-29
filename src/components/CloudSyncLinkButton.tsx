import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import {
  CLOUD_SYNC_UPDATED_EVENT,
  clearGithubSyncToken,
  connectAndSyncGithubToken,
  getGithubSyncStatus,
  type GithubSyncStatus,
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
      // Fallback below for restricted/non-secure contexts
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
  const [syncStatus, setSyncStatus] = useState<GithubSyncStatus>(() => getGithubSyncStatus());
  const [modalOpen, setModalOpen] = useState(false);
  const [editingToken, setEditingToken] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const refresh = () => {
      setSyncStatus(getGithubSyncStatus());
    };
    refresh();
    window.addEventListener(CLOUD_SYNC_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(CLOUD_SYNC_UPDATED_EVENT, refresh);
    };
  }, []);

  const buildShareUrl = (token: string): string => {
    if (typeof window === 'undefined' || !window.location) return '';
    return `${window.location.origin}${window.location.pathname}?token=${encodeURIComponent(token)}`;
  };

  const handleOpenSyncModal = async () => {
    const latest = getGithubSyncStatus();
    setSyncStatus(latest);
    setErrorMsg(latest.lastError || null);

    if (!latest.connected || latest.lastError) {
      setTokenInput(latest.token || '');
      setEditingToken(true);
      setCopiedNotice(false);
      setModalOpen(true);
      return;
    }

    setEditingToken(false);
    setModalOpen(true);
    if (latest.token) {
      const url = buildShareUrl(latest.token);
      if (url) {
        const ok = await copyTextToClipboard(url);
        if (ok) {
          setCopiedNotice(true);
          window.setTimeout(() => setCopiedNotice(false), 2600);
        }
      }
    }
  };

  const handleSaveAndSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      setErrorMsg('Please paste your GitHub Personal Access Token (ghp_...).');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await connectAndSyncGithubToken(trimmed);
      setSyncStatus(getGithubSyncStatus());
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not authenticate with GitHub.');
        return;
      }
      setEditingToken(false);
      setTokenInput('');
      const url = buildShareUrl(trimmed);
      if (url) {
        const ok = await copyTextToClipboard(url);
        if (ok) {
          setCopiedNotice(true);
          window.setTimeout(() => setCopiedNotice(false), 2600);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async () => {
    if (!syncStatus.token) return;
    const url = buildShareUrl(syncStatus.token);
    if (!url) return;
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2600);
    } else {
      setErrorMsg('Clipboard access blocked. Copy the Share Sync URL manually below.');
    }
  };

  const handleDisconnect = () => {
    clearGithubSyncToken();
    setSyncStatus(getGithubSyncStatus());
    setTokenInput('');
    setEditingToken(true);
    setCopiedNotice(false);
    setErrorMsg(null);
  };

  const shareUrl = syncStatus.token ? buildShareUrl(syncStatus.token) : '';

  const buttonClasses =
    variant === 'dark'
      ? syncStatus.connected && !syncStatus.lastError
        ? 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-300/50 bg-emerald-500/20 px-2.5 text-xs font-bold text-white hover:bg-emerald-500/30 whitespace-nowrap cursor-pointer'
        : 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20 whitespace-nowrap cursor-pointer'
      : syncStatus.connected && !syncStatus.lastError
      ? 'inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap cursor-pointer'
      : 'inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap cursor-pointer';

  const buttonLabel = copiedNotice && !modalOpen
    ? 'Copied!'
    : syncStatus.connected && !syncStatus.lastError
    ? 'Sync Link'
    : 'Setup Sync';

  const modalContent =
    modalOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="github-sync-modal-title"
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl text-left">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F294A] text-amber-300 shrink-0">
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2
                      id="github-sync-modal-title"
                      className="font-display text-base sm:text-lg font-extrabold text-[#0F294A]"
                    >
                      Cross-Device Cloud Sync
                    </h2>
                    <p className="text-xs font-medium text-slate-500">
                      GitHub live-db.json · 5s Real-Time Sync
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer"
                  aria-label="Close sync dialog"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {!syncStatus.connected || editingToken ? (
                <form onSubmit={handleSaveAndSync} className="mt-4 space-y-3.5">
                  <p className="text-xs font-medium leading-relaxed text-slate-600">
                    Paste your GitHub Personal Access Token (<code className="font-mono font-bold text-[#0F294A]">ghp_...</code> or fine-grained token with Contents Read &amp; Write on <span className="font-semibold text-[#0F294A]">Automated-university-timetable</span>) once. It stays saved in this browser and can be shared via a single Sync Link.
                  </p>

                  <div>
                    <label
                      htmlFor="cg-gh-token-input"
                      className="block text-xs font-bold text-[#0F294A] mb-1.5"
                    >
                      GitHub Personal Access Token
                    </label>
                    <input
                      id="cg-gh-token-input"
                      type="password"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                      autoFocus
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2.5 font-mono text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {syncStatus.connected && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingToken(false);
                          setErrorMsg(null);
                        }}
                        className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <KeyRound className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      )}
                      <span>{saving ? 'Syncing...' : 'Save & Sync Now'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>
                      {copiedNotice
                        ? 'Share Sync Link copied to clipboard! Open on mobile or any PC.'
                        : 'Connected to live-db.json · Auto-syncing every 5 seconds.'}
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor="cg-share-sync-url"
                      className="block text-xs font-bold text-[#0F294A] mb-1.5"
                    >
                      Share Sync Link (Mobile &amp; Other PCs)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="cg-share-sync-url"
                        type="text"
                        readOnly
                        value={shareUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2 font-mono text-[11px] text-slate-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer"
                      >
                        {copiedNotice ? (
                          <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{copiedNotice ? 'Copied!' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setTokenInput(syncStatus.token || '');
                        setEditingToken(true);
                        setErrorMsg(null);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Update Token</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Disconnect</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleOpenSyncModal}
        title={
          syncStatus.connected
            ? 'Copy Share Sync Link (?token=...) for mobile & other PCs'
            : 'Connect GitHub Token for Cross-Device Cloud Sync'
        }
        aria-label="Cross-Device Cloud Sync Link"
        className={buttonClasses}
      >
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${
            syncStatus.connected && !syncStatus.lastError
              ? 'bg-emerald-500'
              : 'bg-amber-500'
          }`}
          aria-hidden="true"
        />
        <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{buttonLabel}</span>
      </button>
      {modalContent}
    </>
  );
};
