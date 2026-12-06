import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  Download,
  Edit3,
  FolderArchive,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Lock,
  Plus,
} from 'lucide-react';
import { formatRelativeTime, LANGUAGE_COLORS, parseTopics } from '../lib/api';
import type {
  CommitRecord,
  RepoBranch,
  RepoCollaborator,
  RepoFile,
  RepoPermissions,
  RepoSummary,
} from '../types';

interface RepoOverviewProps {
  repo: RepoSummary;
  branch: string;
  branches: RepoBranch[];
  files: RepoFile[];
  latestCommit: CommitRecord | null;
  collaborators: RepoCollaborator[];
  permissions: RepoPermissions;
  onBranchChange: (b: string) => void;
  onOpenEditor: (filePath?: string) => void;
  onCreateReadme: () => void;
  onForkRepo: () => void;
  onNavigate: (path: string) => void;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[#181a1f] dark:text-[#f0f2f5]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-[#f1f3f6] dark:bg-[#131417] border border-[#cfd5de] dark:border-[#2c303a] font-mono text-[12px]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const href = linkMatch[2];
      const safe = /^https?:\/\//i.test(href);
      return safe ? (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#0969da] dark:text-[#0ebeff] hover:underline"
        >
          {linkMatch[1]}
        </a>
      ) : (
        <span key={i}>{linkMatch[1]}</span>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function SafeMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      elements.push(
        <div
          key={`code-${i}`}
          className="my-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] overflow-hidden"
        >
          {lang && (
            <div className="px-3 py-1 border-b border-[#cfd5de] dark:border-[#2c303a] text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
              {lang}
            </div>
          )}
          <pre className="p-3 overflow-x-auto font-mono text-xs leading-5">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      elements.push(
        <h3 key={`h3-${i}`} className="text-sm font-semibold mt-4 mb-1.5 text-[#181a1f] dark:text-[#f0f2f5]">
          {renderInlineMarkdown(line.slice(4))}
        </h3>
      );
    } else if (line.startsWith('## ')) {
      elements.push(
        <h2
          key={`h2-${i}`}
          className="text-base font-semibold mt-5 mb-2 pb-1 border-b border-[#cfd5de] dark:border-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5]"
        >
          {renderInlineMarkdown(line.slice(3))}
        </h2>
      );
    } else if (line.startsWith('# ')) {
      elements.push(
        <h1
          key={`h1-${i}`}
          className="text-xl font-display font-bold mb-3 pb-1.5 border-b border-[#cfd5de] dark:border-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5]"
        >
          {renderInlineMarkdown(line.slice(2))}
        </h1>
      );
    } else if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      const listItems: string[] = [];
      while (
        i < lines.length &&
        (lines[i].trim().startsWith('- ') || lines[i].trim().startsWith('* '))
      ) {
        listItems.push(lines[i].trim().slice(2));
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 my-2 space-y-1 text-sm text-[#181a1f] dark:text-[#e1e4ea]">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      continue;
    } else if (line.trim() !== '') {
      elements.push(
        <p key={`p-${i}`} className="my-2 text-sm leading-relaxed text-[#181a1f] dark:text-[#e1e4ea]">
          {renderInlineMarkdown(line)}
        </p>
      );
    }
    i++;
  }

  return <div>{elements}</div>;
}

export function getFileBadge(path: string, language: string): { text: string; bg: string; fg: string } {
  const ext = path.split('.').pop()?.toLowerCase() || language.toLowerCase();
  if (ext === 'html' || ext === 'htm') return { text: '<>', bg: '#e34c26', fg: '#ffffff' };
  if (ext === 'css') return { text: '*', bg: '#0ea5e9', fg: '#ffffff' };
  if (ext === 'js' || ext === 'jsx' || ext === 'javascript')
    return { text: '{}', bg: '#eab308', fg: '#181a1f' };
  if (ext === 'ts' || ext === 'tsx' || ext === 'typescript')
    return { text: 'TS', bg: '#3178c6', fg: '#ffffff' };
  if (ext === 'py' || ext === 'python') return { text: 'PY', bg: '#3572a5', fg: '#ffffff' };
  if (ext === 'lua') return { text: 'LU', bg: '#2c2d72', fg: '#ffffff' };
  if (ext === 'cpp' || ext === 'c' || ext === 'h') return { text: 'C+', bg: '#f34b7d', fg: '#ffffff' };
  if (ext === 'java') return { text: 'JV', bg: '#b07219', fg: '#ffffff' };
  if (ext === 'cs' || ext === 'csharp') return { text: 'C#', bg: '#178600', fg: '#ffffff' };
  if (ext === 'php') return { text: 'PH', bg: '#4f5d95', fg: '#ffffff' };
  if (ext === 'json') return { text: '{}', bg: '#8b949e', fg: '#181a1f' };
  if (ext === 'md' || ext === 'markdown') return { text: 'MD', bg: '#64748b', fg: '#ffffff' };
  return { text: '..', bg: '#525866', fg: '#ffffff' };
}

export const RepoOverview: React.FC<RepoOverviewProps> = ({
  repo,
  branch,
  branches,
  files,
  latestCommit,
  collaborators,
  permissions,
  onBranchChange,
  onOpenEditor,
  onCreateReadme,
  onForkRepo,
  onNavigate,
}) => {
  const [copiedSlug, setCopiedSlug] = useState(false);

  const readmeFile =
    files.find((f) => f.path.toLowerCase() === 'readme.md') ||
    files.find((f) => f.path.toLowerCase().endsWith('.md'));

  const topics = parseTopics(repo.topics);

  const downloadZipUrl = `/api/repos/${encodeURIComponent(repo.owner_username)}/${encodeURIComponent(repo.name)}/download/zip?branch=${encodeURIComponent(branch)}`;
  const getFileDownloadUrl = (filePath: string) =>
    `/api/repos/${encodeURIComponent(repo.owner_username)}/${encodeURIComponent(repo.name)}/download/file?branch=${encodeURIComponent(branch)}&path=${encodeURIComponent(filePath)}`;

  // Language composition
  const langTotals = new Map<string, number>();
  let totalFilesWeight = 0;
  for (const f of files) {
    const weight = Math.max(1, f.content.length || 1);
    const label = f.language.charAt(0).toUpperCase() + f.language.slice(1);
    langTotals.set(label, (langTotals.get(label) || 0) + weight);
    totalFilesWeight += weight;
  }
  const langBreakdown = Array.from(langTotals.entries())
    .map(([lang, bytes]) => ({
      lang,
      pct: Math.round((bytes / Math.max(1, totalFilesWeight)) * 1000) / 10,
      color: LANGUAGE_COLORS[lang] || '#8b949e',
    }))
    .sort((a, b) => b.pct - a.pct);

  const handleCopySlug = () => {
    navigator.clipboard?.writeText(`${repo.owner_username}/${repo.name}`).catch(() => {});
    setCopiedSlug(true);
    setTimeout(() => setCopiedSlug(false), 1800);
  };

  return (
    <div className="max-w-[1220px] mx-auto px-4 lg:px-6 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-9 space-y-5">
          {/* Branch + Download ZIP + Open in Editor (write access only) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26]">
                <GitBranch className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                <select
                  value={branch}
                  onChange={(e) => onBranchChange(e.target.value)}
                  className="bg-transparent text-xs font-mono focus:outline-none cursor-pointer"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.name} className="bg-white dark:bg-[#1e1f26]">
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8] tabular-nums">
                {branches.length} branch{branches.length === 1 ? '' : 'es'} · {files.length} file
                {files.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <a
                href={downloadZipUrl}
                download={`${repo.name}-${branch}.zip`}
                className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] hover:bg-[#e5e8ee] dark:hover:bg-[#2c303a] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <FolderArchive className="w-3.5 h-3.5 text-[#0969da] dark:text-[#0ebeff]" />
                <span>Download ZIP</span>
              </a>

              {permissions.canWrite ? (
                <button
                  type="button"
                  onClick={() => onOpenEditor()}
                  className="h-8 px-3.5 rounded bg-[#238636] hover:bg-[#2ea043] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Open in Editor</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onForkRepo}
                  className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] hover:bg-[#e5e8ee] dark:hover:bg-[#2c303a] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <GitFork className="w-3.5 h-3.5" />
                  <span>Fork to Edit</span>
                </button>
              )}
            </div>
          </div>

          {!permissions.canWrite && (
            <div className="px-4 py-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#5c6370] dark:text-[#9b9ea8]">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  The live code editor is restricted to the owner and authorized write collaborators. You can download files, download the ZIP archive, or fork this repository.
                </span>
              </div>
            </div>
          )}

          {/* File Table */}
          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f8f9fb] dark:bg-[#18191e] border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between gap-4 text-xs">
              {latestCommit ? (
                <div className="flex items-center gap-2 min-w-0">
                  <GitCommitHorizontal className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] shrink-0" />
                  <span className="font-mono font-semibold truncate">
                    @{latestCommit.author_username || repo.owner_username}
                  </span>
                  <span className="text-[#5c6370] dark:text-[#9b9ea8] truncate">
                    {latestCommit.message}
                  </span>
                </div>
              ) : (
                <span className="text-[#5c6370] dark:text-[#9b9ea8]">Files on {branch}</span>
              )}
              {latestCommit && (
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#5c6370] dark:text-[#9b9ea8] shrink-0">
                  <span>{latestCommit.hash}</span>
                  <span>·</span>
                  <span>{formatRelativeTime(latestCommit.created_at)}</span>
                </div>
              )}
            </div>

            <div className="divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
              {files.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                  This branch has no files yet.
                </div>
              ) : (
                files.map((file) => {
                  const badge = getFileBadge(file.path, file.language);
                  return (
                    <div
                      key={file.path}
                      className="px-4 py-2 hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a]/50 flex items-center justify-between gap-4 transition-colors"
                    >
                      {permissions.canWrite ? (
                        <button
                          type="button"
                          onClick={() => onOpenEditor(file.path)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span
                            style={{ backgroundColor: badge.bg, color: badge.fg }}
                            className="w-4 h-4 rounded-[2px] font-mono text-[9px] font-bold flex items-center justify-center shrink-0"
                          >
                            {badge.text}
                          </span>
                          <span className="font-mono text-xs text-[#181a1f] dark:text-[#f0f2f5] hover:text-[#0969da] dark:hover:text-[#0ebeff] truncate">
                            {file.path}
                          </span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            style={{ backgroundColor: badge.bg, color: badge.fg }}
                            className="w-4 h-4 rounded-[2px] font-mono text-[9px] font-bold flex items-center justify-center shrink-0"
                          >
                            {badge.text}
                          </span>
                          <span className="font-mono text-xs text-[#181a1f] dark:text-[#f0f2f5] truncate">
                            {file.path}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-3 text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] shrink-0 tabular-nums">
                        <span>{file.language}</span>
                        {file.updated_at && (
                          <span className="hidden sm:inline">{formatRelativeTime(file.updated_at)}</span>
                        )}
                        <a
                          href={getFileDownloadUrl(file.path)}
                          download={file.path.split('/').pop() || file.path}
                          title={`Download ${file.path}`}
                          className="h-6 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] hover:border-[#0969da] dark:hover:border-[#0ebeff] text-[#181a1f] dark:text-[#f0f2f5] flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span className="hidden sm:inline">Download</span>
                        </a>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Rendered README.md Box */}
          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f8f9fb] dark:bg-[#18191e] border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-mono font-semibold">
                <BookOpen className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                <span>{readmeFile ? readmeFile.path : 'README.md'}</span>
              </div>
              {permissions.canWrite && (
                <button
                  type="button"
                  onClick={() => (readmeFile ? onOpenEditor(readmeFile.path) : onCreateReadme())}
                  className="text-xs text-[#0969da] dark:text-[#0ebeff] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  {readmeFile ? (
                    <>
                      <Edit3 className="w-3 h-3" />
                      <span>Edit README</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3" />
                      <span>Add README</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="p-5">
              {readmeFile ? (
                <SafeMarkdown content={readmeFile.content} />
              ) : (
                <div className="py-4 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                  No README.md file found in this repository.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Info Sidebar */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5c6370] dark:text-[#9b9ea8]">
              About
            </h2>
            <p className="text-xs leading-relaxed text-[#181a1f] dark:text-[#e1e4ea]">
              {repo.description || 'No description provided for this repository.'}
            </p>
            {topics.length > 0 && (
              <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                Topics: {topics.join(' · ')}
              </p>
            )}
            <div className="pt-2 border-t border-[#cfd5de] dark:border-[#2c303a] space-y-1.5 text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8] tabular-nums">
              <div className="flex justify-between">
                <span>Stars</span>
                <span className="text-[#181a1f] dark:text-[#f0f2f5]">{repo.stars_count}</span>
              </div>
              <div className="flex justify-between">
                <span>Forks</span>
                <span className="text-[#181a1f] dark:text-[#f0f2f5]">{repo.forks_count}</span>
              </div>
              <div className="flex justify-between">
                <span>Updated</span>
                <span className="text-[#181a1f] dark:text-[#f0f2f5]">
                  {formatRelativeTime(repo.updated_at)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5c6370] dark:text-[#9b9ea8]">
              Downloads &amp; Reference
            </h3>
            <div className="flex items-center gap-1.5">
              <code className="flex-1 px-2 py-1 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-[11px] font-mono truncate">
                {repo.owner_username}/{repo.name}
              </code>
              <button
                type="button"
                onClick={handleCopySlug}
                title="Copy repository path"
                className="h-7 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] hover:bg-[#e5e8ee] dark:hover:bg-[#2c303a] text-[11px] flex items-center gap-1 cursor-pointer"
              >
                {copiedSlug ? <Check className="w-3 h-3 text-[#47cf73]" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
            <a
              href={downloadZipUrl}
              download={`${repo.name}-${branch}.zip`}
              className="w-full h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] hover:bg-[#e5e8ee] dark:hover:bg-[#2c303a] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download {branch}.zip</span>
            </a>
          </div>

          {langBreakdown.length > 0 && (
            <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5c6370] dark:text-[#9b9ea8]">
                Languages
              </h3>
              <div className="h-2 w-full rounded-sm overflow-hidden flex bg-[#f1f3f6] dark:bg-[#131417]">
                {langBreakdown.map((item) => (
                  <div
                    key={item.lang}
                    style={{ width: `${item.pct}%`, backgroundColor: item.color }}
                    title={`${item.lang} ${item.pct}%`}
                  />
                ))}
              </div>
              <div className="space-y-1 text-[11px] font-mono">
                {langBreakdown.map((item) => (
                  <div key={item.lang} className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-sm"
                        style={{ backgroundColor: item.color }}
                      />
                      <span>{item.lang}</span>
                    </span>
                    <span className="text-[#5c6370] dark:text-[#9b9ea8] tabular-nums">
                      {item.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5c6370] dark:text-[#9b9ea8]">
              Contributors
            </h3>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate(`/profile/${repo.owner_username}`)}
                className="w-full flex items-center justify-between gap-2 text-xs hover:text-[#0969da] dark:hover:text-[#0ebeff] cursor-pointer"
              >
                <span className="font-mono truncate">@{repo.owner_username}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#f1f3f6] dark:bg-[#131417] text-[#5c6370] dark:text-[#9b9ea8]">
                  owner
                </span>
              </button>
              {collaborators
                .filter((c) => c.status === 'accepted')
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onNavigate(`/profile/${c.username}`)}
                    className="w-full flex items-center justify-between gap-2 text-xs hover:text-[#0969da] dark:hover:text-[#0ebeff] cursor-pointer"
                  >
                    <span className="font-mono truncate">@{c.username}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#f1f3f6] dark:bg-[#131417] text-[#5c6370] dark:text-[#9b9ea8]">
                      {c.role}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
