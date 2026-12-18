'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { Megaphone, ShieldCheck, X } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { apiFetch } from '@/lib/api';
import { Announcement } from '@/lib/types';

interface BroadcastSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onUnreadChange?: (hasUnread: boolean) => void;
}

export function BroadcastSidebar({
  mobileOpen,
  onCloseMobile,
  onUnreadChange,
}: BroadcastSidebarProps) {
  const { token, socket } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const unlockedRef = useRef(false);

  useEffect(() => {
    const audio = new Audio('/message.mp3');
    audio.preload = 'auto';
    audioRef.current = audio;

    // Unlock HTMLAudioElement on first user gesture so Socket.IO callbacks can play sound
    const unlock = () => {
      if (unlockedRef.current || !audioRef.current) return;
      unlockedRef.current = true;
      const a = audioRef.current;
      a.muted = true;
      a.play()
        .then(() => {
          a.pause();
          a.currentTime = 0;
          a.muted = false;
        })
        .catch(() => {
          a.muted = false;
          unlockedRef.current = false;
        });
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const loadAnnouncements = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch<{ announcements: Announcement[] }>('/api/announcements', {
        token,
      });
      setAnnouncements(res.announcements);
    } catch {
      // ignore transient errors
    }
  }, [token]);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  useEffect(() => {
    if (mobileOpen) {
      onUnreadChange?.(false);
    }
  }, [mobileOpen, onUnreadChange]);

  useEffect(() => {
    if (!socket) return;

    const onNew = (payload: { announcement: Announcement }) => {
      setAnnouncements((prev) => {
        if (prev.some((a) => a.id === payload.announcement.id)) return prev;
        return [payload.announcement, ...prev];
      });
      if (!mobileOpen) {
        onUnreadChange?.(true);
      }

      const audio = audioRef.current ?? new Audio('/message.mp3');
      audio.muted = false;
      audio.currentTime = 0;
      void audio.play().catch(() => {});

      toast.info('You received a message from organisers', {
        description: payload.announcement.title,
      });
    };

    const onDeleted = (payload: { announcementId: string }) => {
      setAnnouncements((prev) => {
        const next = prev.filter((a) => a.id !== payload.announcementId);
        if (next.length === 0) onUnreadChange?.(false);
        return next;
      });
    };

    socket.on('announcement:new', onNew);
    socket.on('announcement:deleted', onDeleted);

    return () => {
      socket.off('announcement:new', onNew);
      socket.off('announcement:deleted', onDeleted);
    };
  }, [socket, mobileOpen, onUnreadChange]);

  const panelBody = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col border-l border-[#DDD0BE] bg-[#EDE0D0] text-[#1f1a17]">
      <div className="flex items-center justify-between border-b border-[#DDD0BE] bg-[#E6D7C4]/60 px-4 py-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#953F4A]">
            <ShieldCheck className="h-3.5 w-3.5" />
            From Organisers
          </div>
          <h2 className="mt-0.5 text-sm font-semibold text-[#1f1a17]">Broadcasts</h2>
        </div>

        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close broadcasts"
            className="rounded-lg p-1 text-[#5c5047] hover:bg-[#DFCEBA]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {announcements.length === 0 ? (
          <div className="rounded-xl border border-[#DDD0BE] bg-[#FAF4EE] p-6 text-center">
            <Megaphone className="mx-auto h-5 w-5 text-[#9c8c7e] mb-1.5" />
            <div className="text-xs font-medium text-[#1f1a17]">No broadcasts yet</div>
            <p className="mt-1 text-[11px] text-[#786a5e]">
              Updates from organisers appear here.
            </p>
          </div>
        ) : (
          announcements.map((a) => (
            <article
              key={a.id}
              className="rounded-xl border border-[#DDD0BE] bg-[#FAF4EE] p-3.5 space-y-1.5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded border border-[#953F4A]/25 bg-[#F0E8D4] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#953F4A]">
                  Organisers
                </span>
                <time className="font-mono text-[10px] text-[#786a5e]">
                  {new Date(a.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </div>

              <h3 className="text-xs font-semibold text-[#1f1a17]">{a.title}</h3>
              <p className="text-[11px] leading-relaxed text-[#4a3f37] whitespace-pre-wrap">
                {a.bodyMd}
              </p>
            </article>
          ))
        )}
      </div>
    </div>
  );

  return (
    <>
      <Toaster richColors position="top-right" />

      {/* Fixed Thin Right Sidebar on xl+ */}
      <aside className="hidden xl:block xl:w-64 xl:shrink-0 xl:sticky xl:top-0 xl:h-screen">
        {panelBody(false)}
      </aside>

      {/* Slide-over Drawer on < xl */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
          <div className="flex-1 bg-black/40" onClick={onCloseMobile} />
          <div className="w-64 shrink-0 shadow-2xl">{panelBody(true)}</div>
        </div>
      )}
    </>
  );
}
