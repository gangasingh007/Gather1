import Link from 'next/link';
import { Calendar, MapPin } from 'lucide-react';
import { formatDateTime, formatInr } from '@/lib/api';

export interface EventSummaryItem {
  id: string;
  title: string;
  slug: string;
  category: string;
  city: string;
  venue: string;
  coverImage: { url: string };
  inventoryMode: 'SEATED' | 'GA';
  startTime: string;
  minPricePaise: number;
  remainingCount: number;
  availabilityBadge: 'AVAILABLE' | 'SELLING_FAST' | 'SOLD_OUT';
}

export function AvailabilityBadge({
  badge,
  remaining,
}: {
  badge: EventSummaryItem['availabilityBadge'];
  remaining: number;
}) {
  if (badge === 'SOLD_OUT') {
    return (
      <span className="rounded-[4px] bg-on-dark-faint px-2.5 py-1 text-[12px] font-bold uppercase tracking-[0.2px] text-on-dark-muted">
        Sold out
      </span>
    );
  }
  if (badge === 'SELLING_FAST') {
    return (
      <span className="rounded-[4px] border border-accent-pink px-2.5 py-1 text-[12px] font-bold uppercase tracking-[0.2px] text-accent-pink">
        Selling fast · {remaining} left
      </span>
    );
  }
  return (
    <span className="rounded-[4px] bg-accent-violet px-2.5 py-1 text-[12px] font-bold uppercase tracking-[0.2px] text-white">
      {remaining} open
    </span>
  );
}

export function FeaturedEvents({ events }: { events: EventSummaryItem[] }) {
  return (
    <section className="bg-canvas-dark px-4 py-12 text-white md:px-6 md:py-24">
      <div className="mx-auto max-w-[1152px]">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-pink">
              FEATURED LINEUP
            </p>
            <h2 className="mt-2 font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.2]">
              Live this month
            </h2>
          </div>
          <Link
            href="/events"
            className="text-[14px] font-bold uppercase tracking-[0.2px] text-white underline underline-offset-4"
          >
            View Full Catalog
          </Link>
        </div>

        {events.length === 0 ? (
          <div className="rounded-[12px] border border-hairline-violet bg-night p-8 text-center">
            <p className="text-on-dark-muted">
              No featured events published yet. Seed sample events or publish one from Organizer.
            </p>
            <Link
              href="/events"
              className="mt-4 inline-flex min-h-[44px] items-center rounded-[8px] bg-white px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-ink"
            >
              Browse Events
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {events.map((evt) => (
              <Link
                key={evt.id}
                href={`/events/${evt.slug}`}
                className="group flex flex-col overflow-hidden rounded-[12px] border border-hairline-violet bg-night transition-colors hover:border-white/50"
              >
                <div className="relative h-48 w-full overflow-hidden bg-canvas-dark">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={evt.coverImage.url}
                    alt={evt.title}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute left-3 top-3 rounded-[4px] bg-night/90 px-2.5 py-1 text-[12px] font-bold uppercase tracking-[0.2px] text-white">
                    {evt.inventoryMode === 'SEATED' ? 'Seat Map' : 'General Admission'}
                  </div>
                </div>
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-bold uppercase tracking-[0.2px] text-accent-pink">
                        {evt.category}
                      </span>
                      <AvailabilityBadge
                        badge={evt.availabilityBadge}
                        remaining={evt.remainingCount}
                      />
                    </div>
                    <h3 className="mt-3 text-[20px] font-semibold leading-[1.25] text-white group-hover:underline">
                      {evt.title}
                    </h3>
                    <div className="mt-3 space-y-1.5 text-[14px] text-on-dark-muted">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 shrink-0" />
                        <span>{formatDateTime(evt.startTime)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0" />
                        <span>
                          {evt.venue}, {evt.city}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-hairline-violet pt-4">
                    <span className="text-[14px] text-on-dark-muted">From</span>
                    <span className="font-mono text-[16px] font-bold text-white tabular-nums">
                      {formatInr(evt.minPricePaise)}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
