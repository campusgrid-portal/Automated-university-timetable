import React, { useMemo, useState } from 'react';
import { Activity, FileSpreadsheet, RefreshCw, Search } from 'lucide-react';
import type { AdminAccountSummary, AuditLogEntry, Department } from '../types/timetable';

interface AuditLogsTabProps {
  departments: Department[];
  adminUsers: AdminAccountSummary[];
  logs: AuditLogEntry[];
  onRefresh: () => void;
}

export const AuditLogsTab: React.FC<AuditLogsTabProps> = ({
  departments,
  adminUsers,
  logs,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [actorFilter, setActorFilter] = useState('all');

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (deptFilter !== 'all' && l.departmentId !== deptFilter) return false;
      if (actorFilter !== 'all' && l.actorId !== actorFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        (l.actorEmail?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [logs, deptFilter, actorFilter, searchQuery]);

  const handleExportCsv = () => {
    const csvEscape = (val: string) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Timestamp', 'Actor', 'Email', 'Role', 'Action', 'Target', 'Department', 'Details'];
    const rows = [header.map(csvEscape).join(',')];
    for (const log of filteredLogs) {
      rows.push(
        [
          log.createdAt,
          log.actorName,
          log.actorEmail || '',
          log.actorRole,
          log.action,
          log.targetType,
          log.departmentId ? deptMap.get(log.departmentId)?.code || log.departmentId : 'University',
          log.details,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
    const blob = new Blob([`\uFEFF${rows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'CampusGrid_Audit_Logs.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
            Security &amp; Administrative Audit Logs
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Immutable trail of logins, role assignments, timetable generation, department updates, and academic edits across CampusGrid.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#CBD5E1] bg-white p-4 shadow-sm sm:grid-cols-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search action, actor, or description..."
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="all">All Departments &amp; Central</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.code})
            </option>
          ))}
        </select>

        <select
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="all">All Administrators ({adminUsers.length})</option>
          {adminUsers.map((a) => (
            <option key={a.id} value={a.id}>
              {a.fullName} ({a.role === 'SUPER_ADMIN' ? 'Super' : 'Dept'})
            </option>
          ))}
        </select>
      </div>

      {/* Audit Table */}
      <div className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#1E3F72] bg-[#0F294A] text-xs font-extrabold text-white">
                <th className="px-5 py-3.5">Timestamp</th>
                <th className="px-5 py-3.5">Actor &amp; Role</th>
                <th className="px-5 py-3.5">Action</th>
                <th className="px-5 py-3.5">Scope</th>
                <th className="px-5 py-3.5">Event Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    <Activity className="mx-auto mb-2 h-6 w-6 text-slate-300" aria-hidden="true" />
                    No audit records match your current filters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-xs font-bold text-[#0F294A]">{log.actorName}</div>
                      <div className="text-[11px] font-medium text-slate-500">
                        {log.actorRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Dept Admin'}
                        {log.actorEmail ? ` · ${log.actorEmail}` : ''}
                      </div>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs font-extrabold text-[#1D4ED8] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-5 py-3 text-xs font-bold text-slate-700 whitespace-nowrap">
                      {log.departmentId
                        ? deptMap.get(log.departmentId)?.code || log.departmentId
                        : 'University'}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium text-[#0F172A]">
                      {log.details}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
