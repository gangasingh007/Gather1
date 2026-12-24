import Link from 'next/link';

export function CTABanner() {
  return (
    <section className="bg-canvas-dark px-4 py-12 text-white md:px-6 md:py-24">
      <div className="mx-auto max-w-[1152px] rounded-[18px] border border-hairline-violet bg-night px-6 py-12 text-center md:px-12">
        <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-pink">
          READY FOR DOORS
        </p>
        <h2 className="mx-auto mt-3 max-w-2xl font-[family-name:var(--font-display)] text-[36px] font-medium leading-[1.15] md:text-[48px]">
          Grab your seat before the clock hits zero.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-[16px] text-on-dark-muted">
          Explore live concerts, tech conferences, and underground nights with real-time seat
          holds.
        </p>
        <div className="mt-8 flex justify-center">
          <Link
            href="/events"
            className="inline-flex min-h-[44px] items-center rounded-[8px] bg-white px-6 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-ink hover:bg-press-light"
          >
            Discover Live Events
          </Link>
        </div>
      </div>
    </section>
  );
}
