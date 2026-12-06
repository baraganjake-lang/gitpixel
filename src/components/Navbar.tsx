import React, { useState, useRef, useEffect } from 'react';
import { Bell, Plus, LogOut, Bookmark, ChevronDown, Settings, History, Search, Shield, User as UserIcon } from 'lucide-react';
import type { User } from '../types';
import { PixelLogo } from './PixelLogo';
import { UserAvatar } from './UserAvatar';

interface NavbarProps {
  user: User | null;
  currentRoute: string;
  unreadCount: number;
  onNavigate: (path: string) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenNewRepo: () => void;
  onOpenNotifications: () => void;
  onOpenChangelogs: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  currentRoute,
  unreadCount,
  onNavigate,
  onOpenAuth,
  onOpenNewRepo,
  onOpenNotifications,
  onOpenChangelogs,
  onOpenSettings,
  onLogout,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        !(document.activeElement as HTMLElement | null)?.isContentEditable
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const handleNavSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = navSearch.trim();
    onNavigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  };

  const isDiscover = currentRoute === '/' || currentRoute === '/discover';
  const isSearch = currentRoute.startsWith('/search');
  const isProfile = user && currentRoute === `/profile/${user.username}`;
  const isAdmin = currentRoute.startsWith('/admin');

  return (
    <header className="sticky top-0 z-30 h-12 bg-[#ffffff] dark:bg-[#18191e] border-b border-[#cfd5de] dark:border-[#2c303a] px-4 lg:px-5 flex items-center justify-between gap-6">
      <div className="flex items-center gap-6 min-w-0">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2 text-[#181a1f] dark:text-[#f0f2f5] hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        >
          <PixelLogo size={20} className="text-[#181a1f] dark:text-[#f0f2f5]" />
          <span className="font-mono font-bold text-sm tracking-tight">gitpixel</span>
        </button>

        <nav className="hidden md:flex items-center gap-5 text-xs font-medium">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              isDiscover
                ? 'border-[#47cf73] text-[#181a1f] dark:text-[#f0f2f5]'
                : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
            }`}
          >
            Discover
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/search')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              isSearch
                ? 'border-[#47cf73] text-[#181a1f] dark:text-[#f0f2f5]'
                : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
            }`}
          >
            Repositories
          </button>
          {user && (
            <button
              type="button"
              onClick={() => onNavigate(`/profile/${user.username}`)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                isProfile
                  ? 'border-[#47cf73] text-[#181a1f] dark:text-[#f0f2f5]'
                  : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
              }`}
            >
              Your Profile
            </button>
          )}
          <button
            type="button"
            onClick={onOpenChangelogs}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1 cursor-pointer ${
              currentRoute.startsWith('/changelogs')
                ? 'border-[#47cf73] text-[#181a1f] dark:text-[#f0f2f5]'
                : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Changelogs</span>
          </button>
          {user?.is_admin && (
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors flex items-center gap-1 cursor-pointer ${
                isAdmin
                  ? 'border-[#47cf73] text-[#181a1f] dark:text-[#f0f2f5]'
                  : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin Panel</span>
            </button>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-2.5 flex-1 justify-end max-w-md min-w-0">
        <form onSubmit={handleNavSearchSubmit} className="relative flex-1 max-w-[260px] hidden sm:block">
          <Search className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder="Search repos or @users..."
            aria-label="Search repositories or profiles"
            className="w-full h-7 pl-7 pr-6 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono text-[#181a1f] dark:text-[#f0f2f5] focus:outline-none focus:border-[#0969da] dark:focus:border-[#4b8bff]"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[#5c6370] dark:text-[#9b9ea8] opacity-70">
            /
          </kbd>
        </form>

        {user ? (
          <>
            <button
              type="button"
              onClick={onOpenNewRepo}
              className="h-7 px-2.5 flex items-center gap-1 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5] text-xs font-medium hover:bg-[#e7eaef] dark:hover:bg-[#3a3f4b] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Notifications"
              className="relative h-7 w-7 flex items-center justify-center rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#1e1f26] text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] transition-colors cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#0969da] text-white text-[9px] font-mono font-semibold flex items-center justify-center tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o: boolean) => !o)}
                className="h-7 px-2 flex items-center gap-1.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#1e1f26] hover:bg-[#e7eaef] dark:hover:bg-[#2c303a] transition-colors cursor-pointer"
              >
                <UserAvatar
                  avatarUrl={user.avatar_url}
                  name={user.username}
                  className="w-4 h-4 rounded-sm object-cover text-[10px]"
                />
                <span className="hidden sm:inline text-xs font-mono font-medium text-[#181a1f] dark:text-[#f0f2f5] max-w-[100px] truncate">
                  @{user.username}
                </span>
                <ChevronDown className="w-3 h-3 text-[#5c6370] dark:text-[#9b9ea8]" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] shadow-lg py-1 z-50">
                  <div className="px-3 py-2 border-b border-[#cfd5de] dark:border-[#2c303a]">
                    <p className="text-xs font-semibold truncate">{user.display_name}</p>
                    <p className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] truncate">
                      @{user.username}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate(`/profile/${user.username}`);
                    }}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                    <span>Your profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate(`/profile/${user.username}?tab=bookmarks`);
                    }}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                    <span>Saved bookmarks</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenChangelogs();
                    }}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                    <span>Changelogs</span>
                  </button>
                  {user.is_admin && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onNavigate('/admin');
                      }}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                      <span>Admin Panel</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                    <span>Settings</span>
                  </button>
                  <div className="my-1 border-t border-[#cfd5de] dark:border-[#2c303a]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-[#cf222e] dark:text-[#ff7b72] hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="h-7 px-3 rounded text-xs font-medium hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="h-7 px-3 rounded bg-[#238636] text-white text-xs font-medium cursor-pointer"
            >
              Create account
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
