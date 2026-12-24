'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import Script from 'next/script';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Clock, ShieldCheck } from 'lucide-react';
import { Footer } from '@/components/landing/Footer';
import { Navbar } from '@/components/landing/Navbar';
import { ErrorState, LoadingSkeleton } from '@/components/ui/States';
import { ApiError, apiFetch, formatDateTime, formatInr } from '@/lib/api';

interface HoldResponse {
  hold: {
    id: string;
    eventId: string;
    inventoryMode: 'SEATED' | 'GA';
    subtotalPaise: number;
    discountPaise: number;
    totalPaise: number;
    status: 'ACTIVE' | 'CONFIRMED' | 'EXPIRED' | 'RELEASED' | 'SUPERSEDED';
    expiresAt: string;
    serverNow: string;
    seats: Array<{ id: string; label: string; tierName: string; pricePaise: number }>;
    gaItems: Array<{ tierId: string; tierName: string; qty: number; unitPricePaise: number }>;
  };
  event: {
    id: string;
    slug: string;
    title: string;
    venue: string;
    city: string;
    startTime: string;
  } | null;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export default function CheckoutPage() {
  const { holdId } = useParams<{ holdId: string }>();
  const router = useRouter();

  const [data, setData] = useState<HoldResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [paying, setPaying] = useState(false);

  const loadHold = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<HoldResponse>(`/holds/${holdId}`);
      setData(res);
      const remaining = Math.max(
        0,
        Math.floor((new Date(res.hold.expiresAt).getTime() - new Date(res.hold.serverNow).getTime()) / 1000),
      );
      setSecondsLeft(remaining);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load checkout session');
    } finally {
      setLoading(false);
    }
  }, [holdId]);

  useEffect(() => {
    void loadHold();
  }, [loadHold]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const handlePay = async () => {
    if (!data) return;
    setPaying(true);
    setError(null);
    try {
      const orderRes = await apiFetch<{
        order: {
          razorpayOrderId: string;
          amountPaise: number;
          currency: string;
          keyId: string;
        };
      }>('/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ holdId: data.hold.id }),
      });

      const order = orderRes.order;
      if (!window.Razorpay || order.keyId.startsWith('rzp_test_local_mock')) {
        setError(
          'Razorpay test keys are not configured in .env (using rzp_test_local_mock). Set NEXT_PUBLIC_RAZORPAY_KEY_ID / RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET to launch the Razorpay modal.',
        );
        setPaying(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'Gather',
        description: data.event?.title || 'Event Tickets',
        order_id: order.razorpayOrderId,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await apiFetch('/payments/verify', {
              method: 'POST',
              body: JSON.stringify({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            router.push('/bookings');
          } catch (verifyErr) {
            setError(
              verifyErr instanceof ApiError
                ? verifyErr.message
                : 'Payment verification failed',
            );
            setPaying(false);
          }
        },
        modal: {
          ondismiss: () => setPaying(false),
        },
        theme: { color: '#150f23' },
      });

      rzp.open();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start payment');
      setPaying(false);
    }
  };

  const handleRelease = async () => {
    if (!data) return;
    await apiFetch(`/holds/${data.hold.id}`, { method: 'DELETE' });
    router.push(data.event ? `/events/${data.event.slug}` : '/events');
  };

  const isExpired = data?.hold.status === 'EXPIRED' || (data?.hold.status === 'ACTIVE' && secondsLeft === 0);
  const isFinalMinute = secondsLeft > 0 && secondsLeft <= 60;

  return (
    <div className="min-h-screen bg-canvas-light text-ink">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      <Navbar theme="light" />

      <main className="mx-auto max-w-[1152px] px-4 py-10 md:px-6 md:py-16">
        {loading ? (
          <LoadingSkeleton rows={3} theme="light" />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={() => void loadHold()} theme="light" />
        ) : data ? (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-violet">
                CHECKOUT
              </p>
              <h1 className="font-[family-name:var(--font-display)] text-[36px] font-medium leading-[1.15]">
                {data.event?.title}
              </h1>
              {data.event && (
                <p className="text-[15px] text-muted-light">
                  {data.event.venue}, {data.event.city} · {formatDateTime(data.event.startTime)}
                </p>
              )}

              {isExpired ? (
                <div
                  role="alert"
                  className="rounded-[12px] border border-danger bg-danger/5 p-6"
                >
                  <div className="flex items-center gap-2 font-semibold text-danger">
                    <AlertTriangle className="h-5 w-5" />
                    <span>Your 10-minute seat hold expired</span>
                  </div>
                  <p className="mt-2 text-[15px] text-ink">
                    Your locked seats were returned to the live pool so other attendees could book
                    them. Return to the event page to pick open seats.
                  </p>
                  <Link
                    href={data.event ? `/events/${data.event.slug}` : '/events'}
                    className="mt-4 inline-flex min-h-[44px] items-center rounded-[8px] bg-primary px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-white"
                  >
                    Reselect Seats
                  </Link>
                </div>
              ) : (
                <div className="rounded-[12px] border border-hairline-cloud bg-white p-6">
                  <h2 className="text-[18px] font-semibold">Held Tickets</h2>
                  <ul className="mt-4 divide-y divide-hairline-cloud">
                    {data.hold.seats.map((s) => (
                      <li key={s.id} className="flex items-center justify-between py-3">
                        <div>
                          <div className="font-medium">{s.label}</div>
                          <div className="text-[13px] text-muted-light">{s.tierName}</div>
                        </div>
                        <span className="font-mono font-medium tabular-nums">
                          {formatInr(s.pricePaise)}
                        </span>
                      </li>
                    ))}
                    {data.hold.gaItems.map((g) => (
                      <li key={g.tierId} className="flex items-center justify-between py-3">
                        <div>
                          <div className="font-medium">{g.tierName}</div>
                          <div className="text-[13px] text-muted-light">Quantity: {g.qty}</div>
                        </div>
                        <span className="font-mono font-medium tabular-nums">
                          {formatInr(g.unitPricePaise * g.qty)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <aside className="lg:col-span-5">
              <div className="rounded-[12px] border border-hairline-cloud bg-white p-6 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.1)]">
                <div className="flex items-center justify-between border-b border-hairline-cloud pb-4">
                  <span className="text-[14px] font-bold uppercase tracking-[0.2px] text-muted-light">
                    HOLD EXPIRES IN
                  </span>
                  <div
                    className={`flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-mono text-[18px] font-bold tabular-nums ${
                      isFinalMinute
                        ? 'bg-primary text-accent-pink'
                        : 'bg-press-light text-ink'
                    }`}
                  >
                    {isFinalMinute ? (
                      <AlertTriangle className="h-4 w-4 text-accent-pink" />
                    ) : (
                      <Clock className="h-4 w-4" />
                    )}
                    <span>{formatTimer(secondsLeft)}</span>
                  </div>
                </div>

                <div className="mt-4 space-y-2 text-[15px]">
                  <div className="flex justify-between text-muted-light">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatInr(data.hold.subtotalPaise)}
                    </span>
                  </div>
                  {data.hold.discountPaise > 0 && (
                    <div className="flex justify-between text-accent-violet">
                      <span>Promo Discount</span>
                      <span className="font-mono tabular-nums">
                        -{formatInr(data.hold.discountPaise)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-hairline-cloud pt-3 text-[18px] font-bold">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">{formatInr(data.hold.totalPaise)}</span>
                  </div>
                </div>

                {error && (
                  <p role="alert" className="mt-4 rounded-[6px] border border-danger bg-danger/10 p-3 text-[13px] text-danger">
                    {error}
                  </p>
                )}

                {!isExpired && data.hold.status === 'ACTIVE' && (
                  <div className="mt-6 space-y-3">
                    <button
                      type="button"
                      disabled={paying}
                      onClick={() => void handlePay()}
                      className="min-h-[44px] w-full rounded-[8px] bg-primary px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-white hover:bg-ink-press disabled:bg-hairline-cloud disabled:text-muted-light"
                    >
                      {paying ? 'Processing Payment...' : 'Pay with Razorpay'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRelease()}
                      className="min-h-[44px] w-full rounded-[8px] border border-hairline-cool px-4 py-2 text-[13px] font-bold uppercase tracking-[0.2px] text-muted-light hover:bg-press-light"
                    >
                      Release Seats & Go Back
                    </button>
                  </div>
                )}

                <p className="mt-4 flex items-center gap-2 text-[12px] text-muted-light">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-accent-violet" />
                  <span>
                    Idempotent webhook + automatic refund protection if a hold expires mid-payment.
                  </span>
                </p>
              </div>
            </aside>
          </div>
        ) : null}
      </main>
      <Footer />
    </div>
  );
}
