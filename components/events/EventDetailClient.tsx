'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Calendar, Check, MapPin, Minus, Plus, Ticket } from 'lucide-react';
import { SeatMap, type SeatDTO } from '@/components/events/SeatMap';
import { useAuth } from '@/components/providers/AuthProvider';
import { OfflineReconnectingBanner } from '@/components/ui/States';
import { ApiError, apiFetch, formatDateTime, formatInr } from '@/lib/api';
import { getAuthenticatedSocket } from '@/lib/socket';

export interface TierDTO {
  id: string;
  name: string;
  pricePaise: number;
  perks: string[];
  isFeatured: boolean;
  capacity: number;
  available: number;
}

export interface EventDetailPayload {
  event: {
    id: string;
    title: string;
    slug: string;
    description: string;
    category: string;
    city: string;
    venue: string;
    coverImage: { url: string };
    inventoryMode: 'SEATED' | 'GA';
    status: string;
    startTime: string;
    endTime: string;
    cancellationCutoffHours: number;
    totalCapacity: number;
    minPricePaise: number;
  };
  tiers: TierDTO[];
  seats: SeatDTO[];
  activeHold: {
    id: string;
    expiresAt: string;
    seatIds: string[];
    totalPaise: number;
  } | null;
  announcements: Array<{ id: string; message: string; createdAt: string }>;
}

export function EventDetailClient({ initialData }: { initialData: EventDetailPayload }) {
  const { user } = useAuth();
  const router = useRouter();

  const [event] = useState(initialData.event);
  const [tiers, setTiers] = useState<TierDTO[]>(initialData.tiers);
  const [seats, setSeats] = useState<SeatDTO[]>(initialData.seats);
  const [announcements, setAnnouncements] = useState(initialData.announcements);
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>(
    initialData.activeHold?.seatIds ?? [],
  );
  const [gaQuantities, setGaQuantities] = useState<Record<string, number>>({});
  const [promoCode, setPromoCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);

  const refreshAvailability = useCallback(async () => {
    try {
      const fresh = await apiFetch<EventDetailPayload>(`/events/${event.slug}`);
      setTiers(fresh.tiers);
      setSeats(fresh.seats);
      setAnnouncements(fresh.announcements);
    } catch {
      // ignore background refresh error
    }
  }, [event.slug]);

  useEffect(() => {
    if (!user) return;
    const socket = getAuthenticatedSocket();

    const onConnect = () => {
      setReconnecting(false);
      socket.emit('join:event', event.id);
    };
    const onDisconnect = () => setReconnecting(true);

    const onSeatUpdated = (payload: {
      eventId: string;
      seats: Array<{ seatId: string; status: 'AVAILABLE' | 'HELD' | 'BOOKED'; holdId?: string | null }>;
    }) => {
      if (payload.eventId !== event.id) return;
      const updates = new Map(payload.seats.map((s) => [s.seatId, s]));
      setSeats((prev) =>
        prev.map((seat) => {
          const u = updates.get(seat.id);
          if (!u) return seat;
          return {
            ...seat,
            status: u.status,
            isHeldByMe: u.status === 'HELD' && seat.isHeldByMe,
          };
        }),
      );
      setSelectedSeatIds((prev) =>
        prev.filter((id) => {
          const u = updates.get(id);
          return !u || u.status === 'AVAILABLE';
        }),
      );
    };

    const onTierUpdated = (payload: {
      eventId: string;
      tiers: Array<{ tierId: string; available: number }>;
    }) => {
      if (payload.eventId !== event.id) return;
      const map = new Map(payload.tiers.map((t) => [t.tierId, t.available]));
      setTiers((prev) =>
        prev.map((t) => (map.has(t.id) ? { ...t, available: map.get(t.id)! } : t)),
      );
    };

    const onAnnouncement = (payload: { id: string; eventId: string; message: string; createdAt: string }) => {
      if (payload.eventId !== event.id) return;
      setAnnouncements((prev) => [payload, ...prev]);
      setLiveToast(payload.message);
    };

    if (socket.connected) onConnect();
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('seat:updated', onSeatUpdated);
    socket.on('tier:updated', onTierUpdated);
    socket.on('event:announcement', onAnnouncement);

    return () => {
      socket.emit('leave:event', event.id);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('seat:updated', onSeatUpdated);
      socket.off('tier:updated', onTierUpdated);
      socket.off('event:announcement', onAnnouncement);
    };
  }, [user, event.id]);

  const tierMap = useMemo(() => new Map(tiers.map((t) => [t.id, t])), [tiers]);

  const toggleSeat = (seatId: string) => {
    setError(null);
    setSelectedSeatIds((prev) => {
      if (prev.includes(seatId)) return prev.filter((id) => id !== seatId);
      if (prev.length >= 6) {
        setError('Maximum 6 seats per hold.');
        return prev;
      }
      return [...prev, seatId];
    });
  };

  const adjustGaQty = (tierId: string, delta: number, maxAvail: number) => {
    setError(null);
    setGaQuantities((prev) => {
      const current = prev[tierId] || 0;
      const next = Math.max(0, Math.min(maxAvail, current + delta));
      const totalOther = Object.entries(prev)
        .filter(([k]) => k !== tierId)
        .reduce((s, [, q]) => s + q, 0);
      if (totalOther + next > 6) {
        setError('Maximum 6 tickets per hold.');
        return prev;
      }
      return { ...prev, [tierId]: next };
    });
  };

  const totalCount =
    event.inventoryMode === 'SEATED'
      ? selectedSeatIds.length
      : Object.values(gaQuantities).reduce((s, q) => s + q, 0);

  const estimatedTotalPaise = useMemo(() => {
    if (event.inventoryMode === 'SEATED') {
      return selectedSeatIds.reduce((sum, id) => {
        const seat = seats.find((s) => s.id === id);
        return sum + (seat ? tierMap.get(seat.tierId)?.pricePaise ?? 0 : 0);
      }, 0);
    }
    return Object.entries(gaQuantities).reduce((sum, [tierId, qty]) => {
      return sum + (tierMap.get(tierId)?.pricePaise ?? 0) * qty;
    }, 0);
  }, [event.inventoryMode, selectedSeatIds, seats, gaQuantities, tierMap]);

  const isSoldOut = useMemo(
    () => tiers.every((t) => t.available <= 0),
    [tiers],
  );

  const handleHoldAndCheckout = async () => {
    if (!user) {
      router.push(`/login?next=/events/${event.slug}`);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const body =
        event.inventoryMode === 'SEATED'
          ? {
              eventId: event.id,
              seatIds: selectedSeatIds,
              ...(promoCode.trim() ? { promoCode: promoCode.trim() } : {}),
            }
          : {
              eventId: event.id,
              gaItems: Object.entries(gaQuantities)
                .filter(([, qty]) => qty > 0)
                .map(([tierId, qty]) => ({ tierId, qty })),
              ...(promoCode.trim() ? { promoCode: promoCode.trim() } : {}),
            };

      const res = await apiFetch<{ hold: { id: string } }>('/holds', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      router.push(`/checkout/${res.hold.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to lock seats');
      await refreshAvailability();
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!user) {
      router.push(`/login?next=/events/${event.slug}`);
      return;
    }
    setError(null);
    try {
      await apiFetch('/bookings/waitlist', {
        method: 'POST',
        body: JSON.stringify({ eventId: event.id, qty: 1 }),
      });
      setWaitlistMsg('You are on the FIFO waitlist. If a seat opens, you will get a 15-minute offer.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not join waitlist');
    }
  };

  return (
    <div className="bg-canvas-dark text-white">
      <OfflineReconnectingBanner visible={reconnecting} />

      {/* Live announcement toast (screen-reader polite) */}
      <div aria-live="polite" className="mx-auto max-w-[1152px] px-4 pt-4 md:px-6">
        {liveToast && (
          <div className="flex items-center justify-between gap-3 rounded-[8px] border border-accent-pink bg-night px-4 py-3 text-[14px]">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-accent-pink" />
              <span>{liveToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="text-[12px] font-bold uppercase underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      <div className="mx-auto max-w-[1152px] px-4 py-10 md:px-6 md:py-16">
        {/* Header band */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-[4px] bg-accent-lime px-2.5 py-1 text-[12px] font-bold uppercase tracking-[0.2px] text-ink">
                {event.category}
              </span>
              <span className="rounded-[4px] border border-hairline-violet bg-night px-2.5 py-1 font-mono text-[12px] text-on-dark-muted">
                {event.inventoryMode === 'SEATED' ? 'ASSIGNED SEATING' : 'GENERAL ADMISSION'}
              </span>
            </div>

            <h1 className="mt-4 font-[family-name:var(--font-display)] text-[36px] font-medium leading-[1.1] md:text-[54px]">
              {event.title}
            </h1>

            <div className="mt-5 flex flex-wrap gap-6 text-[15px] text-on-dark-muted">
              <span className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-accent-pink" />
                {formatDateTime(event.startTime)}
              </span>
              <span className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-accent-pink" />
                {event.venue}, {event.city}
              </span>
            </div>

            <p className="mt-6 text-[16px] leading-[1.7] text-on-dark-muted">{event.description}</p>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-[18px] border border-hairline-violet bg-night">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={event.coverImage.url}
                alt={event.title}
                className="h-64 w-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Interactive inventory + sticky summary */}
        <div className="mt-12 grid grid-cols-1 gap-8 pb-24 lg:grid-cols-12 lg:pb-0">
          <div className="space-y-6 lg:col-span-8">
            {!user && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-accent-pink bg-night p-4">
                <p className="text-[14px] text-white">
                  Viewing snapshot. Sign in to connect to live seat updates and lock seats.
                </p>
                <Link
                  href={`/login?next=/events/${event.slug}`}
                  className="inline-flex min-h-[44px] items-center rounded-[8px] bg-white px-4 py-2 text-[13px] font-bold uppercase tracking-[0.2px] text-ink"
                >
                  Sign In to Book
                </Link>
              </div>
            )}

            {event.inventoryMode === 'SEATED' ? (
              <SeatMap
                seats={seats}
                selectedSeatIds={selectedSeatIds}
                onToggleSeat={toggleSeat}
              />
            ) : (
              <div className="space-y-4">
                {tiers.map((tier) => {
                  const qty = gaQuantities[tier.id] || 0;
                  return (
                    <div
                      key={tier.id}
                      className={`flex flex-col justify-between gap-4 rounded-[12px] border p-6 sm:flex-row sm:items-center ${
                        tier.isFeatured
                          ? 'border-accent-pink bg-night'
                          : 'border-hairline-violet bg-canvas-dark'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-[20px] font-semibold">{tier.name}</h2>
                          {tier.isFeatured && (
                            <span className="rounded-[4px] border border-accent-pink px-2 py-0.5 text-[11px] font-bold uppercase text-accent-pink">
                              Featured
                            </span>
                          )}
                        </div>
                        <div className="mt-1 font-mono text-[18px] font-bold text-white tabular-nums">
                          {formatInr(tier.pricePaise)}
                        </div>
                        {tier.perks.length > 0 && (
                          <ul className="mt-3 space-y-1 text-[14px] text-on-dark-muted">
                            {tier.perks.map((p) => (
                              <li key={p} className="flex items-center gap-2">
                                <Check className="h-4 w-4 text-accent-pink" />
                                <span>{p}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <p className="mt-3 font-mono text-[13px] text-on-dark-muted">
                          {tier.available} remaining
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => adjustGaQty(tier.id, -1, tier.available)}
                          disabled={qty === 0}
                          aria-label={`Decrease ${tier.name} quantity`}
                          className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[8px] border border-white/40 text-white disabled:opacity-40"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-8 text-center font-mono text-[18px] font-bold tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustGaQty(tier.id, 1, tier.available)}
                          disabled={tier.available === 0}
                          aria-label={`Increase ${tier.name} quantity`}
                          className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[8px] bg-white text-ink disabled:bg-hairline-cloud disabled:text-muted-light"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {announcements.length > 0 && (
              <div className="rounded-[12px] border border-hairline-violet bg-night p-5">
                <h2 className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-pink">
                  LIVE ANNOUNCEMENTS
                </h2>
                <ul className="mt-3 space-y-2 text-[14px]">
                  {announcements.map((a) => (
                    <li key={a.id} className="border-b border-hairline-violet/60 pb-2 last:border-none">
                      <span className="text-white">{a.message}</span>
                      <span className="ml-2 font-mono text-[12px] text-on-dark-muted">
                        {formatDateTime(a.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Desktop sticky summary + Mobile fixed bottom sheet per DESIGN.md */}
          <aside className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline-violet bg-night p-4 lg:static lg:col-span-4 lg:rounded-[12px] lg:border lg:p-6 lg:self-start">
            <div className="mx-auto max-w-[1152px]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[14px] font-bold uppercase tracking-[0.2px] text-on-dark-muted">
                  <Ticket className="h-4 w-4 text-accent-pink" />
                  <span>Selection ({totalCount}/6)</span>
                </div>
                <span className="font-mono text-[20px] font-bold text-white tabular-nums">
                  {formatInr(estimatedTotalPaise)}
                </span>
              </div>

              <div className="mt-3 hidden lg:block">
                <label htmlFor="promo-input" className="block text-[13px] text-on-dark-muted">
                  Promo code (optional)
                </label>
                <input
                  id="promo-input"
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="EARLYBIRD"
                  className="mt-1 h-[44px] w-full rounded-[6px] border border-hairline-cool bg-white px-3 font-mono text-[14px] uppercase text-ink"
                />
              </div>

              {error && (
                <p role="alert" className="mt-3 text-[14px] font-medium text-accent-pink">
                  {error}
                </p>
              )}

              {waitlistMsg && (
                <p role="status" className="mt-3 text-[14px] text-white">
                  {waitlistMsg}
                </p>
              )}

              {isSoldOut ? (
                <button
                  type="button"
                  onClick={() => void handleJoinWaitlist()}
                  className="mt-4 min-h-[44px] w-full rounded-[8px] bg-accent-violet px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-white hover:bg-accent-violet-deep"
                >
                  Join Waitlist
                </button>
              ) : (
                <button
                  type="button"
                  disabled={totalCount === 0 || submitting}
                  onClick={() => void handleHoldAndCheckout()}
                  className="mt-4 min-h-[44px] w-full rounded-[8px] bg-white px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-ink hover:bg-press-light disabled:bg-hairline-cloud disabled:text-muted-light"
                >
                  {submitting
                    ? 'Locking Inventory...'
                    : user
                      ? 'Hold & Continue to Checkout'
                      : 'Sign In & Hold Seats'}
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
