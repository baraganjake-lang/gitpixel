import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Send, Users, X } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { formatRelativeTime } from '../lib/api';
import type { CollaboratorPresence, RepoChatMessage, RepoSummary, User } from '../types';
import type { FirestoreChatMsg } from '../lib/firestoreSync';

interface CollabChatPanelProps {
  repo: RepoSummary;
  branch: string;
  currentUser: User | null;
  firebaseUser: FirebaseUser | null;
  liveCollaborators: CollaboratorPresence[];
  localMessages: RepoChatMessage[];
  firestoreMessages: FirestoreChatMsg[];
  onSendMessage: (text: string) => Promise<void>;
  onConnectGoogle: () => Promise<void>;
  onClose: () => void;
}

export const CollabChatPanel: React.FC<CollabChatPanelProps> = ({
  repo,
  branch,
  currentUser,
  firebaseUser,
  liveCollaborators,
  localMessages,
  firestoreMessages,
  onSendMessage,
  onConnectGoogle,
  onClose,
}) => {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const mergedMessages = useMemo(() => {
    const normalizeMs = (isoOrSqlite: string) => {
      const norm = isoOrSqlite.includes('T')
        ? isoOrSqlite
        : isoOrSqlite.replace(' ', 'T') + 'Z';
      const t = new Date(norm).getTime();
      return Number.isNaN(t) ? Date.now() : t;
    };

    type Combined = {
      key: string;
      senderUsername: string;
      senderDisplayName: string;
      senderAvatar: string;
      text: string;
      branchName: string;
      timeMs: number;
      timeLabel: string;
      source: 'local' | 'firestore';
    };

    const items: Combined[] = localMessages.map((m) => ({
      key: `local-${m.id}`,
      senderUsername: m.sender_username,
      senderDisplayName: m.sender_display_name || m.sender_username,
      senderAvatar: m.sender_avatar || '',
      text: m.message,
      branchName: m.branch_name,
      timeMs: normalizeMs(m.created_at),
      timeLabel: formatRelativeTime(m.created_at),
      source: 'local',
    }));

    for (const fm of firestoreMessages) {
      const isDuplicate = items.some(
        (existing) =>
          existing.senderUsername.toLowerCase() === fm.senderUsername.toLowerCase() &&
          existing.text === fm.text &&
          Math.abs(existing.timeMs - fm.createdAtMs) < 30000
      );
      if (!isDuplicate) {
        items.push({
          key: `fs-${fm.id}`,
          senderUsername: fm.senderUsername,
          senderDisplayName: fm.senderDisplayName || fm.senderUsername,
          senderAvatar: fm.senderAvatar || '',
          text: fm.text,
          branchName: fm.branchName,
          timeMs: fm.createdAtMs,
          timeLabel: formatRelativeTime(new Date(fm.createdAtMs).toISOString()),
          source: 'firestore',
        });
      }
    }

    items.sort((a, b) => a.timeMs - b.timeMs);
    return items;
  }, [localMessages, firestoreMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mergedMessages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setError('');
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleConnect = async () => {
    setError('');
    setConnecting(true);
    try {
      await onConnectGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <aside className="w-80 lg:w-[340px] shrink-0 h-full border-l border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#18191e] flex flex-col">
      <div className="h-9 px-3 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-3.5 h-3.5 text-[#0969da] dark:text-[#0ebeff] shrink-0" />
          <span className="text-xs font-semibold truncate">Team Chat</span>
          <span className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] truncate">
            {repo.name}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close chat"
          className="p-1 rounded text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Active collaborators bar */}
      <div className="px-3 py-2 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-[11px] text-[#5c6370] dark:text-[#9b9ea8]">
          <Users className="w-3.5 h-3.5" />
          <span className="font-mono tabular-nums">
            {liveCollaborators.length} online on {branch}
          </span>
        </div>
        {firebaseUser ? (
          <span className="text-[10px] font-mono text-[#1a7f37] dark:text-[#47cf73]">
            Cloud synced
          </span>
        ) : (
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting}
            className="text-[11px] font-medium text-[#0969da] dark:text-[#0ebeff] hover:underline cursor-pointer"
          >
            {connecting ? 'Connecting...' : 'Sync Firebase'}
          </button>
        )}
      </div>

      {!firebaseUser && (
        <div className="px-3 py-2 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] text-[11px] text-[#5c6370] dark:text-[#9b9ea8] flex items-center justify-between gap-2 shrink-0">
          <span>Connect Google to sync messages to Cloud Firestore.</span>
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting}
            className="h-6 px-2 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#f8f9fb] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5] font-medium shrink-0 cursor-pointer"
          >
            Connect
          </button>
        </div>
      )}

      {/* Message list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {mergedMessages.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#5c6370] dark:text-[#9b9ea8] space-y-1">
            <p className="font-medium text-[#181a1f] dark:text-[#f0f2f5]">
              No messages yet
            </p>
            <p>
              Messages sent here save to the repository and notify collaborators. Use @username to mention someone.
            </p>
          </div>
        ) : (
          mergedMessages.map((msg) => {
            const isSelf =
              currentUser &&
              msg.senderUsername.toLowerCase() === currentUser.username.toLowerCase();
            return (
              <div key={msg.key} className="flex items-start gap-2">
                <div className="w-6 h-6 rounded-sm bg-[#2c303a] text-white text-[10px] font-mono font-bold flex items-center justify-center uppercase shrink-0 mt-0.5">
                  {msg.senderUsername.slice(0, 2)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        isSelf
                          ? 'text-[#0969da] dark:text-[#0ebeff]'
                          : 'text-[#181a1f] dark:text-[#f0f2f5]'
                      }`}
                    >
                      @{msg.senderUsername}
                    </span>
                    <span className="text-[10px] font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                      {msg.timeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#181a1f] dark:text-[#e1e4ea] whitespace-pre-wrap break-words mt-0.5 leading-relaxed">
                    {msg.text}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] space-y-2 shrink-0"
      >
        {error && (
          <p className="text-[11px] text-[#cf222e] dark:text-[#ff7b72]">{error}</p>
        )}
        <div className="flex items-end gap-1.5">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder={
              currentUser ? 'Message collaborators...' : 'Sign in to chat'
            }
            disabled={!currentUser || sending}
            className="flex-1 px-2.5 py-1.5 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#f8f9fb] dark:bg-[#131417] text-xs resize-none focus:outline-none focus:border-[#0969da] dark:focus:border-[#0ebeff]"
          />
          <button
            type="submit"
            disabled={!currentUser || sending || !input.trim()}
            aria-label="Send message"
            className="h-8 px-2.5 rounded bg-[#238636] hover:bg-[#2ea043] disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );
};
