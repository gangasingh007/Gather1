'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';

type DemoSeatState = 'AVAILABLE' | 'MINE' | 'HELD' | 'BOOKED';

const INITIAL_DEMO: Array<{ id: string; state: DemoSeatState }> = [
  { id: 'A1', state: 'BOOKED' },
  { id: 'A2', state: 'BOOKED' },
  { id: 'A3', state: 'MINE' },
  { id: 'A4', state: 'AVAILABLE' },
  { id: 'A5', state: 'HELD' },
  { id: 'A6', state: 'AVAILABLE' },
  { id: 'B1', state: 'AVAILABLE' },
  { id: 'B2', state: 'HELD' },
  { id: 'B3', state: 'AVAILABLE' },
  { id: 'B4', state: 'AVAILABLE' },
  { id: 'B5', state: 'BOOKED' },
  { id: 'B6', state: 'AVAILABLE' },
];

export function LivePreview() {
  const [seats, setSeats] = useState(INITIAL_DEMO);

  const toggleSeat = (id: string) => {
    setSeats((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (s.state === 'AVAILABLE') return { ...s, state: 'MINE' };
        if (s.state === 'MINE') return { ...s, state: 'AVAILABLE' };
        return s;
      }),
    );
  };

  return (
    <section className="bg-canvas-dark px-4 py-12 text-white md:px-6 md:py-24">
      <div className="mx-auto grid max-w-[1152px] grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-pink">
            LIVE CONCURRENCY PREVIEW
          </p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.2]">
            Zero double-bookings, visible in real time.
          </h2>
          <p className="mt-4 text-[16px] leading-[1.7] text-on-dark-muted">
            Click an open seat to preview an atomic hold. Every state pairs color with an icon or
            hatch pattern so availability is never conveyed by color alone.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3 text-[14px]">
            <div className="flex items-center gap-2">
              <span className="h-5 w-5 rounded-[4px] border border-white" />
              <span>Available</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] bg-accent-lime text-ink">
                <Check className="h-3.5 w-3.5" />
              </span>
              <span>Held by you</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="seat-held-other h-5 w-5 rounded-[4px] border border-white/30" />
              <span>Held by other</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] border border-hairline-violet text-on-dark-muted">
                <X className="h-3.5 w-3.5" />
              </span>
              <span>Booked</span>
            </div>
          </div>
        </div>

        <div className="rounded-[18px] border border-hairline-violet bg-night p-6 lg:col-span-7">
          <div className="mb-5 flex items-center justify-between border-b border-hairline-violet pb-3">
            <span className="font-mono text-[14px] text-on-dark-muted">STAGE // FRONT CONSOLE</span>
            <span className="font-mono text-[14px] text-accent-pink tabular-nums">TTL 09:42</span>
          </div>
          <div className="grid grid-cols-6 gap-3">
            {seats.map((seat) => {
              const interactive = seat.state === 'AVAILABLE' || seat.state === 'MINE';
              return (
                <button
                  key={seat.id}
                  type="button"
                  disabled={!interactive}
                  onClick={() => toggleSeat(seat.id)}
                  aria-label={`Seat ${seat.id} ${seat.state.toLowerCase()}`}
                  className={`flex min-h-[44px] items-center justify-center rounded-[6px] font-mono text-[13px] font-bold transition-colors ${
                    seat.state === 'MINE'
                      ? 'bg-accent-lime text-ink'
                      : seat.state === 'AVAILABLE'
                        ? 'border border-white text-white hover:bg-white/10'
                        : seat.state === 'HELD'
                          ? 'seat-held-other cursor-not-allowed border border-white/25 text-white'
                          : 'cursor-not-allowed border border-hairline-violet text-on-dark-muted'
                  }`}
                >
                  {seat.state === 'MINE' ? (
                    <span className="flex items-center gap-1">
                      <Check className="h-3.5 w-3.5" />
                      {seat.id}
                    </span>
                  ) : seat.state === 'BOOKED' ? (
                    <span className="flex items-center gap-1">
                      <X className="h-3.5 w-3.5" />
                      {seat.id}
                    </span>
                  ) : (
                    seat.id
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
