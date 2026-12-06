import React, { useState } from 'react';
import { Lock, Globe, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface NewRepoModalProps {
  onClose: () => void;
  onCreated: (owner: string, name: string) => void;
}

const TEMPLATES = [
  { id: 'web', label: 'HTML / CSS / JS Sandbox', language: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript Module', language: 'TypeScript' },
  { id: 'python', label: 'Python Script', language: 'Python' },
  { id: 'lua', label: 'Lua Module', language: 'Lua' },
  { id: 'cpp', label: 'C++ Console App', language: 'C++' },
  { id: 'java', label: 'Java Class', language: 'Java' },
  { id: 'csharp', label: 'C# Console', language: 'C#' },
  { id: 'php', label: 'PHP Script', language: 'PHP' },
  { id: 'blank', label: 'Blank Repository', language: 'Markdown' },
];

export const NewRepoModal: React.FC<NewRepoModalProps> = ({ onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [template, setTemplate] = useState('web');
  const [topicsInput, setTopicsInput] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedTpl = TEMPLATES.find((t) => t.id === template) || TEMPLATES[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const topics = topicsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await apiRequest<{ owner: string; name: string }>('/api/repos', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description,
          visibility,
          template,
          language: selectedTpl.language,
          topics,
        }),
      });
      onCreated(res.owner, res.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create repository.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] shadow-xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#cfd5de] dark:border-[#2c303a]">
          <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
            Create a new repository
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-md border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/10 text-xs text-[#cf222e] dark:text-[#ff7b72]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Repository name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. shader-playground"
              autoFocus
              required
              className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-sm font-mono text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#0969da] dark:focus:border-[#58a6ff]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
              Description <span className="text-[#656d76] dark:text-[#8b949e]">(optional)</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of what this repository does"
              className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-sm text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#0969da] dark:focus:border-[#58a6ff]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                Starter template
              </label>
              <select
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#0969da] dark:focus:border-[#58a6ff]"
              >
                {TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] mb-1">
                Topics <span className="text-[#656d76] dark:text-[#8b949e]">(comma-separated)</span>
              </label>
              <input
                type="text"
                value={topicsInput}
                onChange={(e) => setTopicsInput(e.target.value)}
                placeholder="Canvas 2D, APIs, CLI Tools"
                className="w-full h-9 px-3 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] text-xs text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:border-[#0969da] dark:focus:border-[#58a6ff]"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] cursor-pointer hover:bg-[#f6f8fa] dark:hover:bg-[#0d1117]">
              <input
                type="radio"
                name="visibility"
                checked={visibility === 'public'}
                onChange={() => setVisibility('public')}
                className="mt-0.5"
              />
              <Globe className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">Public</p>
                <p className="text-[11px] text-[#656d76] dark:text-[#8b949e]">
                  Anyone on gitpixel can view, star, bookmark, and fork this repository.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] cursor-pointer hover:bg-[#f6f8fa] dark:hover:bg-[#0d1117]">
              <input
                type="radio"
                name="visibility"
                checked={visibility === 'private'}
                onChange={() => setVisibility('private')}
                className="mt-0.5"
              />
              <Lock className="w-4 h-4 text-[#656d76] dark:text-[#8b949e] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">Private</p>
                <p className="text-[11px] text-[#656d76] dark:text-[#8b949e]">
                  Only you and invited collaborators can access. You can publish it anytime.
                </p>
              </div>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#cfd5de] dark:border-[#2c303a]">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded-md border border-[#cfd5de] dark:border-[#2c303a] text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-8 px-4 rounded-md bg-[#1f883d] dark:bg-[#238636] hover:bg-[#1a7f37] dark:hover:bg-[#2ea043] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create repository'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
