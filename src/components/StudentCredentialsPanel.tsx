import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw, Search } from 'lucide-react';
import type { Department, StudentAccount } from '../types/timetable';
import {
  fetchScopedStudentPasswordsApi,
  generateStudentRollPasswordsApi,
} from '../utils/api';

interface StudentCredentialsPanelProps {
  students: StudentAccount[];
  departments: Department[];
  isSuperAdmin: boolean;
  allowedDepartmentIds?: string[];
  token?: string;
  compact?: boolean;
  title?: string;
}

export const StudentCredentialsPanel: React.FC<StudentCredentialsPanelProps> = ({
  students,
  departments,
  isSuperAdmin,
  allowedDepartmentIds = [],
  token = '',
  compact = false,
  title,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>(isSuperAdmin ? 'all' : allowedDepartmentIds[0] || 'all');
  const [credentials, setCredentials] = useState<
    Record<string, { rollNumber: string; password: string; passwordVersion: number; departmentId: string }>
  >({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const allowedSet = useMemo(() => new Set(allowedDepartmentIds), [allowedDepartmentIds]);

  const scopedStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (students || []).filter((s) => {
      if (!isSuperAdmin && !allowedSet.has(s.departmentId)) return false;
      if (deptFilter !== 'all' && s.departmentId !== deptFilter) return false;
      if (!q) return true;
      return (
        s.rollNumber.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q)
      );
    });
  }, [students, isSuperAdmin, allowedSet, deptFilter, search]);

  useEffect(() => {
    let active = true;
    fetchScopedStudentPasswordsApi(token, {
      isSuperAdmin,
      allowedDepartmentIds,
    })
      .then((creds) => {
        if (active) setCredentials(creds);
      })
      .catch(() => {
        // Fallback silently if token missing during quick role switch
      });
    return () => {
      active = false;
    };
  }, [token, isSuperAdmin, allowedDepartmentIds, students.length]);

  const handleBulkGenerate = async (forceIncrement: boolean) => {
    setBusy(true);
    setNotice(null);
    try {
      const targetDept = isSuperAdmin
        ? deptFilter === 'all'
          ? 'all'
          : deptFilter
        : allowedDepartmentIds[0] || undefined;
      const res = await generateStudentRollPasswordsApi(token, {
        departmentId: targetDept,
        forceIncrement,
      });
      setCredentials((prev) => ({ ...prev, ...res.credentials }));
      setNotice(
        `${forceIncrement ? 'Reset' : 'Generated/verified'} roll-number passwords for ${res.count} student(s).`
      );
      window.setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to generate passwords.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetOne = async (stu: StudentAccount) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await generateStudentRollPasswordsApi(token, {
        departmentId: stu.departmentId,
        studentIds: [stu.id],
        forceIncrement: true,
      });
      setCredentials((prev) => ({ ...prev, ...res.credentials }));
      setRevealedIds((prev) => ({ ...prev, [stu.id]: true }));
      const next = res.credentials[stu.id];
      setNotice(`Reset password for ${stu.rollNumber} (v${next?.passwordVersion || 2}).`);
      window.setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to reset student password.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = (id: string, pw: string) => {
    void navigator.clipboard?.writeText(pw).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const displayed = scopedStudents.slice(0, compact ? 15 : 60);

  return (
    <section className="rounded-2xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[#F8FAFC] px-5 py-3.5">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-extrabold text-[#0F294A]">
              {title || (isSuperAdmin ? 'All Student Roll-Number Passwords' : 'Department Student Roll-Number Passwords')}
            </h3>
            <p className="text-[11px] font-medium text-slate-500">
              {isSuperAdmin
                ? 'Global access: view, auto-generate, or reset student credentials across every department.'
                : 'Scoped access: showing only students enrolled in your assigned department.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBulkGenerate(false)}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0F294A] px-3 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
            Auto-Generate Roll-No Passwords
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBulkGenerate(true)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-extrabold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Reset Filtered Passwords
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-5 py-2.5 bg-white">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search roll number or student name..."
            className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs font-medium text-[#0F172A]"
          />
        </div>
        {isSuperAdmin && (
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-[#0F294A]"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} — {d.name}
              </option>
            ))}
          </select>
        )}
        <span className="text-[11px] font-bold text-slate-500 tabular-nums">
          Showing {displayed.length} of {scopedStudents.length}
        </span>
      </div>

      {notice && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-5 py-2 text-xs font-bold text-emerald-900">
          {notice}
        </div>
      )}

      <div className="overflow-x-auto max-h-[360px]">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-[#F1F5F9] border-b border-slate-200 text-[#0F294A] font-extrabold">
            <tr>
              <th className="px-4 py-2.5">Roll No</th>
              <th className="px-4 py-2.5">Student</th>
              <th className="px-4 py-2.5">Dept</th>
              <th className="px-4 py-2.5">Password</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {displayed.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500 font-medium">
                  No students match this filter.
                </td>
              </tr>
            ) : (
              displayed.map((stu) => {
                const cred = credentials[stu.id];
                const pw = cred?.password || '';
                const ver = cred?.passwordVersion || stu.passwordVersion || 1;
                const isShown = Boolean(revealedIds[stu.id]);
                const dept = deptMap.get(stu.departmentId);
                return (
                  <tr key={stu.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2 font-mono font-bold text-[#1D4ED8] whitespace-nowrap">
                      {stu.rollNumber}
                    </td>
                    <td className="px-4 py-2 font-bold text-[#0F294A]">{stu.name}</td>
                    <td className="px-4 py-2 text-slate-600 whitespace-nowrap">
                      {dept?.code || stu.departmentId} · Sem {stu.semester} {stu.section}
                    </td>
                    <td className="px-4 py-2 font-mono whitespace-nowrap">
                      {pw ? (
                        <span className="inline-flex items-center gap-1.5 rounded bg-slate-100 px-2 py-0.5 font-bold text-[#0F294A]">
                          {isShown ? pw : '••••••••••••'}
                          <span className="text-[10px] font-semibold text-slate-400">v{ver}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">Not generated</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {pw && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedIds((prev) => ({ ...prev, [stu.id]: !prev[stu.id] }))
                              }
                              className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title={isShown ? 'Hide password' : 'Show password'}
                              aria-label={isShown ? 'Hide password' : 'Show password'}
                            >
                              {isShown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(stu.id, pw)}
                              className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="Copy password"
                              aria-label="Copy password"
                            >
                              {copiedId === stu.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </>
                        )}
                        {isSuperAdmin && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResetOne(stu)}
                            className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
