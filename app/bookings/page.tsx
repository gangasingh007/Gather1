'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Calendar, CheckCircle2, MapPin, XCircle } from 'lucide-react';
import { Footer } from '@/components/landing/Footer';
import { Navbar } from '@/components/landing/Navbar';
import { useAuth } from '@/components/providers/AuthProvider';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/States';
import { ApiError, apiFetch, formatDateTime, formatInr } from '@/lib/api';

interface BookingItem {
  id: string;
  bookingCode: string;
  status: string;
  totalPaise: number;
  createdAt: string;
  event: {
    id: string;
    title: string;
    slug: string;
    venue: string;
    city: string;
    startTime: string;
    cancellationCutoffHours: number;
  } | null;
  refund: { status: string; reason: string; amountPaise: number } | null;
  tickets: Array<{
    id: string;
    ticketCode: string;
    tierName: string;
    seatLabel: string;
    pricePaise: number;
    status: 'VALID' | 'CHECKED_IN' | 'CANCELLED';
    checkedInAt: string | null;
    qrPayload: string;
  }>;
}

export default function BookingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ bookings: BookingItem[] }>('/bookings');
      setBookings(res.bookings);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load bookings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void loadBookings();
    } else if (!authLoading && !user) {
      setLoading(false);
    }
  }, [authLoading, user, loadBookings]);

  const handleCancel = async (bookingId: string) => {
    setActionError(null);
    try {
      await apiFetch(`/bookings/${bookingId}/cancel`, { method: 'POST' });
      await loadBookings();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to cancel booking');
    }
  };

  return (
    <div className="min-h-screen bg-canvas-light text-ink">
      <Navbar theme="light" />
      <main className="mx-auto max-w-[1152px] px-4 py-10 md:px-6 md:py-16">
        <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-violet">
          ATTENDEE WALLET
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-[36px] font-medium leading-[1.15]">
          Your passes & bookings
        </h1>

        {actionError && (
          <p role="alert" className="mt-4 rounded-[8px] border border-danger bg-danger/10 p-4 text-[14px] text-danger">
            {actionError}
          </p>
        )}

        <div className="mt-8">
          {!authLoading && !user ? (
            <EmptyState
              message="Sign in to view your booked tickets and QR passes."
              actionLabel="Sign In"
              actionHref="/login?next=/bookings"
              theme="light"
            />
          ) : loading ? (
            <LoadingSkeleton rows={3} theme="light" />
          ) : error ? (
            <ErrorState message={error} onRetry={() => void loadBookings()} theme="light" />
          ) : bookings.length === 0 ? (
            <EmptyState
              message="You haven't booked any live events yet."
              actionLabel="Browse Events"
              actionHref="/events"
              theme="light"
            />
          ) : (
            <div className="space-y-8">
              {bookings.map((booking) => (
                <section
                  key={booking.id}
                  className="rounded-[12px] border border-hairline-cloud bg-white p-6 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.06)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline-cloud pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-[14px] font-bold text-accent-violet">
                          {booking.bookingCode}
                        </span>
                        <span className="rounded-[4px] bg-press-light px-2.5 py-0.5 text-[12px] font-bold uppercase text-ink">
                          {booking.status}
                        </span>
                      </div>
                      <h2 className="mt-2 text-[22px] font-semibold">
                        {booking.event ? (
                          <Link href={`/events/${booking.event.slug}`} className="hover:underline">
                            {booking.event.title}
                          </Link>
                        ) : (
                          'Event'
                        )}
                      </h2>
                      {booking.event && (
                        <div className="mt-2 flex flex-wrap gap-4 text-[14px] text-muted-light">
                          <span className="flex items-center gap-1.5">
                            <Calendar className="h-4 w-4" />
                            {formatDateTime(booking.event.startTime)}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <MapPin className="h-4 w-4" />
                            {booking.event.venue}, {booking.event.city}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="text-right">
                      <div className="font-mono text-[20px] font-bold tabular-nums">
                        {formatInr(booking.totalPaise)}
                      </div>
                      {booking.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          onClick={() => void handleCancel(booking.id)}
                          className="mt-2 min-h-[40px] rounded-[6px] border border-danger px-3 py-1.5 text-[12px] font-bold uppercase text-danger hover:bg-danger/10"
                        >
                          Cancel & Refund
                        </button>
                      )}
                    </div>
                  </div>

                  {booking.refund && (
                    <div className="mt-4 rounded-[8px] bg-press-light p-3 text-[14px]">
                      Refund {booking.refund.status} ({formatInr(booking.refund.amountPaise)}) —{' '}
                      {booking.refund.reason}
                    </div>
                  )}

                  {booking.tickets.length > 0 && (
                    <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {booking.tickets.map((ticket) => (
                        <div
                          key={ticket.id}
                          className="ticket-perforated flex items-center justify-between gap-4 rounded-[12px] border border-hairline-cool bg-press-light p-5"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[14px] font-bold text-ink">
                                {ticket.ticketCode}
                              </span>
                              {ticket.status === 'CHECKED_IN' ? (
                                <span className="inline-flex items-center gap-1 rounded-[4px] bg-primary px-2 py-0.5 text-[11px] font-bold uppercase text-accent-lime">
                                  <CheckCircle2 className="h-3 w-3" /> Checked In
                                </span>
                              ) : ticket.status === 'CANCELLED' ? (
                                <span className="inline-flex items-center gap-1 rounded-[4px] bg-danger px-2 py-0.5 text-[11px] font-bold uppercase text-white">
                                  <XCircle className="h-3 w-3" /> Cancelled
                                </span>
                              ) : (
                                <span className="rounded-[4px] bg-accent-violet px-2 py-0.5 text-[11px] font-bold uppercase text-white">
                                  Valid Pass
                                </span>
                              )}
                            </div>
                            <div className="mt-2 text-[16px] font-semibold">{ticket.seatLabel}</div>
                            <div className="text-[13px] text-muted-light">{ticket.tierName}</div>
                          </div>

                          {/* White QR quiet zone per DESIGN.md */}
                          <div className="shrink-0 rounded-[8px] bg-white p-3">
                            <QRCodeSVG
                              value={ticket.qrPayload}
                              size={96}
                              bgColor="#ffffff"
                              fgColor="#150f23"
                              level="M"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
