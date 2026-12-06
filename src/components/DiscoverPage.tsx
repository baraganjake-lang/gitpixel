import React, { useEffect, useState } from 'react';
import { ArrowRight, Code2, Compass, FolderPlus, Search, Star, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { RepoSummary, User } from '../types';
import { RepoListItem } from './RepoListItem';
import { UserAvatar } from './UserAvatar';

interface DeveloperSummary {
  id: number;
  username: string;
  display_name: string;
  avatar_url?: string;
  headline?: string;
  skills?: string[];
  status_text?: string;
  is_admin?: boolean;
  is_root_admin?: boolean;
  bio: string;
  location: string;
  followers_count: number;
  repos_count: number;
  is_following: number | boolean;
}

interface DiscoverPageProps {
  currentUser: User | null;
  onNavigate: (path: string) => void;
  onRequireAuth: () => void;
  onOpenNewRepo: () => void;
}

export const DiscoverPage: React.FC<DiscoverPageProps> = ({
  currentUser,
  onNavigate,
  onRequireAuth,
  onOpenNewRepo,
}) => {
  const [featuredRepos, setFeaturedRepos] = useState<RepoSummary[]>([]);
  const [trendingRepos, setTrendingRepos] = useState<RepoSummary[]>([]);
  const [recentRepos, setRecentRepos] = useState<RepoSummary[]>([]);
  const [developers, setDevelopers] = useState<DeveloperSummary[]>([]);
  const [stats, setStats] = useState<{ publicRepos: number; developers: number; commits: number }>({
    publicRepos: 0,
    developers: 0,
    commits: 0,
  });
  const [activeTab, setActiveTab] = useState<'featured' | 'trending' | 'recent'>('trending');
  const [quickQuery, setQuickQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const loadDiscover = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{
        featuredRepos?: RepoSummary[];
        trendingRepos: RepoSummary[];
        recentRepos: RepoSummary[];
        developers: DeveloperSummary[];
        stats?: { publicRepos: number; developers: number; commits: number };
      }>('/api/discover');
      setFeaturedRepos(data.featuredRepos || []);
      setTrendingRepos(data.trendingRepos);
      setRecentRepos(data.recentRepos);
      setDevelopers(data.developers);
      if (data.stats) setStats(data.stats);
      if ((data.featuredRepos || []).length > 0) {
        setActiveTab((prev) => (prev === 'trending' ? 'trending' : prev));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDiscover();
  }, [currentUser?.id]);

  const handleStar = async (owner: string, name: string) => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`/api/repos/${owner}/${name}/star`, { method: 'POST' });
    loadDiscover();
  };

  const handleBookmark = async (owner: string, name: string) => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`/api/repos/${owner}/${name}/bookmark`, { method: 'POST' });
    loadDiscover();
  };

  const handleFork = async (owner: string, name: string) => {
    if (!currentUser) return onRequireAuth();
    const res = await apiRequest<{ owner: string; name: string }>(
      `/api/repos/${owner}/${name}/fork`,
      { method: 'POST' }
    );
    onNavigate(`/repo/${res.owner}/${res.name}`);
  };

  const handleFollow = async (username: string) => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`/api/users/${username}/follow`, { method: 'POST' });
    loadDiscover();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate(`/search?q=${encodeURIComponent(quickQuery.trim())}`);
  };

  const displayedRepos =
    activeTab === 'featured'
      ? featuredRepos
      : activeTab === 'trending'
        ? trendingRepos
        : recentRepos;
  const otherDevelopers = developers.filter((d) => d.id !== currentUser?.id);

  return (
    <div className="max-w-[1240px] mx-auto px-4 lg:px-6 py-6">
      <section className="pb-5 border-b border-[#cfd5de] dark:border-[#2c303a] flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-lg font-semibold tracking-tight">Explore repositories</h1>
          <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-0.5">
            Public repositories, developer profiles, and downloadable code archives on gitpixel.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] tabular-nums">
            <span>{stats.publicRepos} public repos</span>
            <span>·</span>
            <span>{stats.developers} developers</span>
            <span>·</span>
            <span>{stats.commits} commits</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Search repos or @people..."
              className="h-8 w-52 sm:w-64 pl-8 pr-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] text-xs font-mono focus:outline-none focus:border-[#0ebeff]"
            />
          </form>
          <button
            type="button"
            onClick={onOpenNewRepo}
            className="h-8 px-3 rounded bg-[#238636] hover:bg-[#2ea043] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            New repository
          </button>
        </div>
      </section>

      {featuredRepos.length > 0 && activeTab !== 'featured' && (
        <section className="mt-5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Star className="w-3.5 h-3.5 text-[#eab308] fill-current" />
              <span>Featured Repositories</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('featured')}
              className="text-xs font-mono text-[#0969da] dark:text-[#0ebeff] hover:underline cursor-pointer"
            >
              View all ({featuredRepos.length})
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {featuredRepos.slice(0, 3).map((repo) => (
              <button
                key={repo.id}
                type="button"
                onClick={() => onNavigate(`/repo/${repo.owner_username}/${repo.name}`)}
                className="text-left p-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] hover:border-[#0ebeff] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold text-[#0969da] dark:text-[#0ebeff] truncate">
                    {repo.owner_username}/{repo.name}
                  </span>
                  <span className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] tabular-nums shrink-0">
                    {repo.stars_count} stars
                  </span>
                </div>
                {repo.description && (
                  <p className="text-[11px] text-[#5c6370] dark:text-[#9b9ea8] mt-1 line-clamp-2">
                    {repo.description}
                  </p>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1 p-0.5 rounded bg-[#e8ebf0] dark:bg-[#18191e] border border-[#cfd5de] dark:border-[#2c303a]">
              {featuredRepos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('featured')}
                  className={`h-7 px-3 rounded-sm text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'featured'
                      ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5]'
                      : 'text-[#5c6370] dark:text-[#9b9ea8]'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" />
                  <span>Featured</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('trending')}
                className={`h-7 px-3 rounded-sm text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'trending'
                    ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5]'
                    : 'text-[#5c6370] dark:text-[#9b9ea8]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Popular</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('recent')}
                className={`h-7 px-3 rounded-sm text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'recent'
                    ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5]'
                    : 'text-[#5c6370] dark:text-[#9b9ea8]'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Recently updated</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/search')}
              className="text-xs font-mono text-[#0969da] dark:text-[#0ebeff] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>All repositories</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2].map((i) => (
                  <div key={i} className="h-14 rounded bg-[#f1f3f6] dark:bg-[#131417] animate-pulse" />
                ))}
              </div>
            ) : displayedRepos.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <FolderPlus className="w-6 h-6 text-[#5c6370] dark:text-[#9b9ea8] mx-auto" />
                <div>
                  <p className="text-sm font-semibold">No public repositories yet</p>
                  <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-1">
                    Create a repository to get started.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenNewRepo}
                  className="h-8 px-4 rounded bg-[#238636] hover:bg-[#2ea043] text-white text-xs font-semibold cursor-pointer"
                >
                  New repository
                </button>
              </div>
            ) : (
              displayedRepos.map((repo) => (
                <RepoListItem
                  key={repo.id}
                  repo={repo}
                  onNavigate={onNavigate}
                  onStar={handleStar}
                  onBookmark={handleBookmark}
                  onFork={handleFork}
                />
              ))
            )}
          </div>
        </div>

        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26]">
            <div className="px-4 py-2.5 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#18191e] flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
              <h2 className="text-xs font-semibold">Community Developers</h2>
            </div>

            <div className="divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
              {otherDevelopers.length === 0 ? (
                <div className="p-4 text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                  No other users registered yet.
                </div>
              ) : (
                otherDevelopers.map((dev) => {
                  const following = Boolean(dev.is_following);
                  return (
                    <div key={dev.id} className="p-3.5 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <UserAvatar
                          avatarUrl={dev.avatar_url}
                          name={dev.username}
                          className="w-8 h-8 rounded-sm object-cover text-xs"
                        />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onNavigate(`/profile/${dev.username}`)}
                            className="text-xs font-semibold hover:text-[#0969da] dark:hover:text-[#0ebeff] truncate block cursor-pointer text-left"
                          >
                            {dev.display_name}
                          </button>
                          <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] truncate">
                            @{dev.username}
                          </p>
                        {dev.headline && (
                          <p className="text-[11px] text-[#181a1f] dark:text-[#e1e4ea] mt-1 truncate">
                            {dev.headline}
                          </p>
                        )}
                        {dev.status_text && (
                          <p className="text-[11px] font-mono text-[#0969da] dark:text-[#0ebeff] mt-0.5 truncate">
                            Status: {dev.status_text}
                          </p>
                        )}
                        {Array.isArray(dev.skills) && dev.skills.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {dev.skills.slice(0, 3).map((skill) => (
                              <span
                                key={skill}
                                className="px-1.5 py-0.5 rounded bg-[#f1f3f6] dark:bg-[#131417] border border-[#cfd5de] dark:border-[#2c303a] font-mono text-[10px]"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] mt-1.5 tabular-nums">
                          {dev.followers_count} followers · {dev.repos_count} repos
                        </p>
                      </div>
                    </div>

                      <button
                        type="button"
                        onClick={() => handleFollow(dev.username)}
                        className={`h-7 px-2.5 rounded border text-xs font-medium shrink-0 cursor-pointer ${
                          following
                            ? 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a]'
                            : 'border-[#cfd5de] dark:border-[#2c303a] text-[#0969da] dark:text-[#0ebeff]'
                        }`}
                      >
                        {following ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-4">
            <h3 className="text-xs font-semibold mb-2">Filter by technology</h3>
            <div className="flex flex-wrap gap-1.5">
              {['HTML/CSS/JS', 'TypeScript', 'Canvas 2D', 'Python', 'Lua', 'Algorithms', 'APIs'].map(
                (topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => onNavigate(`/search?topic=${encodeURIComponent(topic)}`)}
                    className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono hover:border-[#0ebeff] transition-colors cursor-pointer"
                  >
                    {topic}
                  </button>
                )
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
