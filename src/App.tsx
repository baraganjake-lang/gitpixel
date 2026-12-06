import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { apiRequest } from './lib/api';
import { auth, googleProvider, testConnection } from './lib/firebase';
import { syncThemeToFirestore, syncUserProfileToFirestore } from './lib/firestoreSync';
import type { GlobalAnnouncement, NotificationRecord, User } from './types';
import { AdminPanelPage } from './components/AdminPanelPage';
import { AnnouncementBanner } from './components/AnnouncementBanner';
import { AuthModal } from './components/AuthModal';
import { ChangelogsWindow } from './components/ChangelogsWindow';
import { DiscoverPage } from './components/DiscoverPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingAuthGate } from './components/LandingAuthGate';
import { Navbar } from './components/Navbar';
import { NewRepoModal } from './components/NewRepoModal';
import { NotificationsPanel } from './components/NotificationsPanel';
import { ProfilePage } from './components/ProfilePage';
import { RepositoryWorkspace } from './components/RepositoryWorkspace';
import { SearchPage } from './components/SearchPage';
import { SettingsPage } from './components/SettingsPage';

function MainApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [route, setRoute] = useState<string>(() => window.location.pathname + window.location.search);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = window.localStorage.getItem('gitpixel-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | null>(null);
  const [newRepoOpen, setNewRepoOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [changelogsOpen, setChangelogsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [announcements, setAnnouncements] = useState<GlobalAnnouncement[]>([]);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    window.localStorage.setItem('gitpixel-theme', theme);
  }, [theme]);

  // Boot Firebase auth listener & connectivity probe
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setFirebaseReady(true);
    });
    return () => unsub();
  }, []);

  // Sync authenticated profile & theme to Cloud Firestore when connected with Google
  useEffect(() => {
    if (firebaseReady && firebaseUser && user) {
      syncUserProfileToFirestore(user, theme);
    }
  }, [firebaseReady, firebaseUser?.uid, user?.id, user?.display_name, theme]);

  // Apply user account's saved theme when signing in or loading session
  useEffect(() => {
    if (user?.theme === 'light' || user?.theme === 'dark') {
      setTheme(user.theme);
    }
  }, [user?.id, user?.theme]);

  const handleSetTheme = useCallback(
    (nextTheme: 'light' | 'dark') => {
      setTheme(nextTheme);
      if (user) {
        setUser((prev) => (prev ? { ...prev, theme: nextTheme } : prev));
        apiRequest<{ user: User }>('/api/users/me', {
          method: 'PATCH',
          body: JSON.stringify({ theme: nextTheme }),
        }).catch(() => {
          // keep local preference even if offline
        });
      }
      if (firebaseUser) {
        syncThemeToFirestore(nextTheme);
      }
    },
    [user, firebaseUser]
  );

  const handleConnectGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleProvider);
    const idToken = await result.user.getIdToken();
    const res = await apiRequest<{ user: User }>('/api/auth/firebase-link', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    });
    setUser(res.user);
    await syncUserProfileToFirestore(res.user, theme);
  }, [theme]);

  const handleDisconnectGoogle = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
  }, []);

  const navigate = useCallback((path: string) => {
    if (path !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await apiRequest<{
        notifications: NotificationRecord[];
        unreadCount: number;
      }>('/api/notifications');
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore transient error
    }
  }, [user]);

  const loadAnnouncements = useCallback(async () => {
    try {
      const res = await apiRequest<{ announcements: GlobalAnnouncement[] }>(
        '/api/announcements/active'
      );
      setAnnouncements(res.announcements || []);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    apiRequest<{ user: User | null }>('/api/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthLoaded(true));
  }, []);

  useEffect(() => {
    loadNotifications();
    loadAnnouncements();
  }, [loadNotifications, loadAnnouncements]);

  useEffect(() => {
    if (!user) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'notification:new') {
            loadNotifications();
          } else if (msg.type === 'announcement:update') {
            loadAnnouncements();
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) {
          retryTimer = setTimeout(connect, 3000);
        }
      };
    };
    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
  }, [user?.id, loadNotifications, loadAnnouncements]);

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    signOut(auth).catch(() => {});
    setUser(null);
    setNotifications([]);
    setUnreadCount(0);
    navigate('/');
  };

  if (!authLoaded) {
    return (
      <div className="min-h-screen bg-[#f1f3f6] dark:bg-[#131417] flex items-center justify-center text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8]">
        Loading gitpixel...
      </div>
    );
  }

  // Require sign up / sign in first
  if (!user) {
    return (
      <LandingAuthGate
        onAuthenticated={(authedUser) => setUser(authedUser)}
      />
    );
  }

  const [pathname, searchStr = ''] = route.split('?');
  const queryParams = new URLSearchParams(searchStr);

  const renderPage = () => {
    if (pathname.startsWith('/repo/')) {
      const parts = pathname.replace('/repo/', '').split('/').filter(Boolean);
      if (parts.length >= 2) {
        return (
          <RepositoryWorkspace
            owner={decodeURIComponent(parts[0])}
            repoName={decodeURIComponent(parts[1])}
            currentUser={user}
            firebaseUser={firebaseUser}
            theme={theme}
            onSetTheme={handleSetTheme}
            onOpenSettings={() => navigate('/settings')}
            onConnectGoogle={handleConnectGoogle}
            onNavigate={navigate}
            onRequireAuth={() => setAuthModalMode('login')}
          />
        );
      }
    }

    if (pathname.startsWith('/settings')) {
      return (
        <SettingsPage
          user={user}
          theme={theme}
          firebaseUser={firebaseUser}
          onSetTheme={handleSetTheme}
          onProfileUpdated={(updated) => setUser(updated)}
          onConnectGoogle={handleConnectGoogle}
          onDisconnectGoogle={handleDisconnectGoogle}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      );
    }

    if (pathname.startsWith('/profile/')) {
      const username = decodeURIComponent(pathname.replace('/profile/', '').split('/')[0] || '');
      if (username) {
        return (
          <ProfilePage
            username={username}
            initialTab={queryParams.get('tab') || 'repos'}
            currentUser={user}
            onNavigate={navigate}
            onRequireAuth={() => setAuthModalMode('login')}
            onProfileUpdated={(updated) => setUser(updated)}
            onOpenNewRepo={() => setNewRepoOpen(true)}
          />
        );
      }
    }

    if (pathname.startsWith('/admin')) {
      return (
        <AdminPanelPage
          currentUser={user}
          onNavigate={navigate}
          onAnnouncementsChanged={loadAnnouncements}
        />
      );
    }

    if (pathname.startsWith('/changelogs')) {
      return <ChangelogsWindow currentUser={user} mode="page" />;
    }

    if (pathname.startsWith('/search')) {
      return (
        <SearchPage
          currentUser={user}
          initialQuery={queryParams.get('q') || ''}
          initialTopic={queryParams.get('topic') || 'All'}
          onNavigate={navigate}
          onRequireAuth={() => setAuthModalMode('login')}
        />
      );
    }

    return (
      <DiscoverPage
        currentUser={user}
        onNavigate={navigate}
        onRequireAuth={() => setAuthModalMode('login')}
        onOpenNewRepo={() => setNewRepoOpen(true)}
      />
    );
  };

  return (
    <div className="min-h-screen bg-[#f1f3f6] dark:bg-[#131417] text-[#181a1f] dark:text-[#f0f2f5] flex flex-col">
      <Navbar
        user={user}
        currentRoute={pathname}
        unreadCount={unreadCount}
        onNavigate={navigate}
        onOpenAuth={(mode) => setAuthModalMode(mode)}
        onOpenNewRepo={() => setNewRepoOpen(true)}
        onOpenNotifications={() => {
          loadNotifications();
          setNotificationsOpen(true);
        }}
        onOpenChangelogs={() => setChangelogsOpen(true)}
        onOpenSettings={() => navigate('/settings')}
        onLogout={handleLogout}
      />

      <AnnouncementBanner announcements={announcements} />

      <main className="flex-1">{renderPage()}</main>

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onSuccess={(authedUser) => {
            setUser(authedUser);
            setAuthModalMode(null);
          }}
        />
      )}

      {newRepoOpen && (
        <NewRepoModal
          onClose={() => setNewRepoOpen(false)}
          onCreated={(owner, name) => {
            setNewRepoOpen(false);
            navigate(`/repo/${owner}/${name}`);
          }}
        />
      )}

      {notificationsOpen && (
        <NotificationsPanel
          notifications={notifications}
          onClose={() => setNotificationsOpen(false)}
          onRefresh={loadNotifications}
          onNavigate={navigate}
        />
      )}

      {changelogsOpen && (
        <ChangelogsWindow
          currentUser={user}
          mode="window"
          onClose={() => setChangelogsOpen(false)}
          onPopToPage={() => {
            setChangelogsOpen(false);
            navigate('/changelogs');
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
