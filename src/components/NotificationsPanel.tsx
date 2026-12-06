import React from 'react';
import { Bell, Check, CheckCheck, GitFork, Star, UserPlus, MessageSquare, AtSign, Users, X } from 'lucide-react';
import { apiRequest, formatRelativeTime } from '../lib/api';
import type { NotificationRecord } from '../types';

interface NotificationsPanelProps {
  notifications: NotificationRecord[];
  onClose: () => void;
  onRefresh: () => void;
  onNavigate: (path: string) => void;
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  notifications,
  onClose,
  onRefresh,
  onNavigate,
}) => {
  const handleMarkAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    onRefresh();
  };

  const handleMarkRead = async (n: NotificationRecord) => {
    if (n.is_read === 0) {
      await apiRequest(`/api/notifications/${n.id}/read`, { method: 'POST' });
      onRefresh();
    }
    if (n.link) {
      onNavigate(n.link);
      onClose();
    }
  };

  const handleInviteRespond = async (inviteId: number, accept: boolean) => {
    await apiRequest(`/api/invites/${inviteId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ accept }),
    });
    onRefresh();
  };

  const renderIcon = (type: string) => {
    switch (type) {
      case 'star':
        return <Star className="w-3.5 h-3.5 text-[#9a6700] dark:text-[#e3b341]" />;
      case 'fork':
        return <GitFork className="w-3.5 h-3.5 text-[#0969da] dark:text-[#58a6ff]" />;
      case 'follow':
        return <UserPlus className="w-3.5 h-3.5 text-[#1a7f37] dark:text-[#3fb950]" />;
      case 'mention':
        return <AtSign className="w-3.5 h-3.5 text-[#8250df] dark:text-[#a371f7]" />;
      case 'collab_invite':
        return <Users className="w-3.5 h-3.5 text-[#0969da] dark:text-[#58a6ff]" />;
      default:
        return <MessageSquare className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="w-full max-w-md h-full bg-white dark:bg-[#161b22] border-l border-[#cfd5de] dark:border-[#2c303a] flex flex-col shadow-2xl">
        <div className="px-4 py-3 border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#656d76] dark:text-[#8b949e]" />
            <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
              Notifications
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {notifications.some((n) => n.is_read === 0) && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs text-[#0969da] dark:text-[#58a6ff] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#d0d7de] dark:divide-[#30363d]">
          {notifications.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[#1f2328] dark:text-[#e6edf3]">
                All caught up
              </p>
              <p className="text-xs text-[#656d76] dark:text-[#8b949e] mt-1">
                Notifications for stars, forks, followers, comments, mentions, and collaboration invites appear here.
              </p>
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3.5 transition-colors ${
                  n.is_read === 0
                    ? 'bg-[#ddf4ff]/35 dark:bg-[#1f6feb]/10'
                    : 'hover:bg-[#f6f8fa] dark:hover:bg-[#0d1117]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 shrink-0">{renderIcon(n.type)}</div>
                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n)}
                      className="text-left text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:text-[#0969da] dark:hover:text-[#58a6ff] cursor-pointer"
                    >
                      {n.title}
                    </button>
                    {n.body && (
                      <p className="text-xs text-[#656d76] dark:text-[#8b949e] mt-0.5 line-clamp-2">
                        {n.body}
                      </p>
                    )}
                    <p className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] mt-1 tabular-nums">
                      {formatRelativeTime(n.created_at)}
                    </p>

                    {n.type === 'collab_invite' && n.metadata?.inviteId && n.is_read === 0 && (
                      <div className="flex items-center gap-2 mt-2.5">
                        <button
                          type="button"
                          onClick={() => handleInviteRespond(n.metadata.inviteId!, true)}
                          className="h-7 px-2.5 rounded bg-[#1f883d] dark:bg-[#238636] text-white text-xs font-medium hover:bg-[#1a7f37] dark:hover:bg-[#2ea043] flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInviteRespond(n.metadata.inviteId!, false)}
                          className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
