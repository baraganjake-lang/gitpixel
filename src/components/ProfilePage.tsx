import React, { useEffect, useState } from 'react';
import { BookMarked, Edit3, FolderGit2, Globe, MapPin, Star, Upload, Users, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { RepoSummary, User } from '../types';
import { RepoListItem } from './RepoListItem';
import { UserAvatar } from './UserAvatar';

interface ProfileData {
  profile: User & {
    followersCount: number;
    followingCount: number;
    isFollowing: boolean;
    isSelf: boolean;
  };
  repositories: RepoSummary[];
  starredRepositories: RepoSummary[];
  bookmarkedRepositories: RepoSummary[];
  followers: Array<{
    id: number;
    username: string;
    display_name: string;
    headline?: string;
    bio: string;
    is_admin?: boolean;
    is_root_admin?: boolean;
  }>;
  following: Array<{
    id: number;
    username: string;
    display_name: string;
    headline?: string;
    bio: string;
    is_admin?: boolean;
    is_root_admin?: boolean;
  }>;
}

interface ProfilePageProps {
  username: string;
  initialTab?: string;
  currentUser: User | null;
  onNavigate: (path: string) => void;
  onRequireAuth: () => void;
  onProfileUpdated: (user: User) => void;
  onOpenNewRepo: () => void;
}

const PRESET_BANNERS = [
  '/src/assets/images/banner_slate_grid_1796336692483.jpg',
  '/src/assets/images/banner_topo_dark_1796336693361.jpg',
];

export const ProfilePage: React.FC<ProfilePageProps> = ({
  username,
  initialTab = 'repos',
  currentUser,
  onNavigate,
  onRequireAuth,
  onProfileUpdated,
  onOpenNewRepo,
}) => {
  const [data, setData] = useState<ProfileData | null>(null);
  const [tab, setTab] = useState<'repos' | 'stars' | 'bookmarks' | 'followers' | 'following'>('repos');
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [headline, setHeadline] = useState('');
  const [statusText, setStatusText] = useState('');
  const [skillsInput, setSkillsInput] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [website, setWebsite] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [saveError, setSaveError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadProfile = async () => {
    setLoadError('');
    try {
      const res = await apiRequest<ProfileData>(`/api/users/${encodeURIComponent(username)}`);
      setData(res);
      setDisplayName(res.profile.display_name);
      setHeadline(res.profile.headline || '');
      setStatusText(res.profile.status_text || '');
      setSkillsInput(Array.isArray(res.profile.skills) ? res.profile.skills.join(', ') : '');
      setBio(res.profile.bio);
      setLocation(res.profile.location);
      setWebsite(res.profile.website);
      setBannerUrl(res.profile.banner_url);
      setAvatarUrl(res.profile.avatar_url || '');
    } catch (err) {
      setData(null);
      setLoadError(err instanceof Error ? err.message : 'Profile not found.');
    }
  };

  useEffect(() => {
    loadProfile();
  }, [username, currentUser?.id]);

  useEffect(() => {
    if (
      initialTab === 'bookmarks' ||
      initialTab === 'stars' ||
      initialTab === 'followers' ||
      initialTab === 'following'
    ) {
      setTab(initialTab);
    } else {
      setTab('repos');
    }
  }, [initialTab]);

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setSaveError('Image must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setter(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    setSaving(true);
    try {
      const skills = skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);
      const res = await apiRequest<{ user: User }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: displayName,
          headline,
          status_text: statusText,
          skills,
          bio,
          location,
          website,
          banner_url: bannerUrl,
          avatar_url: avatarUrl,
        }),
      });
      onProfileUpdated(res.user);
      setEditing(false);
      loadProfile();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleFollowToggle = async () => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`/api/users/${username}/follow`, { method: 'POST' });
    loadProfile();
  };

  const handleStar = async (owner: string, name: string) => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`/api/repos/${owner}/${name}/star`, { method: 'POST' });
    loadProfile();
  };

  const handleBookmark = async (owner: string, name: string) => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`/api/repos/${owner}/${name}/bookmark`, { method: 'POST' });
    loadProfile();
  };

  const handleFork = async (owner: string, name: string) => {
    if (!currentUser) return onRequireAuth();
    const res = await apiRequest<{ owner: string; name: string }>(
      `/api/repos/${owner}/${name}/fork`,
      { method: 'POST' }
    );
    onNavigate(`/repo/${res.owner}/${res.name}`);
  };

  if (loadError) {
    return (
      <div className="max-w-[600px] mx-auto px-4 py-12">
        <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-[#181a1f] dark:text-[#f0f2f5]">{loadError}</p>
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

  if (!data) {
    return (
      <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-8">
        <div className="h-44 rounded-md bg-[#f6f8fa] dark:bg-[#161b22] animate-pulse" />
      </div>
    );
  }

  const { profile } = data;
  const activeRepos =
    tab === 'stars'
      ? data.starredRepositories
      : tab === 'bookmarks'
        ? data.bookmarkedRepositories
        : data.repositories;

  return (
    <div className="max-w-[1200px] mx-auto px-4 lg:px-8 py-6">
      <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] overflow-hidden">
        <div className="h-40 sm:h-48 w-full bg-[#161b22] relative overflow-hidden">
          {profile.banner_url ? (
            <img
              src={profile.banner_url}
              alt={`${profile.username} profile banner`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-[#21262d]" />
          )}
        </div>

        <div className="px-6 py-5 relative">
          <div className="absolute -top-10 left-6">
            <UserAvatar
              avatarUrl={profile.avatar_url}
              name={profile.username}
              className="w-20 h-20 rounded-md border-2 border-white dark:border-[#1e1f26] shadow-sm object-cover text-2xl font-bold"
            />
          </div>
          <div className="pt-8 sm:pt-0 sm:pl-24 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-display font-bold text-[#1f2328] dark:text-[#e6edf3]">
                  {profile.display_name}
                </h1>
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
              <p className="text-sm text-[#656d76] dark:text-[#8b949e] font-mono">
                @{profile.username}
              </p>
              {profile.headline && (
                <p className="mt-1 text-sm font-medium text-[#1f2328] dark:text-[#e6edf3]">
                  {profile.headline}
                </p>
              )}
              {profile.status_text && (
                <p className="mt-1 text-xs font-mono text-[#0969da] dark:text-[#0ebeff]">
                  Status: {profile.status_text}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              {profile.isSelf ? (
                <>
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="h-8 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f6f8fa] dark:bg-[#21262d] text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#eaeef2] dark:hover:bg-[#30363d] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenNewRepo}
                    className="h-8 px-3 rounded-md bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold hover:bg-[#1a7f37] dark:hover:bg-[#2ea043] cursor-pointer"
                  >
                    New repository
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleFollowToggle}
                  className={`h-8 px-4 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                    profile.isFollowing
                      ? 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f6f8fa] dark:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3]'
                      : 'border-transparent bg-[#1f883d] dark:bg-[#238636] text-white hover:bg-[#1a7f37] dark:hover:bg-[#2ea043]'
                  }`}
                >
                  {profile.isFollowing ? 'Following' : 'Follow'}
                </button>
              )}
            </div>
          </div>

          {profile.bio && (
            <p className="mt-4 text-sm text-[#1f2328] dark:text-[#e6edf3] max-w-2xl leading-relaxed">
              {profile.bio}
            </p>
          )}

          {Array.isArray(profile.skills) && profile.skills.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {profile.skills.map((skill) => (
                <span
                  key={skill}
                  className="px-2 py-0.5 rounded bg-[#f6f8fa] dark:bg-[#131417] border border-[#cfd5de] dark:border-[#2c303a] font-mono text-[11px]"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 flex items-center flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#656d76] dark:text-[#8b949e]">
            <button
              type="button"
              onClick={() => setTab('followers')}
              className="hover:text-[#0969da] dark:hover:text-[#58a6ff] flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] tabular-nums">
                {profile.followersCount}
              </span>
              <span>followers</span>
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setTab('following')}
              className="hover:text-[#0969da] dark:hover:text-[#58a6ff] cursor-pointer"
            >
              <span className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] tabular-nums">
                {profile.followingCount}
              </span>{' '}
              following
            </button>

            {profile.location && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{profile.location}</span>
                </span>
              </>
            )}

            {profile.website && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={profile.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#0969da] dark:text-[#58a6ff] hover:underline"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{profile.website.replace(/^https?:\/\//, '')}</span>
                </a>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab('repos')}
          className={`px-3 py-2 text-xs font-medium border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
            tab === 'repos'
              ? 'border-[#fd8c73] dark:border-[#f78166] text-[#1f2328] dark:text-[#e6edf3]'
              : 'border-transparent text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
          }`}
        >
          <FolderGit2 className="w-3.5 h-3.5" />
          <span>Repositories</span>
          <span className="font-mono tabular-nums text-[11px] opacity-75">
            {data.repositories.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab('stars')}
          className={`px-3 py-2 text-xs font-medium border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
            tab === 'stars'
              ? 'border-[#fd8c73] dark:border-[#f78166] text-[#1f2328] dark:text-[#e6edf3]'
              : 'border-transparent text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          <span>Stars</span>
          <span className="font-mono tabular-nums text-[11px] opacity-75">
            {data.starredRepositories.length}
          </span>
        </button>

        {profile.isSelf && (
          <button
            type="button"
            onClick={() => setTab('bookmarks')}
            className={`px-3 py-2 text-xs font-medium border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'bookmarks'
                ? 'border-[#fd8c73] dark:border-[#f78166] text-[#1f2328] dark:text-[#e6edf3]'
                : 'border-transparent text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5" />
            <span>Bookmarks</span>
            <span className="font-mono tabular-nums text-[11px] opacity-75">
              {data.bookmarkedRepositories.length}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setTab('followers')}
          className={`px-3 py-2 text-xs font-medium border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
            tab === 'followers'
              ? 'border-[#fd8c73] dark:border-[#f78166] text-[#1f2328] dark:text-[#e6edf3]'
              : 'border-transparent text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
          }`}
        >
          <span>Followers</span>
          <span className="font-mono tabular-nums text-[11px] opacity-75">
            {data.followers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab('following')}
          className={`px-3 py-2 text-xs font-medium border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
            tab === 'following'
              ? 'border-[#fd8c73] dark:border-[#f78166] text-[#1f2328] dark:text-[#e6edf3]'
              : 'border-transparent text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
          }`}
        >
          <span>Following</span>
          <span className="font-mono tabular-nums text-[11px] opacity-75">
            {data.following.length}
          </span>
        </button>
      </div>

      <div className="mt-4">
        {tab === 'followers' || tab === 'following' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(tab === 'followers' ? data.followers : data.following).map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onNavigate(`/profile/${u.username}`)}
                className="p-3.5 text-left rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                      {u.display_name}
                    </p>
                    {u.is_root_admin ? (
                      <span className="px-1 py-0.2 rounded bg-[#8957e5]/15 text-[#8957e5] dark:text-[#bc8cff] font-mono text-[9px] font-bold">
                        ROOT
                      </span>
                    ) : u.is_admin ? (
                      <span className="px-1 py-0.2 rounded bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff] font-mono text-[9px] font-bold">
                        ADMIN
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] truncate">
                    @{u.username}
                  </p>
                  {u.headline && (
                    <p className="text-[11px] text-[#1f2328] dark:text-[#e6edf3] mt-1 truncate">
                      {u.headline}
                    </p>
                  )}
                  {u.bio && (
                    <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] mt-1 line-clamp-2">
                      {u.bio}
                    </p>
                  )}
                </div>
              </button>
            ))}
            {(tab === 'followers' ? data.followers : data.following).length === 0 && (
              <p className="text-xs text-[#656d76] dark:text-[#8b949e] py-6">
                No users to display here yet.
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] divide-y divide-[#d0d7de] dark:divide-[#30363d]">
            {activeRepos.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#656d76] dark:text-[#8b949e]">
                No repositories in this section yet.
              </div>
            ) : (
              activeRepos.map((repo) => (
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
        )}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#161b22] shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="px-4 py-3 border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                Edit profile
              </h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="p-1 text-[#656d76] dark:text-[#8b949e] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="p-4 space-y-4">
              {saveError && (
                <div className="px-3 py-2 rounded border border-[#cf222e]/40 text-xs text-[#cf222e] dark:text-[#ff7b72]">
                  {saveError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1.5">
                  Profile avatar
                </label>
                <div className="flex items-center gap-3">
                  <UserAvatar
                    avatarUrl={avatarUrl}
                    name={username}
                    className="w-12 h-12 rounded-md object-cover border border-[#cfd5de] dark:border-[#2c303a]"
                  />
                  <div className="flex items-center gap-2">
                    <label className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f6f8fa] dark:bg-[#21262d] text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>Upload avatar</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e, setAvatarUrl)}
                      />
                    </label>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl('')}
                        className="h-7 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs text-[#cf222e] dark:text-[#ff7b72] cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1.5">
                  Profile banner
                </label>
                <div className="space-y-2">
                  <div className="h-20 w-full rounded-md overflow-hidden border border-[#cfd5de] dark:border-[#2c303a]">
                    {bannerUrl && (
                      <img src={bannerUrl} alt="Banner preview" className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {PRESET_BANNERS.map((url, idx) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() => setBannerUrl(url)}
                        className={`h-7 px-2.5 rounded border text-xs cursor-pointer ${
                          bannerUrl === url
                            ? 'border-[#0969da] text-[#0969da] dark:text-[#58a6ff]'
                            : 'border-[#cfd5de] dark:border-[#2c303a] text-[#656d76] dark:text-[#8b949e]'
                        }`}
                      >
                        Preset {idx + 1}
                      </button>
                    ))}
                    <label className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f6f8fa] dark:bg-[#21262d] text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>Upload banner</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e, setBannerUrl)}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                  Display name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs text-[#1f2328] dark:text-[#e6edf3]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                    Headline
                  </label>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="Systems Engineer, Shader Dev..."
                    className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs text-[#1f2328] dark:text-[#e6edf3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                    Status
                  </label>
                  <input
                    type="text"
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder="Shipping v2.0..."
                    className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs text-[#1f2328] dark:text-[#e6edf3]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                  Skills / Tech Stack (comma-separated)
                </label>
                <input
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  placeholder="TypeScript, WebGL, Rust, Python"
                  className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs font-mono text-[#1f2328] dark:text-[#e6edf3]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                  Bio
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Write a short bio..."
                  className="w-full p-2.5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs text-[#1f2328] dark:text-[#e6edf3]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="City, Country"
                    className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs text-[#1f2328] dark:text-[#e6edf3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                    Website
                  </label>
                  <input
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://example.dev"
                    className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs text-[#1f2328] dark:text-[#e6edf3]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#cfd5de] dark:border-[#2c303a]">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="h-8 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-8 px-4 rounded-md bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-semibold cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
