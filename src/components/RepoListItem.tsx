import React from 'react';
import { Bookmark, GitFork, Lock, Star } from 'lucide-react';
import { formatRelativeTime, LANGUAGE_COLORS, parseTopics } from '../lib/api';
import type { RepoSummary } from '../types';

interface RepoListItemProps {
  repo: RepoSummary;
  onNavigate: (path: string) => void;
  onStar: (owner: string, name: string) => void;
  onBookmark: (owner: string, name: string) => void;
  onFork: (owner: string, name: string) => void;
}

export const RepoListItem: React.FC<RepoListItemProps> = ({
  repo,
  onNavigate,
  onStar,
  onBookmark,
  onFork,
}) => {
  const topics = parseTopics(repo.topics);
  const langColor = LANGUAGE_COLORS[repo.language] || '#8b949e';
  const starred = Boolean(repo.is_starred);
  const bookmarked = Boolean(repo.is_bookmarked);

  return (
    <article className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-[#f8f9fb] dark:hover:bg-[#262832]/50 transition-colors">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate(`/profile/${repo.owner_username}`)}
            className="text-xs font-mono font-medium text-[#0969da] dark:text-[#0ebeff] hover:underline cursor-pointer"
          >
            {repo.owner_username}
          </button>
          <span className="text-[#5c6370] dark:text-[#9b9ea8]">/</span>
          <button
            type="button"
            onClick={() => onNavigate(`/repo/${repo.owner_username}/${repo.name}`)}
            className="text-sm font-mono font-bold text-[#0969da] dark:text-[#0ebeff] hover:underline truncate cursor-pointer"
          >
            {repo.name}
          </button>
          {Boolean(repo.is_featured) && (
            <span className="px-1.5 py-0.5 rounded bg-[#eab308]/20 text-[#9a6700] dark:text-[#eab308] font-mono text-[10px] font-bold">
              FEATURED
            </span>
          )}
          {repo.visibility === 'private' && (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
              <Lock className="w-3 h-3" />
              <span>private</span>
            </span>
          )}
        </div>

        {repo.description && (
          <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-1.5 leading-relaxed max-w-2xl">
            {repo.description}
          </p>
        )}

        <div className="mt-2 flex items-center flex-wrap gap-x-2.5 gap-y-1 text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: langColor }}
              aria-hidden="true"
            />
            <span>{repo.language}</span>
          </span>

          {topics.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{topics.slice(0, 3).join(', ')}</span>
            </>
          )}

          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{repo.stars_count} stars</span>

          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{repo.forks_count} forks</span>

          <span aria-hidden="true">·</span>
          <span>updated {formatRelativeTime(repo.updated_at)}</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onStar(repo.owner_username, repo.name)}
          className={`h-7 px-2.5 rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            starred
              ? 'border-[#eab308] bg-[#fff8c5] dark:bg-[#eab308]/15 text-[#9a6700] dark:text-[#eab308]'
              : 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a]'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${starred ? 'fill-current' : ''}`} />
          <span>{starred ? 'Starred' : 'Star'}</span>
          <span className="font-mono tabular-nums text-[11px] opacity-80">{repo.stars_count}</span>
        </button>

        <button
          type="button"
          onClick={() => onFork(repo.owner_username, repo.name)}
          title="Fork repository"
          className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <GitFork className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Fork</span>
        </button>

        <button
          type="button"
          onClick={() => onBookmark(repo.owner_username, repo.name)}
          title={bookmarked ? 'Remove bookmark' : 'Bookmark repository'}
          aria-label="Bookmark repository"
          className={`h-7 w-7 rounded border flex items-center justify-center cursor-pointer ${
            bookmarked
              ? 'border-[#0ebeff] bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff]'
              : 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-[#5c6370] dark:text-[#9b9ea8]'
          }`}
        >
          <Bookmark className={`w-3.5 h-3.5 ${bookmarked ? 'fill-current' : ''}`} />
        </button>
      </div>
    </article>
  );
};
