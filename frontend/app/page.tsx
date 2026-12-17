'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';

const SCENES = [
  { id: 'trials', title: 'The Ten Trials', src: '/art/mythic-ember.jpg' },
  { id: 'sphinx', title: 'Precision & Tie-Breaks', src: '/art/mythic-sphinx.jpg' },
  { id: 'colosseum', title: 'The Knockout', src: '/art/mythic-storm.jpg' },
];

export default function LandingPage() {
  const [activeScene, setActiveScene] = useState(0);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const [scrolledPastHero, setScrolledPastHero] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      setActiveScene((prev) => (prev + 1) % SCENES.length);
    }, 6500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setScrolledPastHero(window.scrollY > window.innerHeight - 80);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  function handleMouseMove(e: React.MouseEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width - 0.5) * 18;
    const y = ((e.clientY - rect.top) / rect.height - 0.5) * 12;
    setPointer({ x, y });
  }

  return (
    <div className="min-h-screen bg-[#F7EBE3] text-[#1a1715] flex flex-col">
      {/* Transparent on Hero, Beige/Nude Theme on Scroll */}
      <header
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
          scrolledPastHero
            ? 'border-b border-[#DED0BE] bg-[#F7EBE3]/95 backdrop-blur-md shadow-xs'
            : 'border-b border-transparent bg-transparent'
        }`}
      >
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src={scrolledPastHero ? '/coloured_logo.png' : '/white_logo.png'}
              alt="SPACECON'27"
              width={136}
              height={36}
              preload
              className="h-8 w-auto object-contain"
            />
            <span
              className={`h-5 w-px hidden sm:inline-block transition-colors ${
                scrolledPastHero ? 'bg-[#D4C4B0]' : 'bg-white/25'
              }`}
            />
            <span
              className={`font-mythic text-sm font-bold tracking-widest hidden sm:inline-block transition-colors ${
                scrolledPastHero ? 'text-[#1a1715]' : 'text-[#F0E8D4]'
              }`}
            >
              SPACECON&apos;27
            </span>
          </Link>

          <Link
            href="/login"
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold uppercase tracking-wider transition ${
              scrolledPastHero
                ? 'bg-[#1a1715] text-[#F7EBE3] hover:bg-[#332d29]'
                : 'border border-white/25 bg-white/10 text-[#F7EBE3] backdrop-blur-md hover:bg-white hover:text-[#1a1715]'
            }`}
          >
            Team Login
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* Immersive Full-Viewport Hero */}
      <section
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setPointer({ x: 0, y: 0 })}
        className="relative min-h-[100svh] w-full overflow-hidden bg-[#0e0c0b] text-[#F7EBE3] flex flex-col pt-16"
      >
        {/* Full-bleed crossfading artwork with pointer parallax + Ken Burns */}
        <div
          className="absolute inset-[-24px] transition-transform duration-700 ease-out"
          style={{
            transform: `translate3d(${-pointer.x}px, ${-pointer.y}px, 0)`,
          }}
        >
          {SCENES.map((scene, idx) => (
            <div
              key={scene.id}
              className={`absolute inset-0 transition-opacity duration-1000 ${
                idx === activeScene ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              <Image
                src={scene.src}
                alt={scene.title}
                fill
                sizes="100vw"
                preload={idx === 0}
                className="object-cover object-center landing-ken-burns"
              />
            </div>
          ))}
        </div>

        {/* Radial & vertical atmospheric scrims centered behind typography */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0b0e17]/70 via-[#0b0e17]/5 to-[#0b0e17]/85" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(11,14,23,0.55)_0%,rgba(11,14,23,0.1)_60%,rgba(11,14,23,0.65)_100%)]" />

        {/* Centered Monumental Hero */}
        <div className="relative z-20 flex-1 flex items-center justify-center px-6 py-12 text-center">
          <div className="mx-auto max-w-4xl space-y-6">
            <h1 className="landing-fade-up landing-delay-1 font-mythic text-5xl sm:text-7xl lg:text-8xl font-black tracking-[0.04em] text-[#F7EBE3] leading-[1.04] drop-shadow-[0_6px_32px_rgba(0,0,0,0.65)]">
              CAPTURE THE FLAG
            </h1>

            <p className="landing-fade-up landing-delay-2 mx-auto max-w-2xl text-base sm:text-lg text-[#EAE0D5]/90 leading-relaxed">
              A two-phase technical treasure hunt across{' '}
              <span className="font-semibold text-white">
                Algorithms, Discrete Math, Cryptography, and Computer Science
              </span>
              . Outscore the field in 10 timed sets, then battle 1v1 in the Knockout.
            </p>

            <div className="landing-fade-up landing-delay-3 flex flex-wrap items-center justify-center gap-3 pt-3">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg bg-[#DC5849] px-7 py-3.5 text-sm font-semibold text-[#F7EBE3] shadow-lg shadow-black/40 transition hover:-translate-y-0.5 hover:bg-[#c8493b]"
              >
                Enter Competition
                <ArrowUpRight className="h-4 w-4" />
              </Link>
              <a
                href="#format"
                className="inline-flex items-center rounded-lg border border-white/25 bg-black/25 px-6 py-3.5 text-sm font-medium text-[#F0E8D4] backdrop-blur-sm transition hover:bg-white/10"
              >
                View Rules &amp; Format
              </a>
            </div>
          </div>
        </div>
      </section>

      <main className="flex-1">
        {/* Format Section */}
        <section id="format" className="bg-[#F0E8D4]/60">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#2F5B90]">
                  Competition Structure
                </div>
                <h2 className="font-mythic mt-1 text-2xl sm:text-3xl font-bold text-[#1a1715]">
                  Two Phases. Zero Shortcuts.
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="group overflow-hidden rounded-xl border border-[#DED0BE] bg-white transition hover:-translate-y-1 hover:shadow-md">
                <div className="relative h-44 w-full overflow-hidden">
                  <Image
                    src="/art/phase1-trials.jpg"
                    alt="Elimination Round"
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover transition duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                  <span className="absolute bottom-3 left-4 font-mono text-xs font-semibold uppercase tracking-widest text-[#F7EBE3]">
                    01 / Elimination Round • 2 Hours
                  </span>
                </div>

                <div className="p-7 space-y-4">
                  <h3 className="font-mythic text-xl font-bold text-[#1a1715]">
                    10 Problem Sets, 1-of-3 Lock
                  </h3>

                  <p className="text-sm text-[#4d433b] leading-relaxed">
                    Each set covers a topic with three tiers (A, B, C). Once your team opens a problem, the other two in that set are permanently locked. Wrong submissions cost 1 flag; Top 8 teams advance.
                  </p>

                  <div className="grid grid-cols-3 gap-2 pt-2 text-center">
                    <div className="rounded-lg bg-[#F7EBE3] px-3 py-2">
                      <div className="font-mono text-sm font-bold text-[#1a1715]">10</div>
                      <div className="text-[11px] text-[#5e5349]">Sets</div>
                    </div>
                    <div className="rounded-lg bg-[#F7EBE3] px-3 py-2">
                      <div className="font-mono text-sm font-bold text-[#953F4A]">-1</div>
                      <div className="text-[11px] text-[#5e5349]">Wrong Flag</div>
                    </div>
                    <div className="rounded-lg bg-[#F7EBE3] px-3 py-2">
                      <div className="font-mono text-sm font-bold text-[#007969]">Top 8</div>
                      <div className="text-[11px] text-[#5e5349]">Qualify</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="group overflow-hidden rounded-xl border border-[#DED0BE] bg-white transition hover:-translate-y-1 hover:shadow-md">
                <div className="relative h-44 w-full overflow-hidden">
                  <Image
                    src="/art/phase2-arena.jpg"
                    alt="Knockout Bracket"
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover transition duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                  <span className="absolute bottom-3 left-4 font-mono text-xs font-semibold uppercase tracking-widest text-[#F7EBE3]">
                    02 / Knockout Bracket • 1v1 Matches
                  </span>
                </div>

                <div className="p-7 space-y-4">
                  <h3 className="font-mythic text-xl font-bold text-[#1a1715]">
                    Category Vote &amp; Live Race
                  </h3>

                  <p className="text-sm text-[#4d433b] leading-relaxed">
                    Seeded 1-8 in single-elimination matches (Best-of-3 QF/SF, Best-of-5 Final). Teams rank 3 categories in 60 seconds, then race for 10 minutes - first correct answer wins the point.
                  </p>

                  <div className="grid grid-cols-3 gap-2 pt-2 text-center">
                    <div className="rounded-lg bg-[#F7EBE3] px-3 py-2">
                      <div className="font-mono text-sm font-bold text-[#1a1715]">60s</div>
                      <div className="text-[11px] text-[#5e5349]">Vote Window</div>
                    </div>
                    <div className="rounded-lg bg-[#F7EBE3] px-3 py-2">
                      <div className="font-mono text-sm font-bold text-[#2F5B90]">10m</div>
                      <div className="text-[11px] text-[#5e5349]">Per Problem</div>
                    </div>
                    <div className="rounded-lg bg-[#F7EBE3] px-3 py-2">
                      <div className="font-mono text-sm font-bold text-[#953F4A]">Bo3 / Bo5</div>
                      <div className="text-[11px] text-[#5e5349]">Format</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Schedule Strip */}
        <section id="schedule" className="border-t border-[#DED0BE]">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <div className="mb-8">
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#953F4A]">
                Event Day
              </div>
              <h2 className="font-mythic mt-1 text-2xl font-bold text-[#1a1715]">
                Schedule (IST)
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { time: '12:00 PM', title: 'Reporting & Login Opens', note: 'Verify college IDs' },
                { time: '12:30 - 2:30 PM', title: 'Phase 1: Elimination', note: 'All registered teams' },
                { time: '3:00 - 4:30 PM', title: 'Phase 2: QF & Semi-Finals', note: 'Top 8 seeded teams' },
                { time: '4:30 - 5:15 PM', title: 'The Final (Best-of-5)', note: 'Championship match' },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-[#DED0BE] bg-white p-5 space-y-1.5 transition hover:-translate-y-0.5 hover:border-[#953F4A]/50"
                >
                  <div className="font-mono text-xs font-semibold text-[#2F5B90]">{item.time}</div>
                  <div className="text-sm font-semibold text-[#1a1715]">{item.title}</div>
                  <div className="text-xs text-[#6b5e54]">{item.note}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DED0BE] bg-[#F0E8D4]/50 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 text-xs text-[#5e5349]">
          <span>SPACECON&apos;27 Capture The Flag</span>
          <span>NSUT Main Campus, Dwarka</span>
        </div>
      </footer>
    </div>
  );
}
