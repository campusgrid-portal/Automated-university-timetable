import React, { useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  Check,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
  type AdminAccountSummary,
  type AuditLogEntry,
  type Department,
  type DepartmentAdminPermissions,
} from '../types/timetable';

interface AdminManagementTabProps {
  departments: Department[];
  adminUsers: AdminAccountSummary[];
  auditLogs: AuditLogEntry[];
  onCreateAdminUser: (payload: {
    fullName: string;
    email: string;
    password: string;
    assignedDepartmentIds: string[];
    permissions: DepartmentAdminPermissions;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateAdminUser: (
    id: string,
    payload: {
      fullName?: string;
      email?: string;
      assignedDepartmentIds?: string[];
      permissions?: Partial<DepartmentAdminPermissions>;
      isActive?: boolean;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onResetAdminPassword: (
    id: string,
    newPassword?: string,
    autoGenerate?: boolean
  ) => Promise<{ ok: boolean; password?: string; passwordVersion?: number; error?: string }>;
  onOpenAddDepartment?: () => void;
}

const PERMISSION_LABELS: Array<{ key: keyof DepartmentAdminPermissions; label: string }> = [
  { key: 'manageTeachers', label: 'Manage Dept Teachers' },
  { key: 'manageSubjects', label: 'Manage Dept Subjects & Cohorts' },
  { key: 'manageRooms', label: 'Manage Dept Classrooms & Labs' },
  { key: 'generateTimetable', label: 'Generate Dept Timetable' },
  { key: 'rescheduleTimetable', label: 'Reschedule / Move Classes' },
  { key: 'manageSubstitutes', label: 'Absent & Substitute Management' },
  { key: 'viewReports', label: 'Export Dept Reports & CSV' },
];

export const AdminManagementTab: React.FC<AdminManagementTabProps> = ({
  departments,
  adminUsers,
  auditLogs,
  onCreateAdminUser,
  onUpdateAdminUser,
  onResetAdminPassword,
  onOpenAddDepartment,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [banner, setBanner] = useState<string | null>(null);

  // Create/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminAccountSummary | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<DepartmentAdminPermissions>({
    ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<AdminAccountSummary | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSaving, setResetSaving] = useState(false);

  // Activity Drawer state
  const [activityTarget, setActivityTarget] = useState<AdminAccountSummary | null>(null);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const filteredAdmins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return adminUsers.filter((u) => {
      if (deptFilter !== 'all') {
        if (u.role === 'SUPER_ADMIN') return false;
        if (!u.assignedDepartmentIds.includes(deptFilter)) return false;
      }
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [adminUsers, searchQuery, deptFilter]);

  const targetLogs = useMemo(() => {
    if (!activityTarget) return [];
    return auditLogs.filter((l) => l.actorId === activityTarget.id).slice(0, 30);
  }, [activityTarget, auditLogs]);

  const openCreateModal = () => {
    setEditingAdmin(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setSelectedDeptIds(departments[0] ? [departments[0].id] : []);
    setPermissions({ ...DEFAULT_DEPARTMENT_ADMIN_PERMISSIONS });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (admin: AdminAccountSummary) => {
    setEditingAdmin(admin);
    setFullName(admin.fullName);
    setEmail(admin.email);
    setPassword('');
    setSelectedDeptIds([...admin.assignedDepartmentIds]);
    setPermissions({ ...admin.permissions });
    setFormError(null);
    setModalOpen(true);
  };

  const toggleDeptSelection = (deptId: string) => {
    setSelectedDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId]
    );
  };

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!editingAdmin && selectedDeptIds.length === 0) {
      setFormError('Assign at least one department to this administrator.');
      return;
    }

    setSaving(true);
    if (!editingAdmin) {
      const res = await onCreateAdminUser({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        assignedDepartmentIds: selectedDeptIds,
        permissions,
      });
      setSaving(false);
      if (!res.ok) {
        setFormError(res.error || 'Could not create department administrator.');
        return;
      }
      setBanner(`Created administrator account for ${fullName.trim()} (${email.trim()}).`);
      setModalOpen(false);
    } else {
      const payload =
        editingAdmin.role === 'SUPER_ADMIN'
          ? { fullName: fullName.trim(), email: email.trim().toLowerCase() }
          : {
              fullName: fullName.trim(),
              email: email.trim().toLowerCase(),
              assignedDepartmentIds: selectedDeptIds,
              permissions,
            };
      const res = await onUpdateAdminUser(editingAdmin.id, payload);
      setSaving(false);
      if (!res.ok) {
        setFormError(res.error || 'Could not update administrator.');
        return;
      }
      setBanner(`Updated administrator permissions and profile for ${fullName.trim()}.`);
      setModalOpen(false);
    }
    window.setTimeout(() => setBanner(null), 5000);
  };

  const handleToggleActive = async (admin: AdminAccountSummary) => {
    const res = await onUpdateAdminUser(admin.id, { isActive: !admin.isActive });
    if (res.ok) {
      setBanner(
        `${admin.fullName} is now ${!admin.isActive ? 'Active' : 'Deactivated'}.`
      );
      window.setTimeout(() => setBanner(null), 4000);
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent, autoGenerate = false) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    if (!autoGenerate && resetPw.length < 4) {
      setResetError('New password must be at least 4 characters.');
      return;
    }
    setResetSaving(true);
    const res = await onResetAdminPassword(
      resetTarget.id,
      autoGenerate ? undefined : resetPw,
      autoGenerate
    );
    setResetSaving(false);
    if (!res.ok) {
      setResetError(res.error || 'Failed to reset password.');
      return;
    }
    const generatedInfo = res.password
      ? ` New password (v${res.passwordVersion || 2}): ${res.password}`
      : '';
    setBanner(`Password updated securely for ${resetTarget.fullName}.${generatedInfo}`);
    setResetTarget(null);
    setResetPw('');
    window.setTimeout(() => setBanner(null), 9000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0F294A]">
            Department Administrators &amp; Access Control
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Create individual administrator accounts, assign departments, configure granular permissions, and deactivate or reset credentials securely.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onOpenAddDepartment && (
            <button
              type="button"
              onClick={onOpenAddDepartment}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-extrabold text-[#0F294A] shadow-xs hover:border-[#1D4ED8] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Building2 className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              Add Department
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white shadow-sm hover:bg-[#1D4ED8] whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Department Admin
          </button>
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900"
        >
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{banner}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Search & Department Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#CBD5E1] bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search administrator name or email..."
            className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="all">All Roles &amp; Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.code})
            </option>
          ))}
        </select>
      </div>

      {/* Admins Table */}
      <div className="rounded-2xl border border-[#CBD5E1] bg-white shadow-md shadow-slate-900/5 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#1E3F72] bg-[#0F294A] text-xs font-extrabold text-white">
                <th className="px-3.5 py-3">Administrator</th>
                <th className="px-3 py-3">Role</th>
                <th className="px-3 py-3">Assigned Depts</th>
                <th className="px-3 py-3">Permissions</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredAdmins.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs font-medium text-slate-500">
                    No administrator accounts match the current search or department filter.
                  </td>
                </tr>
              ) : (
                filteredAdmins.map((admin) => {
                  const isSuper = admin.role === 'SUPER_ADMIN';
                  const enabledPermCount = Object.values(admin.permissions).filter(Boolean).length;
                  return (
                    <tr key={admin.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="px-3.5 py-3 max-w-[200px]">
                        <div className="font-bold text-[#0F294A] truncate">{admin.fullName}</div>
                        <div className="font-mono text-[11px] text-slate-500 truncate">{admin.email}</div>
                      </td>
                      <td className="px-3 py-3 text-[11px] font-extrabold whitespace-nowrap">
                        {isSuper ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#0F294A] px-2 py-1 text-amber-300">
                            <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
                            SUPER_ADMIN
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[#1D4ED8]">
                            DEPT_ADMIN
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs font-bold text-[#0F294A]">
                        {isSuper
                          ? 'All Departments'
                          : admin.assignedDepartmentIds
                              .map((id) => deptMap.get(id)?.code || id)
                              .join(', ') || 'None'}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {isSuper ? 'Full Authority' : `${enabledPermCount}/7 enabled`}
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-extrabold ${
                            admin.isActive
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border border-rose-200 bg-rose-50 text-rose-700'
                          }`}
                        >
                          {admin.isActive ? 'Active' : 'Deactivated'}
                        </span>
                        {admin.generatedPassword && (
                          <div className="mt-1 font-mono text-[10px] font-bold text-slate-600 select-all">
                            PW: {admin.generatedPassword}{' '}
                            <span className="text-slate-400">v{admin.passwordVersion || 1}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1 min-w-[140px]">
                          <button
                            type="button"
                            onClick={() => setActivityTarget(admin)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100 hover:text-[#0F294A] cursor-pointer whitespace-nowrap"
                            title="View administrator activity logs"
                          >
                            <Activity className="h-3 w-3" aria-hidden="true" />
                            Logs
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(admin)}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(admin);
                              setResetPw('');
                              setResetError(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-bold text-[#B45309] hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                            title="Reset password"
                          >
                            <KeyRound className="h-3 w-3" aria-hidden="true" />
                            Reset PW
                          </button>
                          {!isSuper && (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(admin)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                                admin.isActive
                                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              {admin.isActive ? (
                                <>
                                  <UserX className="h-3 w-3" aria-hidden="true" />
                                  Deactivate
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3 w-3" aria-hidden="true" />
                                  Activate
                                </>
                              )}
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
      </div>

      {/* Create / Edit Administrator Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-[#0F294A]">
                {editingAdmin ? `Edit ${editingAdmin.fullName}` : 'Create Department Administrator'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAdmin} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Prof. Salman Raza"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Individual Admin Login Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. cs.coordinator@campusgrid.edu"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              {!editingAdmin && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Initial Individual Password (min 4 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Unique password for this administrator"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              )}

              {editingAdmin?.role !== 'SUPER_ADMIN' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Authorized Departments (select 1 or more)
                    </label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {departments.map((d) => {
                        const checked = selectedDeptIds.includes(d.id);
                        return (
                          <label
                            key={d.id}
                            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                              checked
                                ? 'border-[#1D4ED8] bg-blue-50 text-[#0F294A]'
                                : 'border-slate-200 bg-[#F8FAFC] text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDeptSelection(d.id)}
                              className="h-4 w-4 accent-[#0F294A]"
                            />
                            <span>
                              {d.name} ({d.code})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Department Permissions
                    </label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {PERMISSION_LABELS.map((item) => (
                        <label
                          key={item.key}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F294A] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={permissions[item.key]}
                            onChange={(e) =>
                              setPermissions((prev) => ({
                                ...prev,
                                [item.key]: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 accent-[#0F294A]"
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {formError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-sm font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingAdmin ? 'Save Changes' : 'Create Admin Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Administrator Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                <h2 className="font-display text-base font-extrabold text-[#0F294A]">
                  Reset Admin Password
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Setting new hashed credential for <strong>{resetTarget.fullName}</strong> ({resetTarget.email}).
            </p>
            <form onSubmit={(e) => void handleConfirmResetPassword(e, false)} className="mt-4 space-y-3">
              <input
                type="password"
                minLength={4}
                value={resetPw}
                onChange={(e) => setResetPw(e.target.value)}
                placeholder="New password (min 4 chars) or auto-generate"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
              {resetError && <p className="text-xs font-bold text-rose-600">{resetError}</p>}
              <button
                type="button"
                disabled={resetSaving}
                onClick={(e) => void handleConfirmResetPassword(e, true)}
                className="w-full rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-extrabold text-amber-900 hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
              >
                Auto-Generate &amp; Reset Password (v{(resetTarget.passwordVersion || 1) + 1})
              </button>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetSaving || resetPw.length < 4}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                >
                  {resetSaving ? 'Updating...' : 'Save Custom Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Administrator Activity Modal */}
      {activityTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#0F294A]">
                  Activity Log — {activityTarget.fullName}
                </h2>
                <p className="font-mono text-xs text-slate-500">{activityTarget.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setActivityTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 divide-y divide-slate-200">
              {targetLogs.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No recorded actions by this administrator yet.
                </p>
              ) : (
                targetLogs.map((log) => (
                  <div key={log.id} className="py-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-extrabold text-[#1D4ED8]">{log.action}</span>
                      <span className="text-slate-500 tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[#0F294A]">{log.details}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
