import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';

export function Hero() {
  return (
    <section className="hero-starfield relative overflow-hidden bg-canvas-dark px-4 py-12 text-white md:px-6 md:py-24">
      <div className="mx-auto max-w-[1152px]">
        <div className="max-w-4xl">
          <p className="mb-4 inline-flex items-center gap-2 text-[14px] font-bold uppercase tracking-[0.2px] text-accent-pink">
            <Sparkles className="h-4 w-4" />
            <span>REAL-TIME SEAT HOLDS · SIGNED QR PASSES</span>
          </p>

          <h1 className="font-[family-name:var(--font-display)] text-[44px] font-bold leading-[1.1] tracking-tight sm:text-[64px] lg:text-[88px] lg:leading-[1.15]">
            Live events,{' '}
            <span className="inline-block rounded-[4px] bg-accent-lime px-3 py-0.5 text-ink">
              locked
            </span>{' '}
            to the millisecond<span className="text-accent-pink">.</span>
          </h1>

          <p className="mt-6 max-w-2xl text-[16px] leading-[2] text-on-dark-muted">
            Discover concerts, underground sets, and engineering summits. Hold your exact seats in
            real time without double-bookings, pay cleanly, and walk in with a cryptographically
            signed QR pass.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/events"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] bg-white px-5 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-ink transition-colors hover:bg-press-light active:text-ink-press"
            >
              <span>Browse Live Events</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/organizer"
              className="inline-flex min-h-[44px] items-center rounded-[8px] bg-on-dark-faint px-5 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-white transition-colors hover:bg-white/25"
            >
              Host an Event
            </Link>
          </div>
        </div>

        {/* Subtle ticket-stub decoration hidden below 640px per DESIGN.md */}
        <div
          aria-hidden="true"
          className="mt-12 hidden items-center justify-between rounded-[12px] border border-hairline-violet bg-night px-6 py-4 sm:flex"
        >
          <div className="flex items-center gap-4">
            <span className="rounded-[4px] border border-accent-pink px-2 py-1 text-[12px] font-bold uppercase tracking-[0.2px] text-accent-pink">
              CONCURRENCY ENGINE
            </span>
            <span className="font-mono text-[14px] text-on-dark-muted">
              HOLD_TTL: 10m00s · LOCK: REDIS_LUA + MONGO_TXN · QR: HMAC_SHA256
            </span>
          </div>
          <span className="font-mono text-[14px] text-white tabular-nums">STATUS: ONLINE</span>
        </div>
      </div>
    </section>
  );
}
