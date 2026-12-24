'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Menu, Ticket, X } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';

export function Navbar({ theme = 'dark' }: { theme?: 'dark' | 'light' }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDark = theme === 'dark';
  const wrapperClass = isDark
    ? 'bg-canvas-dark text-white border-b border-hairline-violet'
    : 'bg-canvas-light text-ink border-b border-hairline-cloud';

  const linkClass = (href: string) => {
    const active = pathname === href || (href !== '/' && pathname?.startsWith(href));
    if (isDark) {
      return `text-[15px] font-medium transition-colors ${
        active ? 'text-white underline underline-offset-4' : 'text-on-dark-muted hover:text-white'
      }`;
    }
    return `text-[15px] font-medium transition-colors ${
      active ? 'text-accent-violet underline underline-offset-4' : 'text-muted-light hover:text-ink'
    }`;
  };

  const primaryBtn = isDark
    ? 'bg-white text-ink hover:bg-press-light active:bg-press-light active:text-ink-press'
    : 'bg-primary text-white hover:bg-ink-press';

  const navLinks = [
    { href: '/events', label: 'Events' },
    ...(user ? [{ href: '/bookings', label: 'My Passes' }] : []),
    ...(user ? [{ href: '/organizer', label: 'Organizer' }] : []),
    ...(user?.role === 'admin' ? [{ href: '/admin', label: 'Admin' }] : []),
  ];

  return (
    <header className={`sticky top-0 z-40 ${wrapperClass}`}>
      <div className="mx-auto flex max-w-[1152px] items-center justify-between px-4 py-4 md:px-6">
        <Link href="/" className="flex items-center gap-2 font-[family-name:var(--font-display)] text-[22px] font-bold tracking-tight">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] bg-accent-lime text-ink">
            <Ticket className="h-4 w-4" />
          </span>
          <span>GATHER</span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
          {navLinks.map((l) => (
            <Link key={l.href} href={l.href} className={linkClass(l.href)}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              <span className={`text-[14px] ${isDark ? 'text-on-dark-muted' : 'text-muted-light'}`}>
                {user.name}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className={`min-h-[44px] rounded-[8px] px-4 py-2 text-[14px] font-bold uppercase tracking-[0.2px] ${
                  isDark ? 'bg-on-dark-faint text-white hover:bg-white/25' : 'border border-hairline-cool text-ink hover:bg-press-light'
                }`}
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={`min-h-[44px] inline-flex items-center px-3 text-[14px] font-bold uppercase tracking-[0.2px] ${
                  isDark ? 'text-white underline-offset-4 hover:underline' : 'text-accent-violet hover:underline'
                }`}
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className={`min-h-[44px] inline-flex items-center rounded-[8px] px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] ${primaryBtn}`}
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] md:hidden"
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {mobileOpen && (
        <div
          className={`border-t px-4 py-4 md:hidden ${
            isDark ? 'border-hairline-violet bg-night' : 'border-hairline-cloud bg-white'
          }`}
        >
          <div className="flex flex-col gap-3">
            {navLinks.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] flex items-center text-[16px] font-medium"
              >
                {l.label}
              </Link>
            ))}
            <div className="mt-2 flex flex-col gap-2 border-t border-current/10 pt-3">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void logout();
                  }}
                  className={`min-h-[44px] rounded-[8px] px-4 py-3 text-[14px] font-bold uppercase ${primaryBtn}`}
                >
                  Sign Out ({user.name})
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] flex items-center justify-center rounded-[8px] border border-current/20 px-4 py-3 text-[14px] font-bold uppercase"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileOpen(false)}
                    className={`min-h-[44px] flex items-center justify-center rounded-[8px] px-4 py-3 text-[14px] font-bold uppercase ${primaryBtn}`}
                  >
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
