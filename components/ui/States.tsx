'use client';

import Link from 'next/link';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';

export function LoadingSkeleton({
  rows = 3,
  theme = 'dark',
}: {
  rows?: number;
  theme?: 'dark' | 'light';
}) {
  const bg = theme === 'dark' ? 'bg-night border border-hairline-violet' : 'bg-press-light border border-hairline-cloud';
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={`h-24 animate-pulse rounded-[12px] ${bg}`} />
      ))}
    </div>
  );
}

export function EmptyState({
  message,
  actionLabel,
  actionHref,
  onAction,
  theme = 'dark',
}: {
  message: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  theme?: 'dark' | 'light';
}) {
  const border = theme === 'dark' ? 'border-hairline-violet bg-night text-white' : 'border-hairline-cloud bg-white text-ink';
  const btn =
    theme === 'dark'
      ? 'bg-white text-ink hover:bg-press-light'
      : 'bg-primary text-white hover:bg-ink-press';

  return (
    <div className={`flex flex-col items-center justify-center gap-4 rounded-[12px] border p-8 text-center ${border}`}>
      <p className={theme === 'dark' ? 'text-on-dark-muted' : 'text-muted-light'}>{message}</p>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className={`inline-flex min-h-[44px] items-center rounded-[8px] px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] ${btn}`}
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className={`inline-flex min-h-[44px] items-center rounded-[8px] px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] ${btn}`}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  theme = 'dark',
}: {
  message: string;
  onRetry?: () => void;
  theme?: 'dark' | 'light';
}) {
  const container =
    theme === 'dark'
      ? 'border-hairline-violet bg-night text-white'
      : 'border-danger/40 bg-white text-ink';
  const iconColor = theme === 'dark' ? 'text-accent-pink' : 'text-danger';

  return (
    <div role="alert" className={`flex flex-col items-start gap-3 rounded-[12px] border p-6 ${container}`}>
      <div className="flex items-center gap-2 font-medium">
        <AlertTriangle className={`h-5 w-5 shrink-0 ${iconColor}`} />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-[8px] px-4 py-2 text-[14px] font-bold uppercase tracking-[0.2px] ${
            theme === 'dark' ? 'bg-on-dark-faint text-white' : 'bg-primary text-white'
          }`}
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
      )}
    </div>
  );
}

export function OfflineReconnectingBanner({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 bg-accent-pink px-4 py-2 text-[14px] font-medium text-ink"
    >
      <WifiOff className="h-4 w-4" />
      <span>Live connection interrupted — reconnecting to seat stream...</span>
    </div>
  );
}
