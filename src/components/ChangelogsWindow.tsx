import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  History,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ChangelogEntry, User } from '../types';

interface ChangelogsWindowProps {
  currentUser: User | null;
  mode?: 'window' | 'page';
  onClose?: () => void;
  onPopToPage?: () => void;
}

const CATEGORY_STYLES: Record<ChangelogEntry['category'], string> = {
  Feature:
    'border-[#238636]/40 bg-[#dafbe1] dark:bg-[#238636]/20 text-[#1a7f37] dark:text-[#47cf73]',
  Fix: 'border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/15 text-[#cf222e] dark:text-[#ff7b72]',
  Improvement:
    'border-[#0969da]/40 bg-[#ddf4ff] dark:bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff]',
  Security:
    'border-[#9a6700]/40 bg-[#fff8c5] dark:bg-[#bb8009]/20 text-[#9a6700] dark:text-[#e3b341]',
};

export const ChangelogsWindow: React.FC<ChangelogsWindowProps> = ({
  currentUser,
  mode = 'window',
  onClose,
  onPopToPage,
}) => {
  const [entries, setEntries] = useState<ChangelogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [maximized, setMaximized] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ChangelogEntry['category']>('All');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [version, setVersion] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ChangelogEntry['category']>('Feature');
  const [summary, setSummary] = useState('');
  const [itemsText, setItemsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadChangelogs = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ changelogs: ChangelogEntry[] }>('/api/changelogs');
      setEntries(res.changelogs);
      if (res.changelogs.length > 0) {
        setSelectedId((prev) => prev ?? res.changelogs[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load changelogs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadChangelogs();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (categoryFilter !== 'All' && entry.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        entry.version.toLowerCase().includes(q) ||
        entry.title.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.items.some((i) => i.toLowerCase().includes(q))
      );
    });
  }, [entries, search, categoryFilter]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ changelog: ChangelogEntry }>('/api/changelogs', {
        method: 'POST',
        body: JSON.stringify({
          version,
          title,
          category,
          summary,
          items: itemsText,
        }),
      });
      setEntries((prev) => [res.changelog, ...prev]);
      setSelectedId(res.changelog.id);
      setVersion('');
      setTitle('');
      setSummary('');
      setItemsText('');
      setShowAddForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save changelog.');
    } finally {
      setSubmitting(false);
    }
  };

  const innerContent = (
    <div className="flex-1 flex flex-col min-h-0 bg-[#f8f9fb] dark:bg-[#131417]">
      {/* Toolbar */}
      <div className="px-4 py-2.5 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#18191e] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search versions or notes..."
              className="h-7 w-48 sm:w-60 pl-7 pr-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono focus:outline-none focus:border-[#0ebeff]"
            />
          </div>

          <div className="flex items-center gap-1">
            {(['All', 'Feature', 'Fix', 'Improvement', 'Security'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`h-7 px-2.5 rounded border text-[11px] font-medium cursor-pointer ${
                  categoryFilter === cat
                    ? 'border-[#0ebeff] bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff]'
                    : 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#1e1f26] text-[#5c6370] dark:text-[#9b9ea8]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {currentUser && (
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setShowAddForm((s) => !s);
            }}
            className="h-7 px-2.5 rounded bg-[#238636] hover:bg-[#2ea043] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddForm ? 'Close form' : 'Add changelog'}</span>
          </button>
        )}
      </div>

      {showAddForm && currentUser && (
        <form
          onSubmit={handleAddSubmit}
          className="px-4 py-3 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] space-y-2.5 shrink-0"
        >
          {formError && (
            <div className="px-3 py-1.5 rounded border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/15 text-xs text-[#cf222e] dark:text-[#ff7b72]">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              placeholder="v1.3.1"
              required
              className="sm:col-span-3 h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono focus:outline-none focus:border-[#0ebeff]"
            />
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Release title..."
              required
              className="sm:col-span-6 h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs focus:outline-none focus:border-[#0ebeff]"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ChangelogEntry['category'])}
              className="sm:col-span-3 h-8 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs"
            >
              <option value="Feature">Feature</option>
              <option value="Improvement">Improvement</option>
              <option value="Fix">Fix</option>
              <option value="Security">Security</option>
            </select>
          </div>
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Short summary of what changed..."
            className="w-full h-8 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs focus:outline-none focus:border-[#0ebeff]"
          />
          <textarea
            value={itemsText}
            onChange={(e) => setItemsText(e.target.value)}
            rows={3}
            placeholder="List changes (one item per line)..."
            className="w-full p-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono focus:outline-none focus:border-[#0ebeff]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="h-7 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-7 px-3 rounded bg-[#238636] hover:bg-[#2ea043] disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
            >
              {submitting ? 'Publishing...' : 'Publish changelog'}
            </button>
          </div>
        </form>
      )}

      {/* Split Release Sidebar + Timeline Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <aside className="hidden md:flex w-52 shrink-0 border-r border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#18191e] flex-col overflow-y-auto divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
          <div className="px-3 py-2 text-[11px] font-mono uppercase text-[#5c6370] dark:text-[#9b9ea8]">
            Releases ({filtered.length})
          </div>
          {filtered.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                setSelectedId(entry.id);
                document
                  .getElementById(`changelog-entry-${entry.id}`)
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className={`w-full px-3 py-2 text-left hover:bg-[#f1f3f6] dark:hover:bg-[#1e1f26] cursor-pointer ${
                selectedId === entry.id ? 'bg-[#f1f3f6] dark:bg-[#1e1f26]' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-mono font-semibold text-[#0969da] dark:text-[#0ebeff]">
                  {entry.version}
                </span>
                <span className="text-[10px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                  {entry.category}
                </span>
              </div>
              <p className="text-[11px] text-[#181a1f] dark:text-[#f0f2f5] truncate mt-0.5">
                {entry.title}
              </p>
            </button>
          ))}
        </aside>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-28 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] animate-pulse"
                />
              ))}
            </div>
          ) : error ? (
            <div className="p-4 rounded border border-[#cf222e]/40 bg-[#ffebe9] dark:bg-[#f85149]/15 text-xs text-[#cf222e] dark:text-[#ff7b72]">
              {error}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8]">
              No changelog entries match your filter.
            </div>
          ) : (
            filtered.map((entry) => (
              <article
                id={`changelog-entry-${entry.id}`}
                key={entry.id}
                className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#f8f9fb] dark:bg-[#131417] text-xs font-mono font-bold text-[#181a1f] dark:text-[#f0f2f5]">
                      {entry.version}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono font-medium ${
                        CATEGORY_STYLES[entry.category]
                      }`}
                    >
                      {entry.category}
                    </span>
                    <h3 className="text-sm font-semibold text-[#181a1f] dark:text-[#f0f2f5]">
                      {entry.title}
                    </h3>
                  </div>
                  <div className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                    @{entry.author_username} · {new Date(entry.created_at).toLocaleDateString()}
                  </div>
                </div>

                {entry.summary && (
                  <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] leading-relaxed">
                    {entry.summary}
                  </p>
                )}

                {entry.items.length > 0 && (
                  <ul className="space-y-1 pt-1 border-t border-[#cfd5de]/60 dark:border-[#2c303a]">
                    {entry.items.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-[#181a1f] dark:text-[#e1e4ea] flex items-start gap-2"
                      >
                        <span className="text-[#47cf73] font-mono mt-0.5">-</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );

  if (mode === 'page') {
    return (
      <div className="max-w-[1100px] mx-auto px-4 lg:px-6 py-6 flex flex-col h-[calc(100vh-48px)]">
        <div className="pb-4 border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0969da] dark:text-[#0ebeff]" />
            <div>
              <h1 className="text-lg font-semibold">gitpixel Changelogs</h1>
              <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8]">
                Release history, editor improvements, and platform updates.
              </p>
            </div>
          </div>
        </div>
        <div className="flex-1 min-h-0 mt-4 rounded border border-[#cfd5de] dark:border-[#2c303a] overflow-hidden flex flex-col">
          {innerContent}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-6">
      <div
        className={`${
          maximized ? 'w-full h-full' : 'w-full max-w-[960px] h-[82vh] max-h-[760px]'
        } rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] shadow-2xl flex flex-col overflow-hidden`}
      >
        {/* Window Titlebar */}
        <header className="h-10 px-3.5 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#e8ebf0] dark:bg-[#0f1014] flex items-center justify-between shrink-0 select-none">
          <div className="flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-[#0969da] dark:text-[#0ebeff]" />
            <span className="text-xs font-mono font-semibold text-[#181a1f] dark:text-[#f0f2f5]">
              gitpixel — Changelogs
            </span>
          </div>

          <div className="flex items-center gap-1">
            {onPopToPage && (
              <button
                type="button"
                onClick={onPopToPage}
                title="Open as full view"
                className="h-6 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] text-[11px] text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] flex items-center gap-1 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
                <span className="hidden sm:inline">Full view</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              title={maximized ? 'Restore window size' : 'Maximize window'}
              className="h-6 w-6 rounded flex items-center justify-center text-[#5c6370] dark:text-[#9b9ea8] hover:bg-[#cfd5de]/40 dark:hover:bg-[#2c303a] cursor-pointer"
            >
              {maximized ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close changelogs window"
                className="h-6 w-6 rounded flex items-center justify-center text-[#5c6370] dark:text-[#9b9ea8] hover:bg-[#cf222e]/15 hover:text-[#cf222e] dark:hover:text-[#ff7b72] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </header>

        {innerContent}
      </div>
    </div>
  );
};
