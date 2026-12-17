'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';

interface CountdownProps {
  endsAt: string | null;
  pausedAt?: string | null;
  label?: string;
  variant?: 'beige' | 'admin';
  onExpire?: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function Countdown({ endsAt, pausedAt, label, variant = 'beige', onExpire }: CountdownProps) {
  const { serverOffsetMs } = useAuth();
  const [remainingMs, setRemainingMs] = useState<number>(0);

  useEffect(() => {
    if (!endsAt) {
      setRemainingMs(0);
      return;
    }

    const endMs = new Date(endsAt).getTime();

    if (pausedAt) {
      const pauseMs = new Date(pausedAt).getTime();
      setRemainingMs(Math.max(0, endMs - pauseMs));
      return;
    }

    let firedExpire = false;
    const tick = () => {
      const serverNow = Date.now() + serverOffsetMs;
      const diff = Math.max(0, endMs - serverNow);
      setRemainingMs(diff);
      if (diff === 0 && !firedExpire) {
        firedExpire = true;
        onExpire?.();
      }
    };

    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [endsAt, pausedAt, serverOffsetMs, onExpire]);

  if (!endsAt) return null;

  const isLow = remainingMs > 0 && remainingMs < 60_000;

  if (variant === 'admin') {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 font-mono text-xs">
        {label && <span className="text-neutral-500 uppercase tracking-wider">{label}</span>}
        {pausedAt ? (
          <span className="text-amber-600 font-semibold">PAUSED ({formatDuration(remainingMs)})</span>
        ) : (
          <span className={isLow ? 'text-red-600 font-bold' : 'text-neutral-900 font-semibold'}>
            {formatDuration(remainingMs)}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-lg border border-[#E8DFCF] bg-[#F0E8D4] px-3.5 py-1.5 font-mono text-sm">
      {label && <span className="text-[#6b5e54] text-xs uppercase tracking-wider">{label}</span>}
      {pausedAt ? (
        <span className="text-[#953F4A] font-semibold">PAUSED ({formatDuration(remainingMs)})</span>
      ) : (
        <span className={isLow ? 'text-[#C83D3C] font-bold animate-pulse' : 'text-[#1f1a17] font-semibold'}>
          {formatDuration(remainingMs)}
        </span>
      )}
    </div>
  );
}
