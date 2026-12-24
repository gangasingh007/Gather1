'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Navbar } from '@/components/landing/Navbar';
import { useAuth } from '@/components/providers/AuthProvider';
import { ApiError } from '@/lib/api';

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get('next') || '/events';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      router.push(nextUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas-dark text-white">
      <Navbar theme="dark" />
      <main className="mx-auto flex max-w-[1152px] items-center justify-center px-4 py-12 md:py-24">
        <div className="w-full max-w-md rounded-[12px] bg-canvas-light p-8 text-ink shadow-[0_10px_15px_-3px_rgba(0,0,0,0.2)]">
          <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-violet">
            ACCOUNT ACCESS
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.2]">
            Sign in to Gather
          </h1>
          <p className="mt-2 text-[14px] text-muted-light">
            Connect to live seat maps, hold tickets, and view your QR passes.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-[14px] font-medium text-ink">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 h-[44px] w-full rounded-[6px] border border-hairline-cool bg-white px-3 text-[16px] text-ink"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-[14px] font-medium text-ink">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 h-[44px] w-full rounded-[6px] border border-hairline-cool bg-white px-3 text-[16px] text-ink"
              />
            </div>

            {error && (
              <p role="alert" className="rounded-[6px] border border-danger bg-danger/10 px-3 py-2 text-[14px] font-medium text-danger">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] w-full rounded-[8px] bg-primary px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-white hover:bg-ink-press disabled:bg-hairline-cloud disabled:text-muted-light"
            >
              {submitting ? 'Signing In...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 rounded-[8px] bg-press-light p-3 text-[13px] text-muted-light">
            <div className="font-medium text-ink">Seeded local demo accounts:</div>
            <div className="mt-1 font-mono text-[12px]">
              attendee@gather.local / Attendee123!
              <br />
              organizer@gather.local / Organizer123!
              <br />
              admin@gather.local / AdminGather123!
            </div>
          </div>

          <p className="mt-6 text-center text-[14px] text-muted-light">
            New to Gather?{' '}
            <Link href="/register" className="font-medium text-accent-violet hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas-dark" />}>
      <LoginForm />
    </Suspense>
  );
}
