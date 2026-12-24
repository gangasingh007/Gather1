import Link from 'next/link';
import { Ticket } from 'lucide-react';

export function Footer() {
  return (
    <footer className="bg-canvas-light text-ink">
      {/* Lime squiggle divider per DESIGN.md */}
      <div className="w-full overflow-hidden bg-canvas-dark leading-none" aria-hidden="true">
        <svg
          viewBox="0 0 1440 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-8 w-full preserve-3d"
          preserveAspectRatio="none"
        >
          <path
            d="M0 24C120 4 240 40 360 20C480 0 600 40 720 20C840 0 960 40 1080 20C1200 0 1320 40 1440 20V40H0V24Z"
            fill="#ffffff"
          />
          <path
            d="M0 24C120 4 240 40 360 20C480 0 600 40 720 20C840 0 960 40 1080 20C1200 0 1320 40 1440 20"
            stroke="#c2ef4e"
            strokeWidth="4"
          />
        </svg>
      </div>

      <div className="mx-auto flex max-w-[1152px] flex-col justify-between gap-8 px-4 py-12 md:flex-row md:items-center md:px-6">
        <div>
          <div className="flex items-center gap-2 font-[family-name:var(--font-display)] text-[20px] font-bold">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] bg-primary text-accent-lime">
              <Ticket className="h-4 w-4" />
            </span>
            <span>GATHER</span>
          </div>
          <p className="mt-2 text-[14px] text-muted-light">
            Real-time event booking, atomic seat holds & signed QR entry.
          </p>
        </div>

        <nav className="flex flex-wrap gap-6 text-[14px] font-medium text-accent-violet" aria-label="Footer">
          <Link href="/events" className="hover:underline">
            Browse Events
          </Link>
          <Link href="/bookings" className="hover:underline">
            My Passes
          </Link>
          <Link href="/organizer" className="hover:underline">
            Organizer Console
          </Link>
          <Link href="/login" className="hover:underline">
            Sign In
          </Link>
        </nav>
      </div>
    </footer>
  );
}
