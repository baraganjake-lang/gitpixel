import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { apiRequest } from '../lib/api';
import { auth, googleProvider } from '../lib/firebase';
import type { User } from '../types';
import { PixelLogo } from './PixelLogo';

interface LandingAuthGateProps {
  onAuthenticated: (user: User) => void;
}

export const LandingAuthGate: React.FC<LandingAuthGateProps> = ({
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'register'
          ? { username, password, displayName: displayName || username }
          : { username, password };
      const data = await apiRequest<{ user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setSubmitting(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();
      const data = await apiRequest<{ user: User }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f1f3f6] dark:bg-[#131417] text-[#181a1f] dark:text-[#f0f2f5] flex flex-col">
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-[360px]">
          <div className="flex flex-col items-center mb-5">
            <PixelLogo size={44} className="mb-2.5" />
            <h1 className="text-lg font-semibold tracking-tight text-[#181a1f] dark:text-[#f0f2f5]">
              {mode === 'register' ? 'Create your gitpixel account' : 'Sign in to gitpixel'}
            </h1>
          </div>

          <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26]">
            <div className="grid grid-cols-2 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#18191e]">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('register');
                }}
                className={`py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'border-[#47cf73] bg-[#ffffff] dark:bg-[#1e1f26] text-[#181a1f] dark:text-[#f0f2f5]'
                    : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
                }`}
              >
                Sign up
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('login');
                }}
                className={`py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'border-[#0ebeff] bg-[#ffffff] dark:bg-[#1e1f26] text-[#181a1f] dark:text-[#f0f2f5]'
                    : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
                }`}
              >
                Sign in
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-4 space-y-3">
              {error && (
                <div className="px-3 py-2 rounded border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/10 text-xs text-[#cf222e] dark:text-[#ff7b72]">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username"
                  autoFocus
                  required
                  className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono focus:outline-none focus:border-[#0969da] dark:focus:border-[#0ebeff]"
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Display name <span className="text-[#5c6370] dark:text-[#9b9ea8]">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="name"
                    className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs focus:outline-none focus:border-[#0969da] dark:focus:border-[#0ebeff]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="password"
                  required
                  className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs focus:outline-none focus:border-[#0969da] dark:focus:border-[#0ebeff]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-8 rounded bg-[#238636] hover:bg-[#2ea043] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'register'
                    ? 'Create account'
                    : 'Sign in'}
              </button>

              <div className="relative py-1 flex items-center">
                <div className="flex-1 border-t border-[#cfd5de] dark:border-[#2c303a]" />
                <span className="px-2 text-[10px] font-mono uppercase text-[#5c6370] dark:text-[#9b9ea8]">
                  or
                </span>
                <div className="flex-1 border-t border-[#cfd5de] dark:border-[#2c303a]" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting}
                className="w-full h-8 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] hover:bg-[#e7eaef] dark:hover:bg-[#3a3f4b] disabled:opacity-60 text-xs font-medium text-[#181a1f] dark:text-[#f0f2f5] transition-colors cursor-pointer"
              >
                Continue with Google
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
