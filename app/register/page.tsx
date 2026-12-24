'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Navbar } from '@/components/landing/Navbar';
import { useAuth } from '@/components/providers/AuthProvider';
import { ApiError } from '@/lib/api';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register(name, email, password);
      router.push('/events');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register');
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
            NEW ACCOUNT
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.2]">
            Join Gather
          </h1>
          <p className="mt-2 text-[14px] text-muted-light">
            Start as an attendee. You can apply for organizer access anytime from your console.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reg-name" className="block text-[14px] font-medium text-ink">
                Full Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="mt-1.5 h-[44px] w-full rounded-[6px] border border-hairline-cool bg-white px-3 text-[16px] text-ink"
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-[14px] font-medium text-ink">
                Email
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 h-[44px] w-full rounded-[6px] border border-hairline-cool bg-white px-3 text-[16px] text-ink"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-[14px] font-medium text-ink">
                Password (min 8 chars)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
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
              {submitting ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          <p className="mt-6 text-center text-[14px] text-muted-light">
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-accent-violet hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
