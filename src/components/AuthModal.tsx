import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { User } from '../types';

interface AuthModalProps {
  initialMode: 'login' | 'register';
  onClose: () => void;
  onSuccess: (user: User) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ initialMode, onClose, onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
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
      onSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-sm rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] shadow-xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#cfd5de] dark:border-[#2c303a]">
          <h2 className="text-sm font-semibold">
            {mode === 'register' ? 'Create gitpixel account' : 'Sign in to gitpixel'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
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
              placeholder="e.g. alex_dev"
              autoFocus
              required
              className="w-full h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono focus:outline-none focus:border-[#0ebeff]"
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
                placeholder="Alex Rivera"
                className="w-full h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs focus:outline-none focus:border-[#0ebeff]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 4 characters"
              required
              className="w-full h-9 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs focus:outline-none focus:border-[#0ebeff]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-9 rounded bg-[#238636] hover:bg-[#2ea043] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'register'
                ? 'Create account'
                : 'Sign in'}
          </button>

          <div className="pt-2 border-t border-[#cfd5de] dark:border-[#2c303a] text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]">
            {mode === 'register' ? (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMode('login');
                  }}
                  className="text-[#0969da] dark:text-[#0ebeff] hover:underline font-medium cursor-pointer"
                >
                  Sign in
                </button>
              </>
            ) : (
              <>
                New to gitpixel?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMode('register');
                  }}
                  className="text-[#0969da] dark:text-[#0ebeff] hover:underline font-medium cursor-pointer"
                >
                  Create an account
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
