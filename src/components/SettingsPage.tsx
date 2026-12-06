import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  KeyRound,
  LogOut,
  Moon,
  Palette,
  Sun,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { apiRequest } from '../lib/api';
import type { User } from '../types';

interface SettingsPageProps {
  user: User;
  theme: 'light' | 'dark';
  firebaseUser: FirebaseUser | null;
  onSetTheme: (theme: 'light' | 'dark') => void;
  onProfileUpdated: (user: User) => void;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

const PRESET_BANNERS = [
  '/src/assets/images/banner_slate_grid_1796336692483.jpg',
  '/src/assets/images/banner_topo_dark_1796336693361.jpg',
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  user,
  theme,
  firebaseUser,
  onSetTheme,
  onProfileUpdated,
  onConnectGoogle,
  onDisconnectGoogle,
  onNavigate,
  onLogout,
}) => {
  const [section, setSection] = useState<'profile' | 'appearance' | 'account' | 'firebase'>(
    'profile'
  );

  // Profile fields
  const [displayName, setDisplayName] = useState(user.display_name);
  const [headline, setHeadline] = useState(user.headline || '');
  const [statusText, setStatusText] = useState(user.status_text || '');
  const [skillsInput, setSkillsInput] = useState(
    Array.isArray(user.skills) ? user.skills.join(', ') : ''
  );
  const [bio, setBio] = useState(user.bio);
  const [location, setLocation] = useState(user.location);
  const [website, setWebsite] = useState(user.website);
  const [bannerUrl, setBannerUrl] = useState(user.banner_url);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileStatus, setProfileStatus] = useState('');
  const [profileError, setProfileError] = useState('');

  // Password fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwStatus, setPwStatus] = useState('');
  const [pwError, setPwError] = useState('');

  // Firebase sync fields
  const [fbBusy, setFbBusy] = useState(false);
  const [fbStatus, setFbStatus] = useState('');
  const [fbError, setFbError] = useState('');

  useEffect(() => {
    setDisplayName(user.display_name);
    setHeadline(user.headline || '');
    setStatusText(user.status_text || '');
    setSkillsInput(Array.isArray(user.skills) ? user.skills.join(', ') : '');
    setBio(user.bio);
    setLocation(user.location);
    setWebsite(user.website);
    setBannerUrl(user.banner_url);
  }, [user]);

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setProfileError('Image must be under 2 MB.');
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
    setProfileError('');
    setProfileStatus('');
    setProfileSaving(true);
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
        }),
      });
      onProfileUpdated(res.user);
      setProfileStatus('Profile settings saved.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwStatus('');
    if (newPassword !== confirmPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest('/api/users/me/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwStatus('Password updated.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleConnect = async () => {
    setFbError('');
    setFbStatus('');
    setFbBusy(true);
    try {
      await onConnectGoogle();
      setFbStatus(
        'Google Firebase connected. Repositories, files, and chat messages now sync to Cloud Firestore.'
      );
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Failed to connect Google account.');
    } finally {
      setFbBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setFbError('');
    setFbStatus('');
    setFbBusy(true);
    try {
      await onDisconnectGoogle();
      setFbStatus('Disconnected from Firebase Google sync.');
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Failed to disconnect.');
    } finally {
      setFbBusy(false);
    }
  };

  return (
    <div className="max-w-[1040px] mx-auto px-4 lg:px-6 py-6">
      {/* Header */}
      <div className="pb-4 border-b border-[#cfd5de] dark:border-[#2c303a] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base font-semibold text-[#181a1f] dark:text-[#f0f2f5]">
              {user.display_name}{' '}
              <span className="font-mono font-normal text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                (@{user.username})
              </span>
            </h1>
            {user.is_root_admin ? (
              <span className="px-1.5 py-0.5 rounded bg-[#8957e5]/15 text-[#8957e5] dark:text-[#bc8cff] font-mono text-[10px] font-bold">
                ROOT ADMIN
              </span>
            ) : user.is_admin ? (
              <span className="px-1.5 py-0.5 rounded bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff] font-mono text-[10px] font-bold">
                ADMIN
              </span>
            ) : null}
          </div>
          <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-0.5">
            Account settings, profile details, and theme preferences.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(`/profile/${user.username}`)}
          className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] hover:bg-[#e7eaef] dark:hover:bg-[#2c303a] text-xs font-medium cursor-pointer"
        >
          View public profile
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* Settings Sidebar */}
        <aside className="md:col-span-3 space-y-1">
          {[
            { id: 'profile', label: 'Public profile', icon: UserIcon },
            { id: 'appearance', label: 'Appearance', icon: Palette },
            { id: 'account', label: 'Account & security', icon: KeyRound },
            { id: 'firebase', label: 'Firebase sync', icon: Database },
          ].map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id as typeof section)}
                className={`w-full px-3 py-2 rounded text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                  active
                    ? 'bg-[#ffffff] dark:bg-[#1e1f26] border border-[#cfd5de] dark:border-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5] font-semibold'
                    : 'text-[#5c6370] dark:text-[#9b9ea8] hover:bg-[#e8ebf0] dark:hover:bg-[#1e1f26]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-[#cfd5de] dark:border-[#2c303a]">
            <button
              type="button"
              onClick={onLogout}
              className="w-full px-3 py-2 rounded text-left text-xs font-medium text-[#cf222e] dark:text-[#ff7b72] hover:bg-[#ffebe9] dark:hover:bg-[#f85149]/10 flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        {/* Main Panel */}
        <div className="md:col-span-9">
          {section === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-5 space-y-5"
            >
              <div className="border-b border-[#cfd5de] dark:border-[#2c303a] pb-3">
                <h2 className="text-sm font-semibold">Public profile</h2>
                <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-0.5">
                  Update your banner, display name, developer headline, skills, bio, and links.
                </p>
              </div>

              {profileStatus && (
                <div className="px-3 py-2 rounded border border-[#1a7f37]/40 bg-[#dafbe1]/40 dark:bg-[#238636]/15 text-xs text-[#1a7f37] dark:text-[#47cf73] flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>{profileStatus}</span>
                </div>
              )}

              {profileError && (
                <div className="px-3 py-2 rounded border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/15 text-xs text-[#cf222e] dark:text-[#ff7b72]">
                  {profileError}
                </div>
              )}

              {/* Profile Banner */}
              <div className="space-y-2">
                <label className="block text-xs font-medium">Profile banner</label>
                <div className="h-24 w-full rounded overflow-hidden border border-[#cfd5de] dark:border-[#2c303a] bg-[#131417]">
                  {bannerUrl && (
                    <img
                      src={bannerUrl}
                      alt="Banner preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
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
                          ? 'border-[#0969da] text-[#0969da] dark:text-[#4b8bff]'
                          : 'border-[#cfd5de] dark:border-[#2c303a] text-[#5c6370] dark:text-[#9b9ea8]'
                      }`}
                    >
                      Preset {idx + 1}
                    </button>
                  ))}
                  <label className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-medium flex items-center gap-1.5 cursor-pointer">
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
                <input
                  type="text"
                  value={bannerUrl}
                  onChange={(e) => setBannerUrl(e.target.value)}
                  placeholder="Or paste a banner URL (https://...)"
                  className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Display name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Headline</label>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="Full-Stack Developer, Graphics Programmer..."
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <input
                    type="text"
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder="Building tools..."
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Skills / Tech Stack (comma-separated)
                </label>
                <input
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  placeholder="TypeScript, React, SQLite, CSS"
                  className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Bio</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell other developers what you build..."
                  className="w-full p-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Location</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="City, Country"
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Website</label>
                  <input
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://example.dev"
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#cfd5de] dark:border-[#2c303a] flex justify-end">
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="h-8 px-4 rounded bg-[#238636] hover:bg-[#2ea043] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {profileSaving ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            </form>
          )}

          {section === 'appearance' && (
            <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-5 space-y-4">
              <div className="border-b border-[#cfd5de] dark:border-[#2c303a] pb-3">
                <h2 className="text-sm font-semibold">Appearance</h2>
                <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-0.5">
                  Theme preference is saved to @{user.username} across sessions.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onSetTheme('light')}
                  className={`p-3.5 rounded border text-left space-y-2.5 cursor-pointer ${
                    theme === 'light'
                      ? 'border-[#0969da] bg-[#0969da]/5'
                      : 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417]'
                  }`}
                >
                  <div className="h-16 rounded border border-[#cfd5de] bg-[#f4f5f7] p-2 flex flex-col justify-between">
                    <div className="h-2 w-16 rounded-sm bg-[#181a1f]" />
                    <div className="flex gap-1.5">
                      <div className="h-6 flex-1 rounded-sm bg-white border border-[#cfd5de]" />
                      <div className="h-6 flex-1 rounded-sm bg-white border border-[#cfd5de]" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Sun className="w-3.5 h-3.5" />
                      <span>Light mode</span>
                    </span>
                    {theme === 'light' && <Check className="w-3.5 h-3.5 text-[#0969da]" />}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSetTheme('dark')}
                  className={`p-3.5 rounded border text-left space-y-2.5 cursor-pointer ${
                    theme === 'dark'
                      ? 'border-[#4b8bff] bg-[#4b8bff]/10'
                      : 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417]'
                  }`}
                >
                  <div className="h-16 rounded border border-[#2c303a] bg-[#131417] p-2 flex flex-col justify-between">
                    <div className="h-2 w-16 rounded-sm bg-[#f0f2f5]" />
                    <div className="flex gap-1.5">
                      <div className="h-6 flex-1 rounded-sm bg-[#1e1f26] border border-[#2c303a]" />
                      <div className="h-6 flex-1 rounded-sm bg-[#1e1f26] border border-[#2c303a]" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Moon className="w-3.5 h-3.5" />
                      <span>Dark mode</span>
                    </span>
                    {theme === 'dark' && <Check className="w-3.5 h-3.5 text-[#4b8bff]" />}
                  </div>
                </button>
              </div>
            </div>
          )}

          {section === 'account' && (
            <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-5 space-y-5">
              <div className="border-b border-[#cfd5de] dark:border-[#2c303a] pb-3">
                <h2 className="text-sm font-semibold">Account &amp; security</h2>
                <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-0.5">
                  Username: <span className="font-mono">@{user.username}</span> · Joined{' '}
                  {new Date(user.created_at).toLocaleDateString()}
                </p>
              </div>

              <form onSubmit={handleChangePassword} className="space-y-3 max-w-md">
                <h3 className="text-xs font-semibold">Change password</h3>

                {pwStatus && (
                  <div className="px-3 py-2 rounded border border-[#1a7f37]/40 bg-[#dafbe1]/40 dark:bg-[#238636]/15 text-xs text-[#1a7f37] dark:text-[#47cf73]">
                    {pwStatus}
                  </div>
                )}
                {pwError && (
                  <div className="px-3 py-2 rounded border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/15 text-xs text-[#cf222e] dark:text-[#ff7b72]">
                    {pwError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium mb-1">Current password</label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Leave blank if created with Google"
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">New password</label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Confirm new password</label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="h-8 px-4 rounded bg-[#238636] hover:bg-[#2ea043] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {pwSaving ? 'Updating...' : 'Update password'}
                </button>
              </form>
            </div>
          )}

          {section === 'firebase' && (
            <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-5 space-y-4">
              <div className="border-b border-[#cfd5de] dark:border-[#2c303a] pb-3">
                <h2 className="text-sm font-semibold">Google Firebase Sync</h2>
                <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-0.5">
                  Connect Google so repositories, files, commits, and editor chat messages sync with Cloud Firestore across sessions.
                </p>
              </div>

              {fbStatus && (
                <div className="px-3 py-2 rounded border border-[#1a7f37]/40 bg-[#dafbe1]/40 dark:bg-[#238636]/15 text-xs text-[#1a7f37] dark:text-[#47cf73] flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>{fbStatus}</span>
                </div>
              )}
              {fbError && (
                <div className="px-3 py-2 rounded border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/15 text-xs text-[#cf222e] dark:text-[#ff7b72]">
                  {fbError}
                </div>
              )}

              {firebaseUser ? (
                <div className="p-3.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">
                      {firebaseUser.email || firebaseUser.displayName || 'Connected'}
                    </p>
                    <p className="text-[11px] font-mono text-[#1a7f37] dark:text-[#47cf73]">
                      Firestore sync active
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    disabled={fbBusy}
                    className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs font-medium hover:bg-[#e7eaef] dark:hover:bg-[#2c303a] cursor-pointer"
                  >
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleConnect}
                  disabled={fbBusy}
                  className="h-8 px-4 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] hover:bg-[#e7eaef] dark:hover:bg-[#3a3f4b] text-xs font-medium cursor-pointer"
                >
                  {fbBusy ? 'Connecting...' : 'Connect Google Account'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
