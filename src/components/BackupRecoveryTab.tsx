import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  HardDrive,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BackupSnapshotMeta } from '../types/timetable';

interface BackupRecoveryTabProps {
  backups: BackupSnapshotMeta[];
  isLoading: boolean;
  onRefresh: () => void;
  onCreateBackup: (
    label?: string
  ) => Promise<{ ok: boolean; backup?: BackupSnapshotMeta; error?: string }>;
  onDownloadBackup: (backupId: string) => Promise<{ ok: boolean; error?: string }>;
  onRestoreSnapshot: (
    backupId: string
  ) => Promise<{ ok: boolean; preRestoreId?: string; error?: string }>;
  onRestoreUpload: (
    payload: unknown
  ) => Promise<{ ok: boolean; preRestoreId?: string; error?: string }>;
  onDeleteBackup: (backupId: string) => Promise<{ ok: boolean; error?: string }>;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BackupRecoveryTab: React.FC<BackupRecoveryTabProps> = ({
  backups,
  isLoading,
  onRefresh,
  onCreateBackup,
  onDownloadBackup,
  onRestoreSnapshot,
  onRestoreUpload,
  onDeleteBackup,
}) => {
  const [label, setLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Uploaded JSON restore state
  const [uploadFilename, setUploadFilename] = useState<string | null>(null);
  const [uploadPayload, setUploadPayload] = useState<Record<string, unknown> | null>(null);
  const [uploadSummary, setUploadSummary] = useState<{
    departments: number;
    teachers: number;
    subjects: number;
    timetable: number;
  } | null>(null);
  const [confirmUploadRestore, setConfirmUploadRestore] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setCreating(true);
    const res = await onCreateBackup(label.trim() || undefined);
    setCreating(false);
    if (!res.ok) {
      setBanner({ type: 'err', text: res.error || 'Failed to create backup snapshot.' });
      return;
    }
    setLabel('');
    setBanner({
      type: 'ok',
      text: `Saved recovery snapshot "${res.backup?.label || 'Backup'}" safely on the server.`,
    });
  };

  const handleConfirmRestore = async (backupId: string) => {
    setBanner(null);
    setBusyId(backupId);
    const res = await onRestoreSnapshot(backupId);
    setBusyId(null);
    setConfirmRestoreId(null);
    if (!res.ok) {
      setBanner({ type: 'err', text: res.error || 'Could not restore snapshot.' });
      return;
    }
    setBanner({
      type: 'ok',
      text: `System restored from snapshot ${backupId}. Automatic safety checkpoint ${res.preRestoreId || ''} created.`,
    });
  };

  const handleConfirmDelete = async (backupId: string) => {
    setBanner(null);
    setBusyId(backupId);
    const res = await onDeleteBackup(backupId);
    setBusyId(null);
    setConfirmDeleteId(null);
    if (!res.ok) {
      setBanner({ type: 'err', text: res.error || 'Could not delete snapshot.' });
      return;
    }
    setBanner({ type: 'ok', text: `Deleted backup snapshot ${backupId}.` });
  };

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setBanner(null);
    setConfirmUploadRestore(false);
    const file = e.target.files?.[0];
    if (!file) {
      setUploadFilename(null);
      setUploadPayload(null);
      setUploadSummary(null);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as Record<string, unknown>;
        const stateRoot =
          parsed.state && typeof parsed.state === 'object'
            ? (parsed.state as Record<string, unknown>)
            : parsed;

        if (
          !Array.isArray(stateRoot.departments) ||
          !Array.isArray(stateRoot.teachers) ||
          !Array.isArray(stateRoot.subjects)
        ) {
          setBanner({
            type: 'err',
            text: 'Invalid backup file: missing CampusGrid departments, teachers, or subjects.',
          });
          setUploadFilename(null);
          setUploadPayload(null);
          setUploadSummary(null);
          return;
        }

        setUploadFilename(file.name);
        setUploadPayload(parsed);
        setUploadSummary({
          departments: stateRoot.departments.length,
          teachers: stateRoot.teachers.length,
          subjects: stateRoot.subjects.length,
          timetable: Array.isArray(stateRoot.timetable) ? stateRoot.timetable.length : 0,
        });
      } catch {
        setBanner({
          type: 'err',
          text: 'Selected file is not valid JSON.',
        });
        setUploadFilename(null);
        setUploadPayload(null);
        setUploadSummary(null);
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmUploadRestore = async () => {
    if (!uploadPayload) return;
    setBanner(null);
    setBusyId('upload');
    const res = await onRestoreUpload(uploadPayload);
    setBusyId(null);
    setConfirmUploadRestore(false);
    if (!res.ok) {
      setBanner({ type: 'err', text: res.error || 'Could not restore uploaded backup file.' });
      return;
    }
    setUploadFilename(null);
    setUploadPayload(null);
    setUploadSummary(null);
    setBanner({
      type: 'ok',
      text: `Restored complete database from uploaded JSON file. Safety checkpoint ${res.preRestoreId || ''} saved automatically.`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F294A]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>Super Admin Vault · Atomic Snapshots &amp; Point-in-Time Recovery</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
              Backup &amp; Disaster Recovery Console
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Protect all departments, teachers, classes, timetables, admin accounts, notification logs, and student feedback with instant server snapshots and downloadable JSON archives. Restoring any backup automatically captures a safety checkpoint first.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex min-h-[42px] items-center gap-2 self-start rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-slate-100 disabled:opacity-60 cursor-pointer shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh Snapshots
          </button>
        </div>

        {banner && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-bold ${
              banner.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {banner.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
            )}
            <span>{banner.text}</span>
          </div>
        )}
      </section>

      {/* Two-Column Action Row: Create Snapshot & Upload JSON */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5 space-y-4">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <h3 className="font-display text-base font-extrabold text-[#0F294A]">
              Create Server Recovery Snapshot
            </h3>
          </div>
          <p className="text-xs text-slate-600">
            Creates an atomic full-database snapshot on the server before major semester edits or schedule changes.
          </p>

          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label
                htmlFor="backup-label-input"
                className="block text-xs font-bold text-[#0F294A] mb-1"
              >
                Snapshot Label (Optional)
              </label>
              <input
                id="backup-label-input"
                type="text"
                maxLength={80}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Fall 2026 Verified Baseline"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {creating ? 'Creating Snapshot...' : 'Create Backup Snapshot Now'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5 space-y-4">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
            <h3 className="font-display text-base font-extrabold text-[#0F294A]">
              Restore from Downloaded JSON File
            </h3>
          </div>
          <p className="text-xs text-slate-600">
            Upload a previously downloaded CampusGrid `.json` backup file to restore data cleanly. An automatic safety checkpoint is saved before overwriting.
          </p>

          <input
            type="file"
            accept=".json,application/json"
            onChange={handleSelectBackupFile}
            aria-label="Upload JSON backup file"
            className="block w-full text-xs font-medium text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0F294A] file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-[#1D4ED8] cursor-pointer"
          />

          {uploadSummary && uploadFilename && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-3">
              <div className="text-xs">
                <p className="font-extrabold text-[#0F294A]">Ready to restore: {uploadFilename}</p>
                <p className="mt-1 text-slate-700 tabular-nums">
                  {uploadSummary.departments} Depts · {uploadSummary.teachers} Teachers ·{' '}
                  {uploadSummary.subjects} Subjects · {uploadSummary.timetable} Classes/Wk
                </p>
              </div>

              {!confirmUploadRestore ? (
                <button
                  type="button"
                  onClick={() => setConfirmUploadRestore(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#D97706] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#B45309] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Restore Uploaded Backup
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === 'upload'}
                    onClick={handleConfirmUploadRestore}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    {busyId === 'upload' ? 'Restoring...' : 'Confirm Overwrite & Restore'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmUploadRestore(false)}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Saved Server Snapshots List */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3F72] bg-[#0F294A] px-6 py-4">
          <div>
            <h3 className="font-display text-base font-extrabold text-white">
              Saved Recovery Snapshots ({backups.length})
            </h3>
            <p className="text-xs font-medium text-slate-300">
              Download off-site copies or restore any point-in-time snapshot
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F1F5F9] text-xs font-extrabold text-[#0F294A]">
                <th className="px-5 py-3">Snapshot Label</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Created</th>
                <th className="px-5 py-3">Contents</th>
                <th className="px-5 py-3 text-right">Size</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm font-medium text-slate-500">
                    No backup snapshots saved yet. Create your first server snapshot above.
                  </td>
                </tr>
              ) : (
                backups.map((b) => {
                  const isRestoring = confirmRestoreId === b.id;
                  const isDeleting = confirmDeleteId === b.id;
                  const isBusy = busyId === b.id;
                  return (
                    <tr key={b.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-[#0F294A]">{b.label}</p>
                        <p className="font-mono text-[11px] text-slate-500">{b.id}</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs font-bold">
                        <span
                          className={
                            b.reason === 'pre_restore' ? 'text-[#B45309]' : 'text-[#1D4ED8]'
                          }
                        >
                          {b.reason === 'pre_restore' ? 'Auto Pre-Restore' : 'Manual Backup'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums">
                        <div>
                          {new Date(b.createdAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                        <div className="text-[11px] text-slate-500">By {b.createdBy}</div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-700 tabular-nums">
                        {b.counts.departments} Depts · {b.counts.teachers} Teachers ·{' '}
                        {b.counts.subjects} Subjects · {b.counts.timetable} Slots
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-bold text-[#0F294A] tabular-nums">
                        {formatFileSize(b.sizeBytes)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isRestoring ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleConfirmRestore(b.id)}
                              className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
                            >
                              {isBusy ? 'Restoring...' : 'Confirm Restore'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(null)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : isDeleting ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleConfirmDelete(b.id)}
                              className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void onDownloadBackup(b.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F294A] hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              Download
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setConfirmRestoreId(b.id);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-[#B45309] hover:bg-amber-100 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmRestoreId(null);
                                setConfirmDeleteId(b.id);
                              }}
                              aria-label={`Delete snapshot ${b.label}`}
                              className="inline-flex items-center rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
