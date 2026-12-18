'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';

export default function ParticipantLoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedIn = await login(username, password);
      if (loggedIn.role === 'ADMIN') {
        router.push('/admin');
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7EBE3] flex flex-col items-center justify-center px-4 text-[#1a1715]">
      <div className="w-full max-w-md">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-2 text-xs font-medium text-[#5e5349] hover:text-[#1a1715] transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Event Home
        </Link>

        <div className="rounded-2xl border border-[#DED0BE] bg-white p-8 shadow-sm">
          <div className="flex items-center gap-3">
            <Image
              src="/coloured_logo_whitebg.png"
              alt="SPACECON'27"
              width={140}
              height={36}
              preload
              className="h-9 w-auto object-contain"
            />
            <div>
              <h1 className="font-mythic text-lg font-bold tracking-wide text-[#1a1715]">
                Team Login
              </h1>
              <p className="text-xs text-[#6b5e54]">SPACECON&apos;27 CTF</p>
            </div>

          </div>

          <div className="mt-5 mb-5 flex items-start gap-2.5 rounded-xl border border-[#EADED5] bg-[#F7EBE3]/60 px-3.5 py-3 text-xs leading-relaxed text-[#5c5047]">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#953F4A]" />
            <p>
              Check the team leader&apos;s registered email for your team username and password.
              <span className="block mt-1 text-[#786a5e]">
                Didn&apos;t receive them? Please contact the organisers.
              </span>
            </p>
          </div>

          <form method="post" onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="team-username" className="mb-1.5 block text-xs font-medium text-[#4d433b]">
                Team Username
              </label>
              <input
                id="team-username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. team-alpha-1a2b"
                className="w-full rounded-lg border border-[#D8CBB8] bg-[#F7EBE3]/35 px-3.5 py-2.5 text-sm text-[#1a1715] placeholder-[#9c8c7e] focus:border-[#1a1715] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="team-password" className="mb-1.5 block text-xs font-medium text-[#4d433b]">
                Password
              </label>
              <div className="relative">
                <input
                  id="team-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••"
                  className="w-full rounded-lg border border-[#D8CBB8] bg-[#F7EBE3]/35 py-2.5 pl-3.5 pr-10 text-sm text-[#1a1715] placeholder-[#9c8c7e] focus:border-[#1a1715] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#786a5e] hover:text-[#1a1715]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-[#C83D3C]/30 bg-[#C83D3C]/10 px-3 py-2 text-xs text-[#953F4A]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1a1715] px-4 py-2.5 text-sm font-medium text-[#F7EBE3] transition hover:bg-[#332d29] disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
