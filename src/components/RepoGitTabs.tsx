import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  CircleDot,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Globe,
  History,
  Lock,
  MessageSquare,
  Moon,
  RotateCcw,
  Shield,
  Sun,
  ThumbsUp,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiRequest, formatRelativeTime, parseTopics } from '../lib/api';
import type {
  ActivityLogRecord,
  CommitRecord,
  DiscussionRecord,
  IssueRecord,
  PullRequestRecord,
  RepoBranch,
  RepoCollaborator,
  RepoPermissions,
  RepoSummary,
  User,
} from '../types';

interface RepoGitTabsProps {
  activeTab: 'commits' | 'pulls' | 'issues' | 'discussions' | 'activity' | 'settings';
  repo: RepoSummary;
  branch: string;
  branches: RepoBranch[];
  permissions: RepoPermissions;
  collaborators: RepoCollaborator[];
  currentUser: User | null;
  theme: 'light' | 'dark';
  onSetTheme: (theme: 'light' | 'dark') => void;
  onNavigate: (path: string) => void;
  onRequireAuth: () => void;
  onRepoUpdated: () => void;
  onFilesRestored: () => void;
}

export const RepoGitTabs: React.FC<RepoGitTabsProps> = ({
  activeTab,
  repo,
  branch,
  branches,
  permissions,
  collaborators,
  currentUser,
  theme,
  onSetTheme,
  onNavigate,
  onRequireAuth,
  onRepoUpdated,
  onFilesRestored,
}) => {
  const base = `/api/repos/${repo.owner_username}/${repo.name}`;
  const [tabError, setTabError] = useState('');

  // Commits & Version History
  const [commits, setCommits] = useState<CommitRecord[]>([]);
  const [selectedCommit, setSelectedCommit] = useState<CommitRecord | null>(null);

  // Pull Requests
  const [pulls, setPulls] = useState<PullRequestRecord[]>([]);
  const [selectedPr, setSelectedPr] = useState<PullRequestRecord | null>(null);
  const [newPrOpen, setNewPrOpen] = useState(false);
  const [prTitle, setPrTitle] = useState('');
  const [prBody, setPrBody] = useState('');
  const [prSource, setPrSource] = useState(branch);
  const [prTarget, setPrTarget] = useState(repo.default_branch);
  const [prComment, setPrComment] = useState('');

  // Issues
  const [issues, setIssues] = useState<IssueRecord[]>([]);
  const [selectedIssue, setSelectedIssue] = useState<IssueRecord | null>(null);
  const [newIssueOpen, setNewIssueOpen] = useState(false);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueBody, setIssueBody] = useState('');
  const [issueLabel, setIssueLabel] = useState('bug');
  const [issueComment, setIssueComment] = useState('');

  // Discussions
  const [discussions, setDiscussions] = useState<DiscussionRecord[]>([]);
  const [selectedDisc, setSelectedDisc] = useState<DiscussionRecord | null>(null);
  const [newDiscOpen, setNewDiscOpen] = useState(false);
  const [discTitle, setDiscTitle] = useState('');
  const [discBody, setDiscBody] = useState('');
  const [discCategory, setDiscCategory] = useState('Q&A');
  const [discReply, setDiscReply] = useState('');

  // Activity Logs
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);

  // Settings & Collaborators
  const [editName, setEditName] = useState(repo.name);
  const [editDesc, setEditDesc] = useState(repo.description);
  const [editTopics, setEditTopics] = useState(parseTopics(repo.topics).join(', '));
  const [editVisibility, setEditVisibility] = useState<'public' | 'private'>(repo.visibility);
  const [inviteUsername, setInviteUsername] = useState('');
  const [inviteRole, setInviteRole] = useState<'read' | 'write' | 'admin'>('write');
  const [userSuggestions, setUserSuggestions] = useState<
    Array<{ id: number; username: string; display_name: string; avatar_url?: string }>
  >([]);
  const [settingsMsg, setSettingsMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadTabData = async () => {
    try {
      setTabError('');
      if (activeTab === 'commits') {
        const res = await apiRequest<{ commits: CommitRecord[] }>(
          `${base}/commits?branch=${encodeURIComponent(branch)}`
        );
        setCommits(res.commits);
        if (res.commits.length > 0 && !selectedCommit) {
          setSelectedCommit(res.commits[0]);
        }
      } else if (activeTab === 'pulls') {
        const res = await apiRequest<{ pulls: PullRequestRecord[] }>(`${base}/pulls`);
        setPulls(res.pulls);
        if (selectedPr) {
          const refreshed = res.pulls.find((p) => p.id === selectedPr.id) || null;
          setSelectedPr(refreshed);
        }
      } else if (activeTab === 'issues') {
        const res = await apiRequest<{ issues: IssueRecord[] }>(`${base}/issues`);
        setIssues(res.issues);
        if (selectedIssue) {
          const refreshed = res.issues.find((i) => i.id === selectedIssue.id) || null;
          setSelectedIssue(refreshed);
        }
      } else if (activeTab === 'discussions') {
        const res = await apiRequest<{ discussions: DiscussionRecord[] }>(`${base}/discussions`);
        setDiscussions(res.discussions);
        if (selectedDisc) {
          const refreshed = res.discussions.find((d) => d.id === selectedDisc.id) || null;
          setSelectedDisc(refreshed);
        }
      } else if (activeTab === 'activity') {
        const res = await apiRequest<{ logs: ActivityLogRecord[] }>(`${base}/activity`);
        setLogs(res.logs);
      }
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to load repository data.');
    }
  };

  useEffect(() => {
    setEditName(repo.name);
    setEditDesc(repo.description);
    setEditTopics(parseTopics(repo.topics).join(', '));
    setEditVisibility(repo.visibility);
    setPrTarget(repo.default_branch);
  }, [repo.id, repo.name, repo.description, repo.visibility, repo.default_branch]);

  useEffect(() => {
    setPrSource(branch);
  }, [branch]);

  useEffect(() => {
    loadTabData();
  }, [activeTab, branch, repo.id]);

  useEffect(() => {
    if (activeTab === 'settings' && inviteUsername.trim().length >= 1) {
      const timer = setTimeout(() => {
        apiRequest<{ users: typeof userSuggestions }>(
          `/api/users/search?q=${encodeURIComponent(inviteUsername.trim())}`
        )
          .then((r) => setUserSuggestions(r.users))
          .catch(() => setUserSuggestions([]));
      }, 150);
      return () => clearTimeout(timer);
    } else {
      setUserSuggestions([]);
    }
  }, [inviteUsername, activeTab]);

  const handleRestoreVersion = async (commitId: number) => {
    if (!currentUser) return onRequireAuth();
    try {
      setTabError('');
      await apiRequest(`${base}/commits/${commitId}/restore`, { method: 'POST' });
      onFilesRestored();
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to restore snapshot.');
    }
  };

  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      setTabError('');
      await apiRequest(`${base}/pulls`, {
        method: 'POST',
        body: JSON.stringify({
          title: prTitle,
          body: prBody,
          sourceBranch: prSource,
          targetBranch: prTarget,
        }),
      });
      setPrTitle('');
      setPrBody('');
      setNewPrOpen(false);
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to create pull request.');
    }
  };

  const handleMergePr = async (number: number) => {
    if (!currentUser) return onRequireAuth();
    try {
      setTabError('');
      await apiRequest(`${base}/pulls/${number}/merge`, { method: 'POST' });
      onFilesRestored();
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to merge pull request.');
    }
  };

  const handleClosePr = async (number: number) => {
    if (!currentUser) return onRequireAuth();
    try {
      setTabError('');
      await apiRequest(`${base}/pulls/${number}/close`, { method: 'POST' });
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to close pull request.');
    }
  };

  const handleAddPrComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!selectedPr || !prComment.trim()) return;
    try {
      setTabError('');
      await apiRequest(`${base}/pulls/${selectedPr.number}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: prComment }),
      });
      setPrComment('');
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to add comment.');
    }
  };

  const handleCreateIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      setTabError('');
      await apiRequest(`${base}/issues`, {
        method: 'POST',
        body: JSON.stringify({
          title: issueTitle,
          body: issueBody,
          labels: issueLabel ? [issueLabel] : [],
        }),
      });
      setIssueTitle('');
      setIssueBody('');
      setNewIssueOpen(false);
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to create issue.');
    }
  };

  const handleToggleIssueStatus = async (issue: IssueRecord) => {
    if (!currentUser) return onRequireAuth();
    try {
      setTabError('');
      await apiRequest(`${base}/issues/${issue.number}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: issue.status === 'open' ? 'closed' : 'open' }),
      });
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to update issue.');
    }
  };

  const handleAddIssueComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!selectedIssue || !issueComment.trim()) return;
    try {
      setTabError('');
      await apiRequest(`${base}/issues/${selectedIssue.number}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: issueComment }),
      });
      setIssueComment('');
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to add comment.');
    }
  };

  const handleCreateDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    try {
      setTabError('');
      await apiRequest(`${base}/discussions`, {
        method: 'POST',
        body: JSON.stringify({
          title: discTitle,
          body: discBody,
          category: discCategory,
        }),
      });
      setDiscTitle('');
      setDiscBody('');
      setNewDiscOpen(false);
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to start discussion.');
    }
  };

  const handleUpvoteDisc = async (number: number) => {
    if (!currentUser) return onRequireAuth();
    try {
      setTabError('');
      await apiRequest(`${base}/discussions/${number}/upvote`, { method: 'POST' });
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to upvote discussion.');
    }
  };

  const handleAddDiscReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!selectedDisc || !discReply.trim()) return;
    try {
      setTabError('');
      await apiRequest(`${base}/discussions/${selectedDisc.number}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: discReply }),
      });
      setDiscReply('');
      loadTabData();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to post reply.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg('');
    setTabError('');
    try {
      const topics = editTopics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await apiRequest<{ name: string; visibility: string }>(base, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          description: editDesc,
          visibility: editVisibility,
          topics,
        }),
      });
      setSettingsMsg('Repository settings saved.');
      if (res.name !== repo.name) {
        onNavigate(`/repo/${repo.owner_username}/${res.name}`);
      } else {
        onRepoUpdated();
      }
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to save repository settings.');
    }
  };

  const handleInviteCollab = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg('');
    try {
      await apiRequest(`${base}/collaborators`, {
        method: 'POST',
        body: JSON.stringify({ username: inviteUsername, role: inviteRole }),
      });
      setInviteUsername('');
      setSettingsMsg('Collaboration invite sent.');
      onRepoUpdated();
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : 'Failed to invite user.');
    }
  };

  const handleUpdateCollabRole = async (userId: number, role: string) => {
    try {
      setTabError('');
      await apiRequest(`${base}/collaborators/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      onRepoUpdated();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleRemoveCollab = async (userId: number) => {
    try {
      setTabError('');
      await apiRequest(`${base}/collaborators/${userId}`, { method: 'DELETE' });
      onRepoUpdated();
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to remove collaborator.');
    }
  };

  const handleDeleteRepo = async () => {
    try {
      setTabError('');
      await apiRequest(base, { method: 'DELETE' });
      onNavigate(`/profile/${repo.owner_username}`);
    } catch (err) {
      setTabError(err instanceof Error ? err.message : 'Failed to delete repository.');
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 lg:px-6 py-6">
      {tabError && (
        <div className="mb-4 px-3 py-2 rounded border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/10 text-xs text-[#cf222e] dark:text-[#ff7b72] flex items-center justify-between gap-2">
          <span>{tabError}</span>
          <button
            type="button"
            onClick={() => setTabError('')}
            className="text-[11px] font-mono underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {/* COMMITS & VERSION HISTORY */}
      {activeTab === 'commits' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
            <div className="px-4 py-2.5 bg-[#f1f3f6] dark:bg-[#131417] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                <History className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />
                <span>Commit & Version History ({branch})</span>
              </div>
              <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] tabular-nums">
                {commits.length} commits
              </span>
            </div>

            {commits.length === 0 ? (
              <div className="p-6 text-xs text-[#656d76] dark:text-[#8b949e]">
                No commits recorded on this branch yet.
              </div>
            ) : (
              commits.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCommit(c)}
                  className={`w-full p-3.5 text-left transition-colors cursor-pointer ${
                    selectedCommit?.id === c.id
                      ? 'bg-[#ddf4ff]/35 dark:bg-[#1f6feb]/15'
                      : 'hover:bg-[#f6f8fa] dark:hover:bg-[#161b22]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                      {c.message}
                    </p>
                    <span className="font-mono text-[11px] text-[#0969da] dark:text-[#58a6ff] shrink-0">
                      {c.hash}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#656d76] dark:text-[#8b949e]">
                    <span className="font-mono">@{c.author_username || 'system'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{c.diff_summary}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(c.created_at)}</span>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-7 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26]">
            {selectedCommit ? (
              <div>
                <div className="px-4 py-3 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                      Snapshot {selectedCommit.hash} — {selectedCommit.message}
                    </p>
                    <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                      {selectedCommit.diff_summary}
                    </p>
                  </div>
                  {permissions.canWrite && (
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(selectedCommit.id)}
                      className="h-7 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#21262d] text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore version</span>
                    </button>
                  )}
                </div>
                <div className="p-4 space-y-3 max-h-[600px] overflow-y-auto">
                  {!permissions.canWrite ? (
                    <div className="p-6 text-center text-xs text-[#656d76] dark:text-[#8b949e] rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417]">
                      File snapshots in commit history are restricted to users with edit access. Download the repository ZIP or fork it to inspect source files.
                    </div>
                  ) : (
                    (
                      JSON.parse(selectedCommit.snapshot_json || '[]') as Array<{
                        path: string;
                        content: string;
                      }>
                    ).map((file) => (
                      <div
                        key={file.path}
                        className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] overflow-hidden"
                      >
                        <div className="px-3 py-1.5 bg-[#f1f3f6] dark:bg-[#131417] border-b border-[#cfd5de] dark:border-[#2c303a] font-mono text-[11px] text-[#1f2328] dark:text-[#e6edf3]">
                          {file.path}
                        </div>
                        <pre className="p-3 text-[11px] font-mono overflow-x-auto text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#1e1f26]">
                          {file.content}
                        </pre>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-[#656d76] dark:text-[#8b949e]">
                Select a commit on the left to inspect its file snapshot.
              </div>
            )}
          </div>
        </div>
      )}

      {/* PULL REQUESTS */}
      {activeTab === 'pulls' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
              Pull Requests
            </h2>
            {permissions.canWrite && (
              <button
                type="button"
                onClick={() => setNewPrOpen((o) => !o)}
                className="h-8 px-3 rounded-md bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold cursor-pointer"
              >
                New pull request
              </button>
            )}
          </div>

          {newPrOpen && (
            <form
              onSubmit={handleCreatePr}
              className="p-4 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#656d76] dark:text-[#8b949e] mb-1">
                    Compare (source branch)
                  </label>
                  <select
                    value={prSource}
                    onChange={(e) => setPrSource(e.target.value)}
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#656d76] dark:text-[#8b949e] mb-1">
                    Base (target branch)
                  </label>
                  <select
                    value={prTarget}
                    onChange={(e) => setPrTarget(e.target.value)}
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={prTitle}
                onChange={(e) => setPrTitle(e.target.value)}
                placeholder="Pull request title"
                required
                className="w-full h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
              />
              <textarea
                rows={3}
                value={prBody}
                onChange={(e) => setPrBody(e.target.value)}
                placeholder="Describe the changes in this pull request..."
                className="w-full p-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewPrOpen(false)}
                  className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-3.5 rounded bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold cursor-pointer"
                >
                  Create pull request
                </button>
              </div>
            </form>
          )}

          {selectedPr ? (
            <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26]">
              <div className="p-4 border-b border-[#cfd5de] dark:border-[#2c303a] flex items-start justify-between gap-4">
                <div>
                  <button
                    type="button"
                    onClick={() => setSelectedPr(null)}
                    className="text-xs text-[#0969da] dark:text-[#58a6ff] hover:underline mb-1 cursor-pointer"
                  >
                    Back to pull requests
                  </button>
                  <h3 className="text-base font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    {selectedPr.title}{' '}
                    <span className="font-mono text-[#656d76] dark:text-[#8b949e]">
                      #{selectedPr.number}
                    </span>
                  </h3>
                  <p className="text-xs text-[#656d76] dark:text-[#8b949e] mt-1">
                    {selectedPr.status.toUpperCase()} · {selectedPr.author_username} wants to merge{' '}
                    <span className="font-mono text-[#1f2328] dark:text-[#e6edf3]">
                      {selectedPr.source_branch}
                    </span>{' '}
                    into{' '}
                    <span className="font-mono text-[#1f2328] dark:text-[#e6edf3]">
                      {selectedPr.target_branch}
                    </span>
                  </p>
                </div>

                {permissions.canWrite && selectedPr.status === 'open' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMergePr(selectedPr.number)}
                      className="h-8 px-3 rounded-md bg-[#8250df] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>Merge pull request</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClosePr(selectedPr.number)}
                      className="h-8 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] text-xs font-medium cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                )}
              </div>

              <div className="p-4 space-y-4">
                {selectedPr.body && (
                  <p className="text-xs text-[#1f2328] dark:text-[#e6edf3] whitespace-pre-wrap">
                    {selectedPr.body}
                  </p>
                )}

                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Changed files ({selectedPr.diffs.length})
                  </h4>
                  {selectedPr.diffs.length === 0 ? (
                    <p className="text-xs text-[#656d76] dark:text-[#8b949e]">
                      No file differences between {selectedPr.source_branch} and {selectedPr.target_branch}.
                    </p>
                  ) : (
                    selectedPr.diffs.map((d) => (
                      <div
                        key={d.path}
                        className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] overflow-hidden"
                      >
                        <div className="px-3 py-1.5 bg-[#f1f3f6] dark:bg-[#131417] border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between text-[11px] font-mono">
                          <span>{d.path}</span>
                          <span className="uppercase text-[#656d76] dark:text-[#8b949e]">
                            {d.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#cfd5de] dark:divide-[#2c303a] text-[11px] font-mono">
                          <pre className="p-3 overflow-x-auto bg-[#ffebe9]/25 dark:bg-[#f85149]/5">
                            {d.before || '(empty)'}
                          </pre>
                          <pre className="p-3 overflow-x-auto bg-[#dafbe1]/25 dark:bg-[#2ea043]/5">
                            {d.after || '(deleted)'}
                          </pre>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="pt-4 border-t border-[#cfd5de] dark:border-[#2c303a] space-y-3">
                  <h4 className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Review comments ({selectedPr.comments.length})
                  </h4>
                  {selectedPr.comments.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417]"
                    >
                      <div className="flex items-center gap-2 text-[11px] text-[#656d76] dark:text-[#8b949e] mb-1">
                        <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          @{c.author_username}
                        </span>
                        <span>·</span>
                        <span>{formatRelativeTime(c.created_at)}</span>
                      </div>
                      <p className="text-xs text-[#1f2328] dark:text-[#e6edf3]">{c.body}</p>
                    </div>
                  ))}
                  <form onSubmit={handleAddPrComment} className="flex gap-2">
                    <input
                      type="text"
                      value={prComment}
                      onChange={(e) => setPrComment(e.target.value)}
                      placeholder="Leave a review comment (use @username to mention)..."
                      className="flex-1 h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f6f8fa] dark:bg-[#0d1117] text-xs"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3 rounded bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-medium cursor-pointer"
                    >
                      Comment
                    </button>
                  </form>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
              {pulls.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#656d76] dark:text-[#8b949e]">
                  No pull requests yet. Create a branch to open a pull request.
                </div>
              ) : (
                pulls.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => setSelectedPr(pr)}
                    className="w-full p-4 text-left hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5">
                      {pr.status === 'merged' ? (
                        <GitMerge className="w-4 h-4 text-[#8250df] dark:text-[#a371f7] mt-0.5" />
                      ) : (
                        <GitPullRequest
                          className={`w-4 h-4 mt-0.5 ${
                            pr.status === 'open'
                              ? 'text-[#1a7f37] dark:text-[#3fb950]'
                              : 'text-[#cf222e] dark:text-[#f85149]'
                          }`}
                        />
                      )}
                      <div>
                        <p className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          {pr.title}
                        </p>
                        <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                          #{pr.number} · {pr.status} · {pr.source_branch} → {pr.target_branch} · opened by @{pr.author_username}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] shrink-0">
                      {pr.diffs.length} changed
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* ISSUES */}
      {activeTab === 'issues' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">Issues</h2>
            <button
              type="button"
              onClick={() => (currentUser ? setNewIssueOpen((o) => !o) : onRequireAuth())}
              className="h-8 px-3 rounded-md bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold cursor-pointer"
            >
              New issue
            </button>
          </div>

          {newIssueOpen && (
            <form
              onSubmit={handleCreateIssue}
              className="p-4 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] space-y-3"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={issueTitle}
                  onChange={(e) => setIssueTitle(e.target.value)}
                  placeholder="Issue title"
                  required
                  className="flex-1 h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
                />
                <select
                  value={issueLabel}
                  onChange={(e) => setIssueLabel(e.target.value)}
                  className="h-9 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
                >
                  <option value="bug">bug</option>
                  <option value="enhancement">enhancement</option>
                  <option value="documentation">documentation</option>
                  <option value="help wanted">help wanted</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={issueBody}
                onChange={(e) => setIssueBody(e.target.value)}
                placeholder="Describe the issue or feature request..."
                className="w-full p-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewIssueOpen(false)}
                  className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-3.5 rounded bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold cursor-pointer"
                >
                  Submit issue
                </button>
              </div>
            </form>
          )}

          {selectedIssue ? (
            <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] p-4 space-y-4">
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#cfd5de] dark:border-[#2c303a]">
                <div>
                  <button
                    type="button"
                    onClick={() => setSelectedIssue(null)}
                    className="text-xs text-[#0969da] dark:text-[#58a6ff] hover:underline mb-1 cursor-pointer"
                  >
                    Back to issues
                  </button>
                  <h3 className="text-base font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    {selectedIssue.title}{' '}
                    <span className="font-mono text-[#656d76] dark:text-[#8b949e]">
                      #{selectedIssue.number}
                    </span>
                  </h3>
                  <p className="text-xs text-[#656d76] dark:text-[#8b949e] mt-1">
                    {selectedIssue.status.toUpperCase()} · opened by @{selectedIssue.author_username} ·{' '}
                    {formatRelativeTime(selectedIssue.created_at)}
                    {selectedIssue.labels.length > 0 ? ` · ${selectedIssue.labels.join(', ')}` : ''}
                  </p>
                </div>
                {(permissions.canWrite || currentUser?.username === selectedIssue.author_username) && (
                  <button
                    type="button"
                    onClick={() => handleToggleIssueStatus(selectedIssue)}
                    className="h-8 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] text-xs font-medium cursor-pointer"
                  >
                    {selectedIssue.status === 'open' ? 'Close issue' : 'Reopen issue'}
                  </button>
                )}
              </div>

              {selectedIssue.body && (
                <p className="text-xs text-[#1f2328] dark:text-[#e6edf3] whitespace-pre-wrap">
                  {selectedIssue.body}
                </p>
              )}

              <div className="space-y-2.5 pt-2 border-t border-[#cfd5de] dark:border-[#2c303a]">
                {selectedIssue.comments.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417]"
                  >
                    <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mb-1">
                      <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                        @{c.author_username}
                      </span>{' '}
                      · {formatRelativeTime(c.created_at)}
                    </p>
                    <p className="text-xs text-[#1f2328] dark:text-[#e6edf3]">{c.body}</p>
                  </div>
                ))}

                <form onSubmit={handleAddIssueComment} className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={issueComment}
                    onChange={(e) => setIssueComment(e.target.value)}
                    placeholder="Write a comment (use @username to mention)..."
                    className="flex-1 h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f6f8fa] dark:bg-[#0d1117] text-xs"
                  />
                  <button
                    type="submit"
                    className="h-8 px-3 rounded bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-medium cursor-pointer"
                  >
                    Comment
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
              {issues.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#656d76] dark:text-[#8b949e]">
                  No issues reported yet.
                </div>
              ) : (
                issues.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => setSelectedIssue(issue)}
                    className="w-full p-4 text-left hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5">
                      <CircleDot
                        className={`w-4 h-4 mt-0.5 ${
                          issue.status === 'open'
                            ? 'text-[#1a7f37] dark:text-[#3fb950]'
                            : 'text-[#8250df] dark:text-[#a371f7]'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          {issue.title}
                        </p>
                        <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                          #{issue.number} · {issue.status} · opened by @{issue.author_username}
                          {issue.labels.length > 0 ? ` · ${issue.labels.join(', ')}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] shrink-0">
                      {issue.comments_count} comments
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* DISCUSSIONS */}
      {activeTab === 'discussions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
              Discussions
            </h2>
            <button
              type="button"
              onClick={() => (currentUser ? setNewDiscOpen((o) => !o) : onRequireAuth())}
              className="h-8 px-3 rounded-md bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold cursor-pointer"
            >
              New discussion
            </button>
          </div>

          {newDiscOpen && (
            <form
              onSubmit={handleCreateDiscussion}
              className="p-4 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] space-y-3"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={discTitle}
                  onChange={(e) => setDiscTitle(e.target.value)}
                  placeholder="Discussion topic"
                  required
                  className="flex-1 h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
                />
                <select
                  value={discCategory}
                  onChange={(e) => setDiscCategory(e.target.value)}
                  className="h-9 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
                >
                  <option value="General">General</option>
                  <option value="Q&A">Q&A</option>
                  <option value="Ideas">Ideas</option>
                  <option value="Show & Tell">Show & Tell</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={discBody}
                onChange={(e) => setDiscBody(e.target.value)}
                placeholder="Start a conversation with contributors..."
                className="w-full p-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewDiscOpen(false)}
                  className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-3.5 rounded bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold cursor-pointer"
                >
                  Start discussion
                </button>
              </div>
            </form>
          )}

          {selectedDisc ? (
            <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] p-4 space-y-4">
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#cfd5de] dark:border-[#2c303a]">
                <div>
                  <button
                    type="button"
                    onClick={() => setSelectedDisc(null)}
                    className="text-xs text-[#0969da] dark:text-[#58a6ff] hover:underline mb-1 cursor-pointer"
                  >
                    Back to discussions
                  </button>
                  <h3 className="text-base font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    {selectedDisc.title}
                  </h3>
                  <p className="text-xs text-[#656d76] dark:text-[#8b949e] mt-1">
                    {selectedDisc.category} · started by @{selectedDisc.author_username} ·{' '}
                    {formatRelativeTime(selectedDisc.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleUpvoteDisc(selectedDisc.number)}
                  className="h-8 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] text-xs font-mono flex items-center gap-1.5 cursor-pointer"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span>{selectedDisc.upvotes}</span>
                </button>
              </div>
              <p className="text-xs text-[#1f2328] dark:text-[#e6edf3] whitespace-pre-wrap">
                {selectedDisc.body}
              </p>
              <div className="space-y-2.5 pt-2 border-t border-[#cfd5de] dark:border-[#2c303a]">
                {selectedDisc.comments.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417]"
                  >
                    <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mb-1">
                      <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                        @{c.author_username}
                      </span>{' '}
                      · {formatRelativeTime(c.created_at)}
                    </p>
                    <p className="text-xs text-[#1f2328] dark:text-[#e6edf3]">{c.body}</p>
                  </div>
                ))}
                <form onSubmit={handleAddDiscReply} className="flex gap-2">
                  <input
                    type="text"
                    value={discReply}
                    onChange={(e) => setDiscReply(e.target.value)}
                    placeholder="Write a reply..."
                    className="flex-1 h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f6f8fa] dark:bg-[#0d1117] text-xs"
                  />
                  <button
                    type="submit"
                    className="h-8 px-3 rounded bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-medium cursor-pointer"
                  >
                    Reply
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
              {discussions.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#656d76] dark:text-[#8b949e]">
                  No discussions yet.
                </div>
              ) : (
                discussions.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDisc(d)}
                    className="w-full p-4 text-left hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5">
                      <MessageSquare className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          {d.title}
                        </p>
                        <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                          {d.category} · @{d.author_username} · {d.comments.length} replies
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] shrink-0">
                      {d.upvotes} upvotes
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* PROJECT ACTIVITY LOGS */}
      {activeTab === 'activity' && (
        <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
          <div className="px-4 py-3 bg-[#f1f3f6] dark:bg-[#131417] flex items-center gap-2 text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
            <Activity className="w-4 h-4 text-[#656d76] dark:text-[#8b949e]" />
            <span>Project Activity Log</span>
          </div>
          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#656d76] dark:text-[#8b949e]">
              No activity recorded yet.
            </div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="px-4 py-3 flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5 min-w-0">
                  <GitCommitHorizontal className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] mt-0.5 shrink-0" />
                  <div className="text-xs text-[#1f2328] dark:text-[#e6edf3]">
                    <span className="font-semibold">@{log.actor_username || 'system'}</span>{' '}
                    <span className="text-[#656d76] dark:text-[#8b949e]">{log.action}</span>{' '}
                    <span>{log.target_type}</span>{' '}
                    <span className="font-mono">{log.target_name}</span>
                    {log.details && (
                      <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                        {log.details}
                      </p>
                    )}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] shrink-0 tabular-nums">
                  {formatRelativeTime(log.created_at)}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* SETTINGS & COLLABORATORS */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="p-5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Appearance
                </h2>
                <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                  Switch between light mode and dark mode across the workspace.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 max-w-sm">
                <button
                  type="button"
                  onClick={() => onSetTheme('light')}
                  className={`h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                    theme === 'light'
                      ? 'border-[#0969da] bg-[#ddf4ff]/40 text-[#0969da]'
                      : 'border-[#cfd5de] dark:border-[#2c303a] text-[#656d76] dark:text-[#8b949e]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light Mode</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetTheme('dark')}
                  className={`h-8 px-3 rounded border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                    theme === 'dark'
                      ? 'border-[#0ebeff] bg-[#0ebeff]/15 text-[#0ebeff]'
                      : 'border-[#cfd5de] dark:border-[#2c303a] text-[#656d76] dark:text-[#8b949e]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark Mode</span>
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSaveSettings}
              className="p-5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] space-y-4"
            >
              <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                General & Publishing
              </h2>

              {settingsMsg && (
                <div className="px-3 py-2 rounded border border-[#0969da]/30 bg-[#ddf4ff]/35 dark:bg-[#1f6feb]/15 text-xs text-[#0969da] dark:text-[#58a6ff] flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>{settingsMsg}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                  Repository name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                  Topics (comma-separated)
                </label>
                <input
                  type="text"
                  value={editTopics}
                  onChange={(e) => setEditTopics(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1.5">
                  Visibility
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setEditVisibility('public')}
                    className={`h-8 px-3 rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                      editVisibility === 'public'
                        ? 'border-[#0969da] bg-[#ddf4ff]/40 dark:bg-[#1f6feb]/20 text-[#0969da] dark:text-[#58a6ff]'
                        : 'border-[#cfd5de] dark:border-[#2c303a] text-[#656d76] dark:text-[#8b949e]'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Public (Published)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditVisibility('private')}
                    className={`h-8 px-3 rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                      editVisibility === 'private'
                        ? 'border-[#0969da] bg-[#ddf4ff]/40 dark:bg-[#1f6feb]/20 text-[#0969da] dark:text-[#58a6ff]'
                        : 'border-[#cfd5de] dark:border-[#2c303a] text-[#656d76] dark:text-[#8b949e]'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Private</span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="h-8 px-4 rounded-md bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold cursor-pointer"
              >
                Save changes
              </button>
            </form>

            {permissions.isOwner && (
              <div className="p-5 rounded-md border border-[#cf222e]/40 bg-white dark:bg-[#1e1f26] flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-xs font-semibold text-[#cf222e] dark:text-[#ff7b72]">
                    Delete this repository
                  </h3>
                  <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-0.5">
                    Permanently removes all files, branches, commits, issues, and pull requests.
                  </p>
                </div>
                {confirmDelete ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteRepo}
                      className="h-8 px-3 rounded bg-[#cf222e] text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirm delete
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="h-8 px-3 rounded border border-[#cf222e]/50 text-[#cf222e] dark:text-[#ff7b72] text-xs font-medium hover:bg-[#ffebe9] dark:hover:bg-[#f85149]/15 flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete repository</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#656d76] dark:text-[#8b949e]" />
              <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                Collaborators & Permissions
              </h2>
            </div>

            <form onSubmit={handleInviteCollab} className="space-y-2 relative">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inviteUsername}
                  onChange={(e) => setInviteUsername(e.target.value)}
                  placeholder="Username to invite..."
                  className="flex-1 h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'read' | 'write' | 'admin')}
                  className="h-8 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs"
                >
                  <option value="read">Read</option>
                  <option value="write">Write</option>
                  <option value="admin">Admin</option>
                </select>
                <button
                  type="submit"
                  className="h-8 px-3 rounded bg-[#0969da] dark:bg-[#1f6feb] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Invite</span>
                </button>
              </div>

              {userSuggestions.length > 0 && (
                <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#161b22] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
                  {userSuggestions
                    .filter((u) => u.username !== repo.owner_username)
                    .slice(0, 4)
                    .map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setInviteUsername(u.username);
                          setUserSuggestions([]);
                        }}
                        className="w-full px-2.5 py-1.5 text-left text-xs hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] flex items-center gap-2 cursor-pointer"
                      >
                        <span className="font-mono font-medium">@{u.username}</span>
                        <span className="text-[#656d76] dark:text-[#8b9ea8]">{u.display_name}</span>
                      </button>
                    ))}
                </div>
              )}
            </form>

            <div className="divide-y divide-[#cfd5de] dark:divide-[#2c303a] border-t border-[#cfd5de] dark:border-[#2c303a]">
              {collaborators.length === 0 ? (
                <p className="py-4 text-xs text-[#656d76] dark:text-[#8b949e]">
                  No collaborators invited yet.
                </p>
              ) : (
                collaborators.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-medium text-[#1f2328] dark:text-[#e6edf3] truncate">
                          @{c.username}
                        </p>
                        <p className="text-[10px] text-[#656d76] dark:text-[#8b949e]">
                          {c.status === 'pending' ? 'Pending invite' : 'Active collaborator'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={c.role}
                        onChange={(e) => handleUpdateCollabRole(c.user_id, e.target.value)}
                        className="h-7 px-1.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-[11px]"
                      >
                        <option value="read">read</option>
                        <option value="write">write</option>
                        <option value="admin">admin</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleRemoveCollab(c.user_id)}
                        className="p-1 text-[#cf222e] dark:text-[#ff7b72] hover:opacity-75 cursor-pointer"
                        title="Remove collaborator"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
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
