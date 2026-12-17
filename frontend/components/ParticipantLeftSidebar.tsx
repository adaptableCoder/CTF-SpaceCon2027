'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { Compass, FileDown, LogOut, Swords, Trophy, X } from 'lucide-react';
import { useAuth } from './AuthProvider';

interface ParticipantLeftSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function ParticipantLeftSidebar({
  mobileOpen,
  onCloseMobile,
}: ParticipantLeftSidebarProps) {
  const { team, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  if (!team) return null;

  const navItems = [
    { href: '/dashboard', label: 'Phase 1: Elimination Round', icon: Compass },
    { href: '/knockout', label: 'Phase 2: Knockout', icon: Swords },
    { href: '/leaderboard', label: 'Standings', icon: Trophy },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between border-r border-[#EADED5] bg-[#F7EBE1]">
      <div>
        <div className="flex items-center justify-between border-b border-[#EADED5] px-5 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <Image
              src="/black_logo_withoutbg.png"
              alt="SPACECON'27"
              width={128}
              height={32}
              preload
              className="h-8 w-auto object-contain"
            />
            <span className="font-mythic text-sm font-bold tracking-wider text-[#1f1a17]">
              SPACECON&apos;27
            </span>
          </Link>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="rounded-lg p-1 text-[#5c5047] hover:bg-[#EEE4CE] lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onCloseMobile}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-[#1f1a17] text-[#F7EBE3]'
                    : 'text-[#5c5047] hover:bg-[#EEE4CE] hover:text-[#1f1a17]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}

          <div className="pt-2 mt-2 border-t border-[#EADED5]">
            <a
              href="/CTF-Rulebook.pdf"
              download="SPACECON27-CTF-Rulebook.pdf"
              onClick={onCloseMobile}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-[#5c5047] transition hover:bg-[#EEE4CE] hover:text-[#1f1a17]"
            >
              <FileDown className="h-4 w-4 shrink-0" />
              Rulebook (PDF)
            </a>
          </div>
        </nav>
      </div>

      <div className="space-y-3 border-t border-[#EADED5] p-4">
        <div className="px-2">
          <div className="text-sm font-semibold text-[#1f1a17] truncate">{team.teamName}</div>
          <div className="text-xs font-mono text-[#786a5e]">@{team.username}</div>
        </div>

        <button
          type="button"
          onClick={() => {
            logout();
            router.push('/login');
          }}
          className="flex w-full items-center gap-2 rounded-lg border border-[#E8DFCF] bg-white px-3 py-2 text-xs font-medium text-[#1f1a17] transition hover:bg-[#EEE4CE]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0 shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/40" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
}
