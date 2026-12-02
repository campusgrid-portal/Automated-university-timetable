import React, { useMemo, useState } from 'react';
import { Megaphone, Pin, Plus, Trash2, X } from 'lucide-react';
import type {
  AppState,
  AuthSession,
  NoticeAudience,
  NoticeCategory,
} from '../types/timetable';

interface NoticeBoardTabProps {
  state: AppState;
  session: AuthSession;
  onCreateNotice?: (input: {
    title: string;
    body: string;
    category: NoticeCategory;
    audience: NoticeAudience;
    departmentId?: string | null;
    isPinned?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteNotice?: (noticeId: string) => Promise<{ ok: boolean; error?: string }>;
}

export const NoticeBoardTab: React.FC<NoticeBoardTabProps> = ({
  state,
  session,
  onCreateNotice,
  onDeleteNotice,
}) => {
  const { departments } = state;
  const notices = state.notices ?? [];
  const isAdmin = session.role === 'admin';
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const [categoryFilter, setCategoryFilter] = useState<'All' | NoticeCategory>('All');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<NoticeCategory>('General');
  const [audience, setAudience] = useState<NoticeAudience>('All');
  const [deptId, setDeptId] = useState<string>('');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleNotices = useMemo(() => {
    return notices.filter((n) => {
      if (categoryFilter !== 'All' && n.category !== categoryFilter) return false;
      if (session.role === 'student' && n.audience === 'Teachers') return false;
      if (session.role === 'teacher' && n.audience === 'Students') return false;
      return true;
    });
  }, [notices, categoryFilter, session.role]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateNotice) return;
    setError(null);
    setSaving(true);
    const res = await onCreateNotice({
      title,
      body,
      category,
      audience,
      departmentId: deptId || null,
      isPinned,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Could not publish notice.');
      return;
    }
    setTitle('');
    setBody('');
    setIsPinned(false);
    setShowCreateModal(false);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-md shadow-slate-900/5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#1D4ED8]">
              <Megaphone className="h-4 w-4" aria-hidden="true" />
              <span>University &amp; Departmental Circulars</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-[#0F294A]">
              Campus Notice Board
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Official announcements across academic calendars, merit lists, fee deadlines, and exam circulars.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | NoticeCategory)}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-[#0F294A]"
            >
              <option value="All">All Categories</option>
              <option value="General">General</option>
              <option value="Academic">Academic</option>
              <option value="Exam">Exam</option>
              <option value="Fee">Fee</option>
              <option value="Admission">Admission</option>
            </select>

            {isAdmin && onCreateNotice && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Post Notice
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {visibleNotices.length === 0 ? (
          <div className="md:col-span-2 rounded-2xl border border-[#CBD5E1] bg-white p-10 text-center text-sm font-medium text-slate-500">
            No notices in this category.
          </div>
        ) : (
          visibleNotices.map((notice) => (
            <article
              key={notice.id}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-sm flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#1D4ED8]">
                    {notice.isPinned && (
                      <Pin className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                    )}
                    <span>{notice.category}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-600">{notice.audience}</span>
                    {notice.departmentId && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">
                          {deptMap.get(notice.departmentId)?.code || notice.departmentId}
                        </span>
                      </>
                    )}
                  </div>

                  {isAdmin && onDeleteNotice && (
                    <button
                      type="button"
                      onClick={() => onDeleteNotice(notice.id)}
                      className="rounded-lg p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      aria-label={`Delete ${notice.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <h3 className="mt-2 font-display text-base font-extrabold text-[#0F294A]">
                  {notice.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{notice.body}</p>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                <span>Posted by {notice.postedBy}</span>
                <span className="tabular-nums">
                  {new Date(notice.createdAt).toLocaleDateString()}
                </span>
              </div>
            </article>
          ))
        )}
      </div>

      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-extrabold text-[#0F294A]">
                Post University Notice
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">Notice Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Semester Enrollment & Registration Deadline"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm font-semibold"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as NoticeCategory)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold"
                  >
                    <option value="General">General</option>
                    <option value="Academic">Academic</option>
                    <option value="Exam">Exam</option>
                    <option value="Fee">Fee</option>
                    <option value="Admission">Admission</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Audience</label>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as NoticeAudience)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold"
                  >
                    <option value="All">Everyone</option>
                    <option value="Students">Students</option>
                    <option value="Teachers">Teachers</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F294A] mb-1">Department</label>
                  <select
                    value={deptId}
                    onChange={(e) => setDeptId(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold"
                  >
                    <option value="">All Departments</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0F294A] mb-1">Announcement *</label>
                <textarea
                  rows={4}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-[#0F294A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0F294A]"
                />
                Pin notice to top of board
              </label>

              {error && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#0F294A] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                >
                  {saving ? 'Publishing...' : 'Publish Notice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
