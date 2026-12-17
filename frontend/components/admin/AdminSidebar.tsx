'use client';

import Link from 'next/link';
import Image from 'next/image';
import {
  Clock,
  ExternalLink,
  Layers,
  LogOut,
  Megaphone,
  ScrollText,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { AdminUser } from '@/lib/types';
import { AdminTab } from './types';

export const ADMIN_NAV_ITEMS: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'problems', label: 'Problems Bank', icon: Layers },
  { id: 'teams', label: 'Import Teams', icon: Users },
  { id: 'event', label: 'Event & Timers', icon: Clock },
  { id: 'leaderboard', label: 'Phase 1 Standings', icon: Trophy },
  { id: 'knockout', label: 'Knockout', icon: Swords },
  { id: 'broadcasts', label: 'Broadcasts', icon: Megaphone },
  { id: 'logs', label: 'Audit Logs', icon: ScrollText },
];

interface AdminSidebarProps {
  admin: AdminUser;
  activeTab: AdminTab;
  mobileOpen: boolean;
  onSelectTab: (tab: AdminTab) => void;
  onCloseMobile: () => void;
  onLogout: () => void;
}

export function AdminSidebar({
  admin,
  activeTab,
  mobileOpen,
  onSelectTab,
  onCloseMobile,
  onLogout,
}: AdminSidebarProps) {
  const sidebarBody = (
    <div className="flex h-full flex-col justify-between bg-neutral-950 text-white">
      <div>
        <div className="flex items-center justify-between border-b border-neutral-800 px-5 py-5">
          <div className="flex items-center gap-3">
            <Image
              src="/white_logo.png"
              alt="SPACECON'27"
              width={128}
              height={32}
              preload
              className="h-8 w-auto object-contain"
            />
            <div>
              <div className="text-sm font-semibold tracking-tight">SPACECON&apos;27</div>
              <div className="text-[11px] text-neutral-400">Admin Panel</div>
            </div>
          </div>

          <button
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-900 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 p-3">
          {ADMIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-white text-neutral-950'
                    : 'text-neutral-400 hover:bg-neutral-900 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-neutral-800 p-4">
        <Link
          href="/"
          target='_blank'
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-neutral-400 transition hover:bg-neutral-900 hover:text-white"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Participant platform
        </Link>

        <button
          onClick={onLogout}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-neutral-400 transition hover:bg-neutral-900 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarBody}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0 shadow-2xl">{sidebarBody}</div>
          <div className="flex-1 bg-black/50" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
}
