import React, { useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, Megaphone, X } from 'lucide-react';
import type { GlobalAnnouncement } from '../types';

interface AnnouncementBannerProps {
  announcements: GlobalAnnouncement[];
}

export const AnnouncementBanner: React.FC<AnnouncementBannerProps> = ({ announcements }) => {
  const [dismissedIds, setDismissedIds] = useState<Record<number, boolean>>({});

  const visible = announcements.filter((a) => a.is_active && !dismissedIds[a.id]);
  if (visible.length === 0) return null;

  return (
    <div className="border-b border-[#cfd5de] dark:border-[#2c303a] divide-y divide-[#cfd5de]/60 dark:divide-[#2c303a]">
      {visible.map((item) => {
        let styleClass =
          'bg-[#ddf4ff] dark:bg-[#0ebeff]/10 text-[#0969da] dark:text-[#0ebeff]';
        let Icon = Megaphone;

        if (item.severity === 'warning') {
          styleClass =
            'bg-[#fff8c5] dark:bg-[#eab308]/15 text-[#9a6700] dark:text-[#eab308]';
          Icon = AlertTriangle;
        } else if (item.severity === 'alert') {
          styleClass =
            'bg-[#ffebe9] dark:bg-[#f85149]/15 text-[#cf222e] dark:text-[#ff7b72]';
          Icon = AlertOctagon;
        } else if (item.severity === 'success') {
          styleClass =
            'bg-[#dafbe1] dark:bg-[#238636]/20 text-[#1a7f37] dark:text-[#47cf73]';
          Icon = CheckCircle2;
        }

        return (
          <div key={item.id} className={`px-4 lg:px-6 py-2 ${styleClass}`}>
            <div className="max-w-[1240px] mx-auto flex items-start sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0" />
                <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-mono font-bold uppercase text-[11px] tracking-wide">
                    [{item.severity}]
                  </span>
                  <span className="font-semibold text-[#181a1f] dark:text-[#f0f2f5]">
                    {item.title}:
                  </span>
                  <span className="text-[#181a1f] dark:text-[#e1e4ea]">{item.message}</span>
                  <span className="text-[11px] font-mono opacity-80">
                    -- @{item.created_by}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedIds((prev) => ({ ...prev, [item.id]: true }))}
                aria-label="Dismiss announcement"
                className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
