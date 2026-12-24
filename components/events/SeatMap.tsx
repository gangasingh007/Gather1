'use client';

import { useMemo, useState } from 'react';
import { Check, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface SeatDTO {
  id: string;
  tierId: string;
  section: string;
  row: string;
  number: number;
  label: string;
  isDisabled: boolean;
  status: 'AVAILABLE' | 'HELD' | 'BOOKED';
  isHeldByMe: boolean;
}

export function SeatMap({
  seats,
  selectedSeatIds,
  onToggleSeat,
}: {
  seats: SeatDTO[];
  selectedSeatIds: string[];
  onToggleSeat: (seatId: string) => void;
}) {
  const [zoom, setZoom] = useState(1);

  const groupedBySection = useMemo(() => {
    const sections = new Map<string, Map<string, SeatDTO[]>>();
    for (const seat of seats) {
      if (!sections.has(seat.section)) sections.set(seat.section, new Map());
      const rows = sections.get(seat.section)!;
      if (!rows.has(seat.row)) rows.set(seat.row, []);
      rows.get(seat.row)!.push(seat);
    }
    return sections;
  }, [seats]);

  const selectedSet = new Set(selectedSeatIds);

  return (
    <div className="rounded-[18px] border border-hairline-violet bg-night p-4 md:p-6">
      {/* Legend + Zoom controls */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-hairline-violet pb-4">
        <div className="flex flex-wrap items-center gap-4 text-[13px]">
          <div className="flex items-center gap-2">
            <span className="h-5 w-5 rounded-[4px] border border-white" />
            <span>Available</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] bg-accent-lime text-ink">
              <Check className="h-3.5 w-3.5" />
            </span>
            <span>Selected / Held by you</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="seat-held-other h-5 w-5 rounded-[4px] border border-white/25" />
            <span>Held by other</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-[4px] border border-hairline-violet text-on-dark-muted">
              <X className="h-3.5 w-3.5" />
            </span>
            <span>Booked</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out seat map"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-hairline-violet text-white hover:bg-white/10"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="Reset seat map zoom"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-hairline-violet text-white hover:bg-white/10"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in seat map"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-hairline-violet text-white hover:bg-white/10"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Stage banner */}
      <div className="mb-6 rounded-[6px] border border-hairline-violet bg-canvas-dark py-2 text-center font-mono text-[13px] tracking-widest text-on-dark-muted">
        STAGE / FRONT OF ROOM
      </div>

      {/* Pan + zoom container */}
      <div className="overflow-x-auto pb-2">
        <div
          style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
          className="min-w-max space-y-6 transition-transform"
        >
          {[...groupedBySection.entries()].map(([sectionName, rowsMap]) => (
            <div key={sectionName} className="space-y-2.5">
              <div className="font-mono text-[13px] font-bold uppercase tracking-wider text-accent-pink">
                SECTION: {sectionName}
              </div>
              {[...rowsMap.entries()].map(([rowName, rowSeats]) => (
                <div key={rowName} className="flex items-center gap-2">
                  <span className="w-7 font-mono text-[13px] text-on-dark-muted">{rowName}</span>
                  <div className="flex items-center gap-2">
                    {rowSeats.map((seat) => {
                      if (seat.isDisabled) {
                        return (
                          <div
                            key={seat.id}
                            aria-hidden="true"
                            className="h-[44px] w-[44px] rounded-[6px] border border-dashed border-hairline-violet/40 opacity-30"
                          />
                        );
                      }

                      const isSelected = selectedSet.has(seat.id);
                      const isBooked = seat.status === 'BOOKED';
                      const isHeldByOther = seat.status === 'HELD' && !seat.isHeldByMe;
                      const isMine = isSelected || seat.isHeldByMe;
                      const canClick = !isBooked && !isHeldByOther;

                      return (
                        <button
                          key={seat.id}
                          type="button"
                          disabled={!canClick}
                          onClick={() => onToggleSeat(seat.id)}
                          aria-pressed={isSelected}
                          aria-label={`${seat.label} — ${
                            isMine
                              ? 'selected or held by you'
                              : isHeldByOther
                                ? 'held by another attendee'
                                : isBooked
                                  ? 'booked'
                                  : 'available'
                          }`}
                          className={`flex h-[44px] w-[44px] items-center justify-center rounded-[6px] font-mono text-[12px] font-bold transition-colors ${
                            isMine
                              ? 'bg-accent-lime text-ink'
                              : isHeldByOther
                                ? 'seat-held-other cursor-not-allowed border border-white/25 text-white'
                                : isBooked
                                  ? 'cursor-not-allowed border border-hairline-violet text-on-dark-muted'
                                  : 'border border-white text-white hover:bg-white/15'
                          }`}
                        >
                          {isMine ? (
                            <span className="flex items-center gap-0.5">
                              <Check className="h-3.5 w-3.5" />
                              {seat.number}
                            </span>
                          ) : isBooked ? (
                            <span className="flex items-center gap-0.5">
                              <X className="h-3.5 w-3.5" />
                              {seat.number}
                            </span>
                          ) : (
                            seat.number
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
