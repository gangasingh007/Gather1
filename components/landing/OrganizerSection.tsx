import Link from 'next/link';
import { BarChart3, CheckCircle2, ScanLine } from 'lucide-react';

export function OrganizerSection() {
  return (
    <section className="bg-canvas-dark px-4 py-12 text-white md:px-6 md:py-24">
      <div className="mx-auto grid max-w-[1152px] grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-pink">
            FOR ORGANIZERS
          </p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.2]">
            Run doors with live telemetry.
          </h2>
          <p className="mt-4 text-[16px] leading-[1.7] text-on-dark-muted">
            Generate multi-section seat maps in seconds, broadcast live announcements to ticket
            holders, export attendee rosters as CSV, and scan QR passes with instant
            Admitted / Already Used / Invalid verification.
          </p>
          <ul className="mt-6 space-y-3 text-[15px]">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-accent-pink" />
              <span>Admin-verified organizers for marketplace trust</span>
            </li>
            <li className="flex items-center gap-2.5">
              <ScanLine className="h-5 w-5 text-accent-pink" />
              <span>Atomic single-scan QR check-in across multiple door devices</span>
            </li>
            <li className="flex items-center gap-2.5">
              <BarChart3 className="h-5 w-5 text-accent-pink" />
              <span>Real-time revenue, promo codes, and bulk cancellation refunds</span>
            </li>
          </ul>
          <div className="mt-8">
            <Link
              href="/organizer"
              className="inline-flex min-h-[44px] items-center rounded-[8px] bg-white px-5 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-ink hover:bg-press-light"
            >
              Open Organizer Console
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:col-span-6">
          <div className="rounded-[12px] border border-hairline-violet bg-night p-5">
            <div className="text-[13px] font-bold uppercase tracking-[0.2px] text-on-dark-muted">
              HOLD CONCURRENCY
            </div>
            <div className="mt-3 font-mono text-[32px] font-bold text-white tabular-nums">
              1 / 100
            </div>
            <p className="mt-2 text-[14px] text-on-dark-muted">
              Guaranteed single winner under simultaneous seat contention.
            </p>
          </div>
          <div className="rounded-[12px] border border-hairline-violet bg-night p-5">
            <div className="text-[13px] font-bold uppercase tracking-[0.2px] text-on-dark-muted">
              DOOR SCAN LATENCY
            </div>
            <div className="mt-3 font-mono text-[32px] font-bold text-accent-pink tabular-nums">
              &lt; 25ms
            </div>
            <p className="mt-2 text-[14px] text-on-dark-muted">
              Atomic MongoDB state lock prevents duplicate ticket entry.
            </p>
          </div>
          <div className="col-span-2 rounded-[12px] border border-hairline-violet bg-night p-5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold uppercase tracking-[0.2px] text-on-dark-muted">
                WEBHOOK IDEMPOTENCY
              </span>
              <span className="font-mono text-[13px] text-white">HMAC-SHA256</span>
            </div>
            <p className="mt-2 text-[14px] text-on-dark-muted">
              Raw-body verification + unique payment ledger ensures zero duplicate charges or missed
              late-hold refunds.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
