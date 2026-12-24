'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AlertOctagon, ArrowLeft, CheckCircle2, QrCode, XCircle } from 'lucide-react';
import { Navbar } from '@/components/landing/Navbar';
import { ApiError, apiFetch } from '@/lib/api';

interface CheckInResponse {
  outcome: 'ADMITTED' | 'ALREADY_USED' | 'INVALID';
  message: string;
  ticketCode?: string;
  seatLabel?: string;
  attendeeName?: string;
  checkedInAt?: string;
}

export default function CheckInScannerPage() {
  const { id: eventId } = useParams<{ id: string }>();
  const [inputValue, setInputValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputValue.trim();
    if (!raw) return;

    setSubmitting(true);
    setError(null);
    try {
      const isTicketCode = raw.toUpperCase().startsWith('TCK-');
      const res = await apiFetch<CheckInResponse>(`/organizer/events/${eventId}/check-in`, {
        method: 'POST',
        body: JSON.stringify(isTicketCode ? { ticketCode: raw } : { qrPayload: raw }),
      });
      setResult(res);
      setInputValue('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Check-in request failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas-light text-ink">
      <Navbar theme="light" />
      <main className="mx-auto max-w-[720px] px-4 py-10 md:px-6 md:py-16">
        <Link
          href="/organizer"
          className="inline-flex items-center gap-2 text-[14px] font-medium text-accent-violet hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Organizer Console
        </Link>

        <h1 className="mt-4 font-[family-name:var(--font-display)] text-[36px] font-medium leading-[1.15]">
          Door QR Check-In
        </h1>
        <p className="mt-2 text-[15px] text-muted-light">
          Paste a scanned QR payload or enter a Monaco ticket code (e.g., <code>TCK-XXXXXXXX</code>
          ). Concurrent scans are atomically locked.
        </p>

        <form onSubmit={(e) => void handleVerify(e)} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Scan QR payload or enter TCK-..."
            aria-label="QR payload or ticket code"
            className="h-[44px] flex-1 rounded-[6px] border border-hairline-cool bg-white px-3 font-mono text-[15px] text-ink"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[8px] bg-primary px-5 text-[14px] font-bold uppercase tracking-[0.2px] text-white hover:bg-ink-press"
          >
            <QrCode className="h-4 w-4" />
            <span>{submitting ? 'Verifying...' : 'Verify Pass'}</span>
          </button>
        </form>

        {error && (
          <p role="alert" className="mt-4 rounded-[8px] border border-danger bg-danger/10 p-3 text-[14px] text-danger">
            {error}
          </p>
        )}

        {/* Full-screen style check-in feedback per DESIGN.md */}
        {result && (
          <div
            role="status"
            aria-live="assertive"
            className={`mt-8 rounded-[18px] p-8 text-center ${
              result.outcome === 'ADMITTED'
                ? 'bg-primary text-white'
                : result.outcome === 'ALREADY_USED'
                  ? 'border-2 border-accent-violet bg-press-light text-ink'
                  : 'bg-danger text-white'
            }`}
          >
            <div className="flex justify-center">
              {result.outcome === 'ADMITTED' ? (
                <CheckCircle2 className="h-16 w-16 text-accent-lime" />
              ) : result.outcome === 'ALREADY_USED' ? (
                <AlertOctagon className="h-16 w-16 text-accent-violet" />
              ) : (
                <XCircle className="h-16 w-16 text-white" />
              )}
            </div>

            <div className="mt-4 font-[family-name:var(--font-display)] text-[36px] font-bold uppercase">
              {result.outcome === 'ADMITTED'
                ? 'Admitted'
                : result.outcome === 'ALREADY_USED'
                  ? 'Already used'
                  : 'Invalid'}
            </div>

            <p className="mt-2 text-[16px] opacity-90">{result.message}</p>

            {result.ticketCode && (
              <div className="mt-4 font-mono text-[15px]">
                {result.ticketCode}
                {result.seatLabel ? ` · ${result.seatLabel}` : ''}
                {result.attendeeName ? ` · ${result.attendeeName}` : ''}
              </div>
            )}

            <button
              type="button"
              onClick={() => setResult(null)}
              className="mt-6 min-h-[44px] rounded-[8px] bg-white px-5 py-2 text-[13px] font-bold uppercase text-ink"
            >
              Scan Next Attendee
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
