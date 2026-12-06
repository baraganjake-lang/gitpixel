import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  History,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest, formatRelativeTime } from '../lib/api';
import type { AdminLogEntry, GlobalAnnouncement, RepoSummary, User } from '../types';

interface AdminUserRow {
  id: number;
  username: string;
  display_name: string;
  email?: string | null;
  headline: string;
  avatar_url?: string;
  is_admin: boolean | number;
  is_root_admin?: boolean;
  is_banned: boolean | number;
  repos_count: number;
  created_at: string;
}

interface AdminChangelogRow {
  id: number;
  version: string;
  title: string;
  summary: string;
  author_username: string;
  created_at: string;
}

interface AdminOverviewResponse {
  stats: {
    totalUsers: number;
    totalAdmins: number;
    totalRepos: number;
    activeAnnouncements: number;
    totalFiles: number;
    totalCommits: number;
  };
  users: AdminUserRow[];
  announcements: GlobalAnnouncement[];
  repositories: RepoSummary[];
  changelogs: AdminChangelogRow[];
  adminLogs: AdminLogEntry[];
}

interface AdminPanelPageProps {
  currentUser: User;
  onNavigate: (path: string) => void;
  onAnnouncementsChanged: () => void;
}

export const AdminPanelPage: React.FC<AdminPanelPageProps> = ({
  currentUser,
  onNavigate,
  onAnnouncementsChanged,
}) => {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [tab, setTab] = useState<'users' | 'announcements' | 'repos' | 'changelogs' | 'logs'>(
    'users'
  );

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [repoSearch, setRepoSearch] = useState('');
  const [confirmDeleteRepoId, setConfirmDeleteRepoId] = useState<number | null>(null);

  // New announcement form
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning' | 'alert' | 'success'>('info');
  const [annBusy, setAnnBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const res = await apiRequest<AdminOverviewResponse>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin panel.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const showNotice = (text: string) => {
    setStatusMsg(text);
    setTimeout(() => setStatusMsg(''), 3500);
  };

  const handleToggleAdmin = async (u: AdminUserRow) => {
    setError('');
    try {
      const nextAdmin = !Boolean(u.is_admin);
      await apiRequest(`/api/admin/users/${u.id}/admin`, {
        method: 'PATCH',
        body: JSON.stringify({ is_admin: nextAdmin }),
      });
      showNotice(
        nextAdmin
          ? `Granted admin access to @${u.username}.`
          : `Revoked admin access from @${u.username}.`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update admin permissions.');
    }
  };

  const handleToggleBan = async (u: AdminUserRow) => {
    setError('');
    try {
      const nextBan = !Boolean(u.is_banned);
      await apiRequest(`/api/admin/users/${u.id}/ban`, {
        method: 'PATCH',
        body: JSON.stringify({ is_banned: nextBan }),
      });
      showNotice(nextBan ? `Suspended @${u.username}.` : `Unsuspended @${u.username}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user status.');
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) return;
    setError('');
    setAnnBusy(true);
    try {
      await apiRequest('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle.trim(),
          message: annMessage.trim(),
          severity: annSeverity,
        }),
      });
      setAnnTitle('');
      setAnnMessage('');
      setAnnSeverity('info');
      showNotice('Announcement posted successfully.');
      onAnnouncementsChanged();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post announcement.');
    } finally {
      setAnnBusy(false);
    }
  };

  const handleToggleAnnouncement = async (ann: GlobalAnnouncement) => {
    setError('');
    try {
      await apiRequest(`/api/admin/announcements/${ann.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !Boolean(ann.is_active) }),
      });
      onAnnouncementsChanged();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update announcement.');
    }
  };

  const handleDeleteAnnouncement = async (id: number) => {
    setError('');
    try {
      await apiRequest(`/api/admin/announcements/${id}`, { method: 'DELETE' });
      showNotice('Announcement deleted.');
      onAnnouncementsChanged();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete announcement.');
    }
  };

  const handleToggleFeatured = async (repo: RepoSummary) => {
    setError('');
    try {
      const next = !Boolean(repo.is_featured);
      await apiRequest(`/api/admin/repos/${repo.id}/feature`, {
        method: 'PATCH',
        body: JSON.stringify({ is_featured: next }),
      });
      showNotice(
        next
          ? `Featured ${repo.owner_username}/${repo.name} on Discover.`
          : `Removed ${repo.owner_username}/${repo.name} from featured.`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update featured state.');
    }
  };

  const handleToggleRepoVisibility = async (repo: RepoSummary) => {
    setError('');
    try {
      const nextVis = repo.visibility === 'public' ? 'private' : 'public';
      await apiRequest(`/api/admin/repos/${repo.id}/visibility`, {
        method: 'PATCH',
        body: JSON.stringify({ visibility: nextVis }),
      });
      showNotice(`Updated ${repo.owner_username}/${repo.name} visibility to ${nextVis}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update visibility.');
    }
  };

  const handleDeleteRepo = async (repo: RepoSummary) => {
    setError('');
    try {
      await apiRequest(`/api/admin/repos/${repo.id}`, { method: 'DELETE' });
      setConfirmDeleteRepoId(null);
      showNotice(`Deleted repository ${repo.owner_username}/${repo.name}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete repository.');
    }
  };

  const handleDeleteChangelog = async (id: number) => {
    setError('');
    try {
      await apiRequest(`/api/admin/changelogs/${id}`, { method: 'DELETE' });
      showNotice('Changelog entry removed.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete changelog.');
    }
  };

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.display_name.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
    );
  }, [data, userSearch]);

  const filteredRepos = useMemo(() => {
    if (!data) return [];
    const q = repoSearch.trim().toLowerCase();
    if (!q) return data.repositories;
    return data.repositories.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.owner_username.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
    );
  }, [data, repoSearch]);

  if (!currentUser.is_admin) {
    return (
      <div className="max-w-[560px] mx-auto px-4 py-12">
        <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] p-6 text-center space-y-3">
          <ShieldAlert className="w-6 h-6 text-[#cf222e] dark:text-[#ff7b72] mx-auto" />
          <p className="text-sm font-semibold">Admin Panel Access Restricted</p>
          <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8]">
            Only root administrators (@meta, @serpent, @oath) or assigned admins can open this page.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="h-8 px-3 rounded bg-[#238636] text-white text-xs font-medium cursor-pointer"
          >
            Back to Discover
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1240px] mx-auto px-4 lg:px-6 py-6 space-y-5">
      {/* Header */}
      <div className="pb-4 border-b border-[#cfd5de] dark:border-[#2c303a] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0969da] dark:text-[#0ebeff]" />
            <h1 className="text-lg font-semibold tracking-tight">Admin Panel</h1>
            <span className="px-1.5 py-0.5 rounded bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff] font-mono text-[10px] font-bold uppercase">
              {currentUser.is_root_admin ? 'ROOT ADMIN' : 'ADMIN'}
            </span>
          </div>
          <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-0.5">
            Manage users, permissions, platform announcements, repositories, and activity logs.
          </p>
        </div>

        <button
          type="button"
          onClick={loadOverview}
          className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] hover:bg-[#e7eaef] dark:hover:bg-[#2c303a] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {statusMsg && (
        <div className="px-3 py-2 rounded border border-[#1a7f37]/40 bg-[#dafbe1]/40 dark:bg-[#238636]/15 text-xs text-[#1a7f37] dark:text-[#47cf73] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="px-3 py-2 rounded border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/15 text-xs text-[#cf222e] dark:text-[#ff7b72]">
          {error}
        </div>
      )}

      {/* Platform Stats */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Users', value: data.stats.totalUsers },
            { label: 'Admins', value: data.stats.totalAdmins },
            { label: 'Repositories', value: data.stats.totalRepos },
            { label: 'Announcements', value: data.stats.activeAnnouncements },
            { label: 'Files', value: data.stats.totalFiles },
            { label: 'Commits', value: data.stats.totalCommits },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-3"
            >
              <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                {stat.label}
              </p>
              <p className="text-lg font-mono font-bold tabular-nums mt-0.5">{stat.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#cfd5de] dark:border-[#2c303a] text-xs font-medium">
        {[
          { id: 'users', label: `Users (${data?.users.length ?? 0})`, icon: Users },
          {
            id: 'announcements',
            label: `Announcements (${data?.announcements.length ?? 0})`,
            icon: Megaphone,
          },
          {
            id: 'repos',
            label: `Repositories (${data?.repositories.length ?? 0})`,
            icon: BookOpen,
          },
          {
            id: 'changelogs',
            label: `Changelogs (${data?.changelogs.length ?? 0})`,
            icon: History,
          },
          {
            id: 'logs',
            label: `Audit Logs (${data?.adminLogs.length ?? 0})`,
            icon: ClipboardList,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3 py-2 border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#47cf73] text-[#181a1f] dark:text-[#f0f2f5]'
                  : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading && !data ? (
        <div className="p-8 text-center text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8]">
          Loading admin panel...
        </div>
      ) : (
        data && (
          <>
            {/* USERS & ADMIN ACCESS TAB */}
            {tab === 'users' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search users by username or email..."
                      className="h-8 w-64 sm:w-80 pl-8 pr-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] text-xs font-mono"
                    />
                  </div>
                  <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                    Root accounts (@meta, @serpent, @oath) always have admin access.
                  </p>
                </div>

                <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
                  {filteredUsers.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                      No users found.
                    </div>
                  ) : (
                    filteredUsers.map((u) => {
                      const isRoot = Boolean(u.is_root_admin);
                      const isAdmin = Boolean(u.is_admin);
                      const isBanned = Boolean(u.is_banned);
                      const isSelf = u.id === currentUser.id;
                      return (
                        <div
                          key={u.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {u.avatar_url ? (
                              <img
                                src={u.avatar_url}
                                alt={u.username}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded object-cover border border-[#cfd5de] dark:border-[#2c303a] shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded bg-[#0969da]/15 text-[#0969da] dark:text-[#0ebeff] font-mono text-xs font-bold flex items-center justify-center shrink-0 uppercase">
                                {u.username.slice(0, 2)}
                              </div>
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => onNavigate(`/profile/${u.username}`)}
                                  className="text-xs font-semibold hover:text-[#0969da] dark:hover:text-[#0ebeff] cursor-pointer"
                                >
                                  {u.display_name}
                                </button>
                                <span className="text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                                  @{u.username}
                                </span>
                                {isRoot ? (
                                  <span className="px-1.5 py-0.5 rounded bg-[#8957e5]/15 text-[#8957e5] dark:text-[#bc8cff] font-mono text-[10px] font-bold">
                                    ROOT ADMIN
                                  </span>
                                ) : isAdmin ? (
                                  <span className="px-1.5 py-0.5 rounded bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff] font-mono text-[10px] font-bold">
                                    ADMIN
                                  </span>
                                ) : null}
                                {isBanned && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#f85149]/15 text-[#cf222e] dark:text-[#ff7b72] font-mono text-[10px] font-bold">
                                    SUSPENDED
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                                {u.email && <span>{u.email}</span>}
                                <span>{u.repos_count} repos</span>
                                <span>joined {formatRelativeTime(u.created_at)}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            <button
                              type="button"
                              disabled={isRoot || isSelf}
                              onClick={() => handleToggleAdmin(u)}
                              title={
                                isRoot
                                  ? 'Root admins cannot be modified'
                                  : isSelf
                                    ? 'Cannot modify your own admin access'
                                    : isAdmin
                                      ? 'Revoke admin access'
                                      : 'Grant admin access'
                              }
                              className={`h-7 px-2.5 rounded border text-xs font-medium flex items-center gap-1.5 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed ${
                                isAdmin
                                  ? 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a]'
                                  : 'border-[#0969da] dark:border-[#0ebeff] text-[#0969da] dark:text-[#0ebeff]'
                              }`}
                            >
                              {isAdmin ? (
                                <>
                                  <ShieldOff className="w-3.5 h-3.5" />
                                  <span>Revoke Admin</span>
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Give Admin</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isRoot || isSelf}
                              onClick={() => handleToggleBan(u)}
                              className={`h-7 px-2.5 rounded border text-xs font-medium flex items-center gap-1.5 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed ${
                                isBanned
                                  ? 'border-[#1a7f37] text-[#1a7f37] dark:text-[#47cf73]'
                                  : 'border-[#cf222e]/40 text-[#cf222e] dark:text-[#ff7b72]'
                              }`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{isBanned ? 'Unsuspend' : 'Suspend'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* GLOBAL ANNOUNCEMENTS TAB */}
            {tab === 'announcements' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={handleCreateAnnouncement}
                  className="lg:col-span-5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 pb-2 border-b border-[#cfd5de] dark:border-[#2c303a]">
                    <Megaphone className="w-4 h-4 text-[#0969da] dark:text-[#0ebeff]" />
                    <h2 className="text-xs font-semibold">New Announcement</h2>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">Title</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder="Maintenance notice, platform update..."
                      className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">Severity</label>
                    <select
                      value={annSeverity}
                      onChange={(e) => setAnnSeverity(e.target.value as typeof annSeverity)}
                      className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono"
                    >
                      <option value="info">info (blue)</option>
                      <option value="success">success (green)</option>
                      <option value="warning">warning (yellow)</option>
                      <option value="alert">alert (red)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1">Message</label>
                    <textarea
                      required
                      rows={4}
                      maxLength={600}
                      value={annMessage}
                      onChange={(e) => setAnnMessage(e.target.value)}
                      placeholder="Announcement banner text..."
                      className="w-full p-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={annBusy}
                    className="w-full h-8 px-3 rounded bg-[#238636] hover:bg-[#2ea043] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{annBusy ? 'Posting...' : 'Post Announcement'}</span>
                  </button>
                </form>

                <div className="lg:col-span-7 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
                  <div className="px-4 py-2.5 bg-[#f8f9fb] dark:bg-[#18191e] text-xs font-semibold">
                    Announcements ({data.announcements.length})
                  </div>
                  {data.announcements.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                      No announcements posted yet.
                    </div>
                  ) : (
                    data.announcements.map((ann) => (
                      <div key={ann.id} className="p-4 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-[#e8ebf0] dark:bg-[#2c303a] font-mono text-[10px] font-bold uppercase">
                              {ann.severity}
                            </span>
                            <span className="text-xs font-semibold">{ann.title}</span>
                            <span
                              className={`text-[10px] font-mono font-semibold ${
                                ann.is_active
                                  ? 'text-[#1a7f37] dark:text-[#47cf73]'
                                  : 'text-[#5c6370] dark:text-[#9b9ea8]'
                              }`}
                            >
                              {ann.is_active ? 'ACTIVE' : 'INACTIVE'}
                            </span>
                          </div>
                          <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] leading-relaxed">
                            {ann.message}
                          </p>
                          <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                            by @{ann.created_by} · {formatRelativeTime(ann.created_at)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleAnnouncement(ann)}
                            className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-xs font-medium cursor-pointer"
                          >
                            {ann.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAnnouncement(ann.id)}
                            title="Delete announcement"
                            className="h-7 w-7 rounded border border-[#cfd5de] dark:border-[#2c303a] text-[#cf222e] dark:text-[#ff7b72] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* REPOSITORIES TAB */}
            {tab === 'repos' && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                    placeholder="Search repositories by owner, name, or description..."
                    className="h-8 w-64 sm:w-80 pl-8 pr-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] text-xs font-mono"
                  />
                </div>

                <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
                  {filteredRepos.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                      No repositories found.
                    </div>
                  ) : (
                    filteredRepos.map((repo) => {
                      const featured = Boolean(repo.is_featured);
                      return (
                        <div
                          key={repo.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate(`/repo/${repo.owner_username}/${repo.name}`)
                                }
                                className="text-xs font-mono font-bold text-[#0969da] dark:text-[#0ebeff] hover:underline cursor-pointer"
                              >
                                {repo.owner_username}/{repo.name}
                              </button>
                              <span className="px-1.5 py-0.5 rounded bg-[#e8ebf0] dark:bg-[#2c303a] font-mono text-[10px]">
                                {repo.visibility}
                              </span>
                              {featured && (
                                <span className="px-1.5 py-0.5 rounded bg-[#eab308]/20 text-[#9a6700] dark:text-[#eab308] font-mono text-[10px] font-bold">
                                  FEATURED
                                </span>
                              )}
                            </div>
                            {repo.description && (
                              <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] truncate max-w-2xl">
                                {repo.description}
                              </p>
                            )}
                            <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] tabular-nums">
                              {repo.language} · {repo.stars_count} stars · {repo.forks_count} forks · updated{' '}
                              {formatRelativeTime(repo.updated_at)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleToggleFeatured(repo)}
                              className={`h-7 px-2.5 rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                                featured
                                  ? 'border-[#eab308] bg-[#fff8c5] dark:bg-[#eab308]/15 text-[#9a6700] dark:text-[#eab308]'
                                  : 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a]'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${featured ? 'fill-current' : ''}`} />
                              <span>{featured ? 'Unfeature' : 'Feature'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleRepoVisibility(repo)}
                              className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                            >
                              {repo.visibility === 'public' ? (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>Make Private</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Make Public</span>
                                </>
                              )}
                            </button>

                            {confirmDeleteRepoId === repo.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRepo(repo)}
                                  className="h-7 px-2.5 rounded bg-[#cf222e] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRepoId(null)}
                                  className="h-7 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRepoId(repo.id)}
                                title="Delete repository"
                                className="h-7 w-7 rounded border border-[#cfd5de] dark:border-[#2c303a] text-[#cf222e] dark:text-[#ff7b72] flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* CHANGELOGS TAB */}
            {tab === 'changelogs' && (
              <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
                {data.changelogs.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                    No changelogs posted yet.
                  </div>
                ) : (
                  data.changelogs.map((cl) => (
                    <div key={cl.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff] font-mono text-[11px] font-bold">
                            {cl.version}
                          </span>
                          <span className="text-xs font-semibold">{cl.title}</span>
                        </div>
                        <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] whitespace-pre-wrap">
                          {cl.summary}
                        </p>
                        <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                          posted by @{cl.author_username} · {formatRelativeTime(cl.created_at)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteChangelog(cl.id)}
                        title="Delete changelog"
                        className="h-7 w-7 rounded border border-[#cfd5de] dark:border-[#2c303a] text-[#cf222e] dark:text-[#ff7b72] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* AUDIT LOGS TAB */}
            {tab === 'logs' && (
              <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#18191e] font-mono text-[11px] text-[#5c6370] dark:text-[#9b9ea8]">
                      <th className="py-2 px-3">Time</th>
                      <th className="py-2 px-3">Admin</th>
                      <th className="py-2 px-3">Action</th>
                      <th className="py-2 px-3">Target</th>
                      <th className="py-2 px-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
                    {data.adminLogs.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-6 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]"
                        >
                          No admin actions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      data.adminLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#f8f9fb] dark:hover:bg-[#262832]/40">
                          <td className="py-2 px-3 font-mono text-[11px] text-[#5c6370] dark:text-[#9b9ea8] whitespace-nowrap">
                            {formatRelativeTime(log.created_at)}
                          </td>
                          <td className="py-2 px-3 font-mono font-medium whitespace-nowrap">
                            @{log.admin_username}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                            {log.action}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                            {log.target}
                          </td>
                          <td className="py-2 px-3 text-[11px] text-[#5c6370] dark:text-[#9b9ea8]">
                            {log.details}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
};
