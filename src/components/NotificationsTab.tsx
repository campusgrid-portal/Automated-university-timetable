import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Filter,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  AppState,
  AuthSession,
  NotificationDirectoryRecipient,
  NotificationLogEntry,
  NotificationRecipientRole,
  SmtpStatusSummary,
} from '../types/timetable';

interface NotificationsTabProps {
  state: AppState;
  session: AuthSession;
  smtpStatus: SmtpStatusSummary;
  recipients: NotificationDirectoryRecipient[];
  logs: NotificationLogEntry[];
  isLoading: boolean;
  onRefresh: () => void;
  onSendNotification: (payload: {
    targetRoles: NotificationRecipientRole[];
    departmentId?: string;
    teacherIds?: string[];
    subject: string;
    message: string;
  }) => Promise<{
    ok: boolean;
    sentCount?: number;
    queuedCount?: number;
    failedCount?: number;
    error?: string;
  }>;
}

const ROLE_LABELS: Record<NotificationRecipientRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  DEPARTMENT_ADMIN: 'Department Admins',
  TEACHER: 'Teachers',
  STUDENT: 'Students',
};

const QUICK_TEMPLATES = [
  {
    id: 'timetable',
    label: 'Schedule Published',
    subject: 'Updated Weekly Timetable Published',
    message:
      'Assalam-o-Alaikum, the updated Morning & Evening shift timetable is now live on CampusGrid. Please review your assigned lecture halls and lab timings.',
  },
  {
    id: 'meeting',
    label: 'Faculty Briefing',
    subject: 'Department Timetable Coordination Meeting',
    message:
      'Kindly attend a brief academic scheduling review meeting in the Department Conference Room to confirm room allocations and lab equipment requirements.',
  },
  {
    id: 'substitute',
    label: 'Substitute Reminder',
    subject: 'Daily Substitute Coverage & Availability Reminder',
    message:
      'Faculty members are requested to notify the department coordinator ahead of any planned leave so clash-free substitute coverage can be assigned promptly.',
  },
];

export const NotificationsTab: React.FC<NotificationsTabProps> = ({
  state,
  session,
  smtpStatus,
  recipients,
  logs,
  isLoading,
  onRefresh,
  onSendNotification,
}) => {
  const isSuperAdmin =
    session.rbacRole === 'SUPER_ADMIN' || Boolean(session.isRegistrar);

  const authorizedDepts = useMemo(() => {
    if (isSuperAdmin) return state.departments;
    const allowed = new Set(
      session.allowedDepartmentIds && session.allowedDepartmentIds.length > 0
        ? session.allowedDepartmentIds
        : session.departmentId
        ? [session.departmentId]
        : []
    );
    return state.departments.filter((d) => allowed.has(d.id));
  }, [isSuperAdmin, state.departments, session.allowedDepartmentIds, session.departmentId]);

  const [targetRoles, setTargetRoles] = useState<NotificationRecipientRole[]>([
    'SUPER_ADMIN',
    'DEPARTMENT_ADMIN',
    'TEACHER',
  ]);
  const [selectedDeptId, setSelectedDeptId] = useState<string>('all');
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [logRoleFilter, setLogRoleFilter] = useState<'ALL' | NotificationRecipientRole>('ALL');

  const toggleRole = (role: NotificationRecipientRole) => {
    setTargetRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const teacherDirectory = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return recipients.filter((r) => {
      if (r.role !== 'TEACHER') return false;
      if (selectedDeptId !== 'all' && r.departmentId !== selectedDeptId) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.email?.toLowerCase().includes(q) ?? false) ||
        (r.departmentName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [recipients, selectedDeptId, teacherSearch]);

  const matchedAudience = useMemo(() => {
    const explicitSet = selectedTeacherIds.length > 0 ? new Set(selectedTeacherIds) : null;
    return recipients.filter((r) => {
      if (!targetRoles.includes(r.role)) return false;
      if (r.role === 'SUPER_ADMIN') return true;
      if (selectedDeptId !== 'all' && r.departmentId !== selectedDeptId) return false;
      if (r.role === 'TEACHER' && explicitSet && !explicitSet.has(r.id)) return false;
      return true;
    });
  }, [recipients, targetRoles, selectedDeptId, selectedTeacherIds]);

  const filteredLogs = useMemo(() => {
    if (logRoleFilter === 'ALL') return logs;
    return logs.filter((l) => l.recipientRole === logRoleFilter);
  }, [logs, logRoleFilter]);

  const summaryStats = useMemo(() => {
    const sent = logs.filter((l) => l.deliveryStatus === 'sent').length;
    const queued = logs.filter((l) => l.deliveryStatus === 'queued_no_smtp').length;
    const failed = logs.filter((l) => l.deliveryStatus === 'failed').length;
    const withEmail = recipients.filter((r) => Boolean(r.email)).length;
    return { sent, queued, failed, withEmail };
  }, [logs, recipients]);

  const handleToggleTeacher = (id: string) => {
    setSelectedTeacherIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendFeedback(null);
    if (targetRoles.length === 0) {
      setSendFeedback({
        type: 'err',
        text: 'Select at least one recipient group (Super Admin, Dept Admins, or Teachers).',
      });
      return;
    }

    setIsSending(true);
    const res = await onSendNotification({
      targetRoles,
      departmentId: selectedDeptId === 'all' ? undefined : selectedDeptId,
      teacherIds:
        targetRoles.includes('TEACHER') && selectedTeacherIds.length > 0
          ? selectedTeacherIds
          : undefined,
      subject: subject.trim(),
      message: message.trim(),
    });
    setIsSending(false);

    if (!res.ok) {
      setSendFeedback({
        type: 'err',
        text: res.error || 'Could not send email notification.',
      });
      return;
    }

    const total = (res.sentCount ?? 0) + (res.queuedCount ?? 0) + (res.failedCount ?? 0);
    setSendFeedback({
      type: 'ok',
      text: smtpStatus.configured
        ? `Processed ${total} notification(s): ${res.sentCount ?? 0} sent via SMTP, ${res.queuedCount ?? 0} logged to outbox, ${res.failedCount ?? 0} failed.`
        : `Recorded ${total} notification(s) in the persistent Email Outbox. Automated alerts also trigger on timetable generation, absences, substitutes, and backup restores.`,
    });
    setSubject('');
    setMessage('');
  };

  return (
    <div className="space-y-6">
      {/* Header & Server Delivery Status Banner */}
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="text-[#0F294A]">Email Notification Center</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className={smtpStatus.configured ? 'text-emerald-700' : 'text-[#1D4ED8]'}>
                {smtpStatus.configured
                  ? `SMTP Active (${smtpStatus.fromAddress || 'Mailer'})`
                  : 'Local Outbox Mode (Notifications logged cleanly in browser storage)'}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
              Alerts for Super Admin, Department Admins &amp; Teachers
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Send targeted academic notices and inspect automated alerts fired on timetable generation, teacher absences, substitute assignments, intake registrations, and system restores.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex min-h-[42px] items-center gap-2 self-start rounded-xl border border-slate-300 bg-[#F8FAFC] px-4 py-2 text-xs font-extrabold text-[#0F294A] hover:bg-slate-100 disabled:opacity-60 cursor-pointer shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh Log
          </button>
        </div>

        {/* Metrics Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-slate-200 pt-4">
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="text-xs font-semibold text-slate-500">Reachable Emails</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#0F294A] tabular-nums">
              {summaryStats.withEmail} / {recipients.length}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="text-xs font-semibold text-slate-500">Sent via SMTP</p>
            <p className="mt-1 font-display text-xl font-extrabold text-emerald-700 tabular-nums">
              {summaryStats.sent}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="text-xs font-semibold text-slate-500">Logged in Outbox</p>
            <p className="mt-1 font-display text-xl font-extrabold text-[#1D4ED8] tabular-nums">
              {summaryStats.queued}
            </p>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] p-3.5">
            <p className="text-xs font-semibold text-slate-500">Failed Attempts</p>
            <p className="mt-1 font-display text-xl font-extrabold text-rose-600 tabular-nums">
              {summaryStats.failed}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Composer Column */}
        <section className="lg:col-span-5 rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <h3 className="font-display text-base font-extrabold text-[#0F294A]">
                Compose Notification
              </h3>
            </div>
            <span className="text-xs font-bold text-[#1D4ED8] tabular-nums">
              {matchedAudience.length} recipient(s)
            </span>
          </div>

          <form onSubmit={handleSend} className="space-y-4">
            {/* Target Roles */}
            <div>
              <p className="text-xs font-bold text-[#0F294A] mb-2">
                1. Recipient Roles
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER'] as NotificationRecipientRole[]).map(
                  (role) => {
                    const active = targetRoles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleRole(role)}
                        className={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0F294A] bg-[#0F294A] text-white'
                            : 'border-slate-300 bg-[#F8FAFC] text-slate-700 hover:border-[#1D4ED8]'
                        }`}
                      >
                        {ROLE_LABELS[role]}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            {/* Department Filter */}
            <div>
              <label
                htmlFor="notif-dept-scope"
                className="block text-xs font-bold text-[#0F294A] mb-1.5"
              >
                2. Department Scope
              </label>
              <select
                id="notif-dept-scope"
                value={selectedDeptId}
                onChange={(e) => {
                  setSelectedDeptId(e.target.value);
                  setSelectedTeacherIds([]);
                }}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="all">
                  {isSuperAdmin ? 'All University Departments' : 'All My Assigned Departments'}
                </option>
                {authorizedDepts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Optional Individual Teacher Selection */}
            {targetRoles.includes('TEACHER') && (
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F294A]">
                    Filter Specific Teachers (Optional)
                  </span>
                  {selectedTeacherIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedTeacherIds([])}
                      className="text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Clear ({selectedTeacherIds.length})
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  placeholder="Search teacher name or email..."
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {teacherDirectory.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-slate-500">
                      No matching teachers in this scope.
                    </p>
                  ) : (
                    teacherDirectory.map((t) => {
                      const checked = selectedTeacherIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleTeacher(t.id)}
                              className="h-3.5 w-3.5 rounded accent-[#0F294A]"
                            />
                            <span className="truncate font-semibold text-[#0F294A]">
                              {t.name}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-500">
                            {t.email || 'No email'}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Leave all unchecked to notify every teacher in the selected department scope.
                </p>
              </div>
            )}

            {/* Quick Templates */}
            <div>
              <p className="text-xs font-bold text-[#0F294A] mb-1.5">
                Quick Templates
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setSubject(tpl.subject);
                      setMessage(tpl.message);
                    }}
                    className="rounded-lg border border-slate-300 bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-bold text-[#0F294A] hover:border-[#1D4ED8] hover:text-[#1D4ED8] cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Subject & Message */}
            <div>
              <label
                htmlFor="notif-subject"
                className="block text-xs font-bold text-[#0F294A] mb-1"
              >
                Email Subject
              </label>
              <input
                id="notif-subject"
                type="text"
                required
                minLength={3}
                maxLength={140}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Updated Fall 2026 Timetable Notice"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="notif-message"
                className="block text-xs font-bold text-[#0F294A] mb-1"
              >
                Message Body
              </label>
              <textarea
                id="notif-message"
                rows={4}
                required
                minLength={5}
                maxLength={4000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write the announcement or alert message..."
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            {sendFeedback && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                  sendFeedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {sendFeedback.type === 'ok' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
                )}
                <span>{sendFeedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSending || matchedAudience.length === 0}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-55 cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {isSending
                ? 'Dispatching Notifications...'
                : `Send Email Alert (${matchedAudience.length})`}
            </button>
          </form>
        </section>

        {/* Delivery Log Column */}
        <section className="lg:col-span-7 rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E3F72] bg-[#0F294A] px-5 py-4">
            <div>
              <h3 className="font-display text-base font-extrabold text-white">
                Email Delivery &amp; Outbox Log ({filteredLogs.length})
              </h3>
              <p className="text-xs font-medium text-slate-300">
                Real-time history of automated system alerts and manual dispatches
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <select
                aria-label="Filter log by recipient role"
                value={logRoleFilter}
                onChange={(e) =>
                  setLogRoleFilter(e.target.value as 'ALL' | NotificationRecipientRole)
                }
                className="min-h-[36px] rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-bold text-white focus:outline-none"
              >
                <option value="ALL" className="text-[#0F172A]">All Roles</option>
                <option value="SUPER_ADMIN" className="text-[#0F172A]">Super Admin</option>
                <option value="DEPARTMENT_ADMIN" className="text-[#0F172A]">Dept Admins</option>
                <option value="TEACHER" className="text-[#0F172A]">Teachers</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-200 max-h-[680px] overflow-y-auto">
            {filteredLogs.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Users className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
                <p className="font-display text-sm font-extrabold text-[#0F294A]">
                  No email notifications logged yet
                </p>
                <p className="text-xs text-slate-500">
                  Compose an email alert on the left or trigger an academic update such as timetable generation or substitute assignment.
                </p>
              </div>
            ) : (
              filteredLogs.map((log) => (
                <article key={log.id} className="p-4 sm:px-5 hover:bg-[#F8FAFC] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#0F294A]">{log.recipientName}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-semibold text-[#1D4ED8]">
                        {ROLE_LABELS[log.recipientRole]}
                      </span>
                      {log.recipientEmail ? (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {log.recipientEmail}
                          </span>
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-[11px] text-amber-700 font-semibold">
                            No email on profile
                          </span>
                        </>
                      )}
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${
                        log.deliveryStatus === 'sent'
                          ? 'text-emerald-700'
                          : log.deliveryStatus === 'failed'
                          ? 'text-rose-600'
                          : 'text-[#1D4ED8]'
                      }`}
                    >
                      {log.deliveryStatus === 'sent' ? (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Sent (SMTP)
                        </>
                      ) : log.deliveryStatus === 'failed' ? (
                        <>
                          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Failed
                        </>
                      ) : (
                        <>
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          Outbox Logged
                        </>
                      )}
                    </span>
                  </div>

                  <p className="text-sm font-extrabold text-[#0F294A]">{log.subject}</p>
                  <p className="text-xs leading-relaxed text-slate-600">{log.message}</p>

                  {log.errorMessage && (
                    <p className="text-[11px] font-semibold text-rose-600">
                      Error: {log.errorMessage}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                    <span>
                      Event: <strong className="font-mono">{log.eventType}</strong>
                      {log.actorName ? ` · Triggered by ${log.actorName}` : ''}
                    </span>
                    <span className="tabular-nums">
                      {new Date(log.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
