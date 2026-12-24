'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Calendar, MapPin, Search } from 'lucide-react';
import { AvailabilityBadge, type EventSummaryItem } from '@/components/landing/FeaturedEvents';
import { Footer } from '@/components/landing/Footer';
import { Navbar } from '@/components/landing/Navbar';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/States';
import { apiFetch, formatDateTime, formatInr } from '@/lib/api';

const CATEGORIES = ['All', 'Music', 'Tech', 'Comedy', 'Theater', 'Workshops', 'Nightlife'];

function EventsCatalog() {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get('category') || 'All';

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(initialCat);
  const [mode, setMode] = useState<'ALL' | 'SEATED' | 'GA'>('ALL');
  const [events, setEvents] = useState<EventSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (category !== 'All') params.set('category', category);
      if (mode !== 'ALL') params.set('mode', mode);
      const res = await apiFetch<{ events: EventSummaryItem[] }>(`/events?${params.toString()}`);
      setEvents(res.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load events');
    } finally {
      setLoading(false);
    }
  }, [query, category, mode]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  return (
    <div className="min-h-screen bg-canvas-dark text-white">
      <Navbar theme="dark" />
      <main className="mx-auto max-w-[1152px] px-4 py-12 md:px-6 md:py-16">
        <div className="max-w-3xl">
          <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-pink">
            DISCOVER LIVE EVENTS
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-[40px] font-medium leading-[1.1] md:text-[60px]">
            Find your next{' '}
            <span className="inline-block rounded-[4px] bg-accent-lime px-2.5 py-0.5 text-ink">
              room
            </span>
          </h1>
        </div>

        {/* Filter bar */}
        <div className="mt-8 flex flex-col gap-4 rounded-[12px] border border-hairline-violet bg-night p-4 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-light" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, venue, or city..."
              aria-label="Search events"
              className="h-[44px] w-full rounded-[6px] border border-hairline-cool bg-white pl-9 pr-3 text-[16px] text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'SEATED', 'GA'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`min-h-[44px] rounded-[8px] px-3.5 text-[13px] font-bold uppercase tracking-[0.2px] ${
                  mode === m
                    ? 'bg-white text-ink'
                    : 'bg-on-dark-faint text-white hover:bg-white/25'
                }`}
              >
                {m === 'ALL' ? 'All Modes' : m === 'SEATED' ? 'Seat Map' : 'General Admission'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[40px] rounded-[6px] border px-3 py-1.5 text-[14px] font-medium transition-colors ${
                category === cat
                  ? 'border-white bg-white text-ink'
                  : 'border-hairline-violet bg-night text-on-dark-muted hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="mt-10">
          {loading ? (
            <LoadingSkeleton rows={3} theme="dark" />
          ) : error ? (
            <ErrorState message={error} onRetry={() => void loadEvents()} theme="dark" />
          ) : events.length === 0 ? (
            <EmptyState
              message="No published events match those filters."
              actionLabel="Reset Filters"
              onAction={() => {
                setQuery('');
                setCategory('All');
                setMode('ALL');
              }}
              theme="dark"
            />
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
                      <h2 className="mt-3 text-[20px] font-semibold leading-[1.25] text-white group-hover:underline">
                        {evt.title}
                      </h2>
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
                      <span className="text-[14px] text-on-dark-muted">Starting from</span>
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
      </main>
      <Footer />
    </div>
  );
}

export default function EventsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas-dark" />}>
      <EventsCatalog />
    </Suspense>
  );
}
