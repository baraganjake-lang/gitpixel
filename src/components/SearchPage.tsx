import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  GitFork,
  Globe,
  MapPin,
  Search,
  SlidersHorizontal,
  Star,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ProfileSearchResult, RepoSummary, User } from '../types';
import { RepoListItem } from './RepoListItem';

interface SearchPageProps {
  currentUser: User | null;
  initialQuery?: string;
  initialTopic?: string;
  onNavigate: (path: string) => void;
  onRequireAuth: () => void;
}

const LANGUAGES = [
  'All',
  'JavaScript',
  'TypeScript',
  'Python',
  'HTML',
  'CSS',
  'Lua',
  'Java',
  'C++',
  'C#',
  'PHP',
  'Markdown',
];

const TOPICS = [
  'All',
  'HTML/CSS/JS',
  'Canvas 2D',
  'Algorithms',
  'APIs',
  'CLI Tools',
  'Design Systems',
  'Game Engines',
  'State Management',
];

export const SearchPage: React.FC<SearchPageProps> = ({
  currentUser,
  initialQuery = '',
  initialTopic = 'All',
  onNavigate,
  onRequireAuth,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [searchScope, setSearchScope] = useState<'all' | 'people' | 'repos'>('all');
  const [language, setLanguage] = useState('All');
  const [topic, setTopic] = useState(initialTopic || 'All');
  const [sort, setSort] = useState<'popular' | 'trending' | 'updated' | 'forks'>('popular');
  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [profiles, setProfiles] = useState<ProfileSearchResult[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchResults = async () => {
    setLoading(true);
    try {
      const repoParams = new URLSearchParams();
      if (query.trim()) repoParams.set('q', query.trim());
      if (language !== 'All') repoParams.set('language', language);
      if (topic !== 'All') repoParams.set('topic', topic);
      repoParams.set('sort', sort);

      const userParams = new URLSearchParams();
      if (query.trim()) userParams.set('q', query.trim());

      const [repoData, userData] = await Promise.all([
        apiRequest<{ repositories: RepoSummary[] }>(
          `/api/repos/search?${repoParams.toString()}`
        ),
        apiRequest<{ users: ProfileSearchResult[] }>(
          `/api/users/search?${userParams.toString()}`
        ),
      ]);

      setRepos(repoData.repositories);
      setProfiles(userData.users);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (initialTopic) setTopic(initialTopic);
  }, [initialTopic]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchResults();
    }, 150);
    return () => clearTimeout(timer);
  }, [query, language, topic, sort, currentUser?.id]);

  const handleStar = async (owner: string, name: string) => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`/api/repos/${owner}/${name}/star`, { method: 'POST' });
    fetchResults();
  };

  const handleBookmark = async (owner: string, name: string) => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`/api/repos/${owner}/${name}/bookmark`, { method: 'POST' });
    fetchResults();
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
    fetchResults();
  };

  const showPeopleSection =
    searchScope === 'people' ||
    (searchScope === 'all' && (query.trim().length > 0 || profiles.length > 0));
  const showReposSection = searchScope === 'repos' || searchScope === 'all';

  return (
    <div className="max-w-[1240px] mx-auto px-4 lg:px-6 py-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#cfd5de] dark:border-[#2c303a]">
        <div>
          <h1 className="text-xl font-display font-bold">Search repositories &amp; profiles</h1>
          <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-1">
            Find people, inspect their published repositories, or filter codebases by language and topic.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search @username, display name, or repo..."
              className="h-8 w-64 sm:w-80 pl-8 pr-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] text-xs font-mono focus:outline-none focus:border-[#0ebeff]"
            />
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            aria-label="Sort repositories"
            className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] text-xs font-medium cursor-pointer"
          >
            <option value="popular">Sort: Most stars</option>
            <option value="trending">Sort: Trending</option>
            <option value="updated">Sort: Recently updated</option>
            <option value="forks">Sort: Most forked</option>
          </select>
        </div>
      </div>

      {/* Scope Tabs */}
      <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 p-0.5 rounded bg-[#e8ebf0] dark:bg-[#18191e] border border-[#cfd5de] dark:border-[#2c303a]">
          <button
            type="button"
            onClick={() => setSearchScope('all')}
            className={`h-7 px-3 rounded-sm text-xs font-medium cursor-pointer ${
              searchScope === 'all'
                ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5]'
                : 'text-[#5c6370] dark:text-[#9b9ea8]'
            }`}
          >
            All ({profiles.length + repos.length})
          </button>
          <button
            type="button"
            onClick={() => setSearchScope('people')}
            className={`h-7 px-3 rounded-sm text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
              searchScope === 'people'
                ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5]'
                : 'text-[#5c6370] dark:text-[#9b9ea8]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>People &amp; Profiles ({profiles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSearchScope('repos')}
            className={`h-7 px-3 rounded-sm text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
              searchScope === 'repos'
                ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5]'
                : 'text-[#5c6370] dark:text-[#9b9ea8]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Repositories ({repos.length})</span>
          </button>
        </div>

        {(query || language !== 'All' || topic !== 'All') && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setLanguage('All');
              setTopic('All');
            }}
            className="text-xs text-[#0969da] dark:text-[#0ebeff] hover:underline cursor-pointer"
          >
            Clear filters
          </button>
        )}
      </div>

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 space-y-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold mb-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
              <span>Languages</span>
            </div>
            <div className="space-y-0.5">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-mono transition-colors cursor-pointer ${
                    language === lang
                      ? 'bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff] font-semibold'
                      : 'text-[#5c6370] dark:text-[#9b9ea8] hover:bg-[#e8ebf0] dark:hover:bg-[#1e1f26]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#cfd5de] dark:border-[#2c303a]">
            <p className="text-xs font-semibold mb-2">Technologies</p>
            <div className="space-y-0.5">
              {TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopic(t)}
                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-mono transition-colors cursor-pointer ${
                    topic === t
                      ? 'bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff] font-semibold'
                      : 'text-[#5c6370] dark:text-[#9b9ea8] hover:bg-[#e8ebf0] dark:hover:bg-[#1e1f26]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </aside>

        <div className="lg:col-span-9 space-y-6">
          {/* PEOPLE & PROFILES SECTION */}
          {showPeopleSection && (
            <section className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                <span className="font-mono font-semibold text-[#181a1f] dark:text-[#f0f2f5] flex items-center gap-1.5">
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>
                    {loading
                      ? 'Searching profiles...'
                      : `${profiles.length} ${profiles.length === 1 ? 'profile' : 'profiles'}`}
                  </span>
                </span>
              </div>

              {loading ? (
                <div className="h-32 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] animate-pulse" />
              ) : profiles.length === 0 ? (
                <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-8 text-center">
                  <p className="text-sm font-medium">No profiles match your search</p>
                  <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-1">
                    Try searching by username or display name.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {profiles.map((profile) => {
                    const isSelf = currentUser?.id === profile.id;
                    return (
                      <article
                        key={profile.id}
                        className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] overflow-hidden"
                      >
                        {/* Profile Banner */}
                        <div className="h-24 bg-[#e4e8ef] dark:bg-[#14161c] border-b border-[#cfd5de] dark:border-[#2c303a] relative overflow-hidden">
                          {profile.banner_url ? (
                            <img
                              src={profile.banner_url}
                              alt={`${profile.username} banner`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-[#e8ebf0] dark:bg-[#18191e]" />
                          )}
                        </div>

                        {/* Display Name, Username, Badges, Headline & Actions */}
                        <div className="px-4 py-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => onNavigate(`/profile/${profile.username}`)}
                                  className="text-base font-bold text-[#181a1f] dark:text-[#f0f2f5] hover:text-[#0969da] dark:hover:text-[#0ebeff] truncate cursor-pointer text-left"
                                >
                                  {profile.display_name}
                                </button>
                                {profile.is_root_admin ? (
                                  <span className="px-1.5 py-0.5 rounded bg-[#8957e5]/15 text-[#8957e5] dark:text-[#bc8cff] font-mono text-[10px] font-bold">
                                    ROOT ADMIN
                                  </span>
                                ) : profile.is_admin ? (
                                  <span className="px-1.5 py-0.5 rounded bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff] font-mono text-[10px] font-bold">
                                    ADMIN
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8] truncate">
                                @{profile.username}
                              </p>
                              {profile.headline && (
                                <p className="text-xs font-medium text-[#181a1f] dark:text-[#e1e4ea] mt-1">
                                  {profile.headline}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {!isSelf && (
                                <button
                                  type="button"
                                  onClick={() => handleFollow(profile.username)}
                                  className={`h-7 px-3 rounded border text-xs font-medium cursor-pointer ${
                                    profile.is_following
                                      ? 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a]'
                                      : 'border-[#238636] bg-[#238636] text-white hover:bg-[#2ea043]'
                                  }`}
                                >
                                  {profile.is_following ? 'Following' : 'Follow'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onNavigate(`/profile/${profile.username}`)}
                                className="h-7 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] hover:bg-[#e5e8ee] dark:hover:bg-[#3a3f4b] text-xs font-medium cursor-pointer"
                              >
                                View profile
                              </button>
                            </div>
                          </div>

                          {profile.bio && (
                            <p className="mt-2.5 text-xs text-[#181a1f] dark:text-[#e1e4ea] leading-relaxed">
                              {profile.bio}
                            </p>
                          )}

                          {profile.status_text && (
                            <p className="mt-1.5 text-[11px] font-mono text-[#0969da] dark:text-[#0ebeff]">
                              Status: {profile.status_text}
                            </p>
                          )}

                          {Array.isArray(profile.skills) && profile.skills.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {profile.skills.map((skill) => (
                                <span
                                  key={skill}
                                  className="px-2 py-0.5 rounded bg-[#f1f3f6] dark:bg-[#131417] border border-[#cfd5de] dark:border-[#2c303a] font-mono text-[10px]"
                                >
                                  {skill}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                            <span>{profile.followers_count} followers</span>
                            <span>{profile.repositories.length} published repositories</span>
                            {profile.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3" />
                                <span>{profile.location}</span>
                              </span>
                            )}
                          </div>

                          {/* All Published Repositories by this Profile */}
                          <div className="mt-3 pt-3 border-t border-[#cfd5de] dark:border-[#2c303a]">
                            <p className="text-[11px] font-mono font-semibold uppercase text-[#5c6370] dark:text-[#9b9ea8] mb-2">
                              Published repositories ({profile.repositories.length})
                            </p>
                            {profile.repositories.length === 0 ? (
                              <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                                No public repositories published yet.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                {profile.repositories.map((repo) => (
                                  <div
                                    key={repo.id}
                                    className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] p-3 flex flex-col justify-between gap-2"
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-2">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onNavigate(`/repo/${repo.owner_username}/${repo.name}`)
                                          }
                                          className="text-xs font-mono font-semibold text-[#0969da] dark:text-[#0ebeff] hover:underline truncate cursor-pointer text-left"
                                        >
                                          {repo.name}
                                        </button>
                                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#5c6370] dark:text-[#9b9ea8] shrink-0">
                                          <Globe className="w-3 h-3" />
                                          <span>public</span>
                                        </span>
                                      </div>
                                      {repo.description && (
                                        <p className="text-[11px] text-[#5c6370] dark:text-[#9b9ea8] mt-1 line-clamp-2">
                                          {repo.description}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                                      <span>{repo.language}</span>
                                      <div className="flex items-center gap-3 tabular-nums">
                                        <button
                                          type="button"
                                          onClick={() => handleStar(repo.owner_username, repo.name)}
                                          className={`inline-flex items-center gap-1 hover:text-[#181a1f] dark:hover:text-[#f0f2f5] cursor-pointer ${
                                            repo.is_starred
                                              ? 'text-[#9a6700] dark:text-[#eab308]'
                                              : ''
                                          }`}
                                        >
                                          <Star
                                            className={`w-3 h-3 ${
                                              repo.is_starred ? 'fill-current' : ''
                                            }`}
                                          />
                                          <span>{repo.stars_count}</span>
                                        </button>
                                        <span className="inline-flex items-center gap-1">
                                          <GitFork className="w-3 h-3" />
                                          <span>{repo.forks_count}</span>
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* REPOSITORIES SECTION */}
          {showReposSection && (
            <section>
              <div className="mb-3 flex items-center justify-between text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                <span className="font-mono font-semibold text-[#181a1f] dark:text-[#f0f2f5] tabular-nums">
                  {loading ? 'Searching repositories...' : `${repos.length} repositories`}
                </span>
              </div>

              <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
                {loading ? (
                  <div className="p-6 space-y-3">
                    {[1, 2].map((i) => (
                      <div
                        key={i}
                        className="h-14 rounded bg-[#f1f3f6] dark:bg-[#131417] animate-pulse"
                      />
                    ))}
                  </div>
                ) : repos.length === 0 ? (
                  <div className="p-10 text-center">
                    <p className="text-sm font-medium">No repositories match your filters</p>
                    <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-1">
                      Create a public repository or clear filters to browse all repositories.
                    </p>
                  </div>
                ) : (
                  repos.map((repo) => (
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
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
