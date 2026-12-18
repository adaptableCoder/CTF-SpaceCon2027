'use client';

import { useState } from 'react';
import { Megaphone, Menu } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { ParticipantLeftSidebar } from './ParticipantLeftSidebar';
import { BroadcastSidebar } from './BroadcastSidebar';

export function ParticipantShell({ children }: { children: React.ReactNode }) {
  const { team } = useAuth();
  const [leftMobileOpen, setLeftMobileOpen] = useState(false);
  const [rightMobileOpen, setRightMobileOpen] = useState(false);
  const [hasUnreadBroadcast, setHasUnreadBroadcast] = useState(false);

  if (!team) return null;

  return (
    <div className="min-h-screen beige-workspace flex flex-col lg:flex-row">
      <ParticipantLeftSidebar
        mobileOpen={leftMobileOpen}
        onCloseMobile={() => setLeftMobileOpen(false)}
      />

      {/* Mobile / Tablet Top Bar */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-[#DDD0BE] bg-[#EDE0D0]/95 px-4 py-3 backdrop-blur-md xl:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setLeftMobileOpen(true)}
            aria-label="Open navigation"
            className="rounded-lg border border-[#E8DFCF] bg-white p-2 text-[#1f1a17] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="font-mythic text-sm font-bold tracking-wider text-[#1f1a17] lg:hidden">
            SPACECON&apos;27
          </span>
        </div>

        <button
          type="button"
          onClick={() => setRightMobileOpen(true)}
          className="relative inline-flex items-center gap-1.5 rounded-lg border border-[#E8DFCF] bg-white px-3 py-1.5 text-xs font-medium text-[#1f1a17] hover:bg-[#EEE4CE]"
        >
          <Megaphone className="h-3.5 w-3.5 text-[#953F4A]" />
          <span>Broadcasts</span>
          {hasUnreadBroadcast && (
            <span
              aria-label="Unread broadcast"
              className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#DC5849] ring-2 ring-[#F7EBE1]"
            />
          )}
        </button>
      </header>

      {/* Main Content */}
      <div className="flex-1 min-w-0">{children}</div>

      <BroadcastSidebar
        mobileOpen={rightMobileOpen}
        onCloseMobile={() => setRightMobileOpen(false)}
        onUnreadChange={setHasUnreadBroadcast}
      />
    </div>
  );
}
