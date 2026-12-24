import Link from 'next/link';
import { Cpu, Disc3, Mic2, Sparkles, Theater, Users } from 'lucide-react';

const CATEGORIES = [
  { name: 'Music', label: 'Synth & Live Sets', icon: Disc3 },
  { name: 'Tech', label: 'Systems & Dev', icon: Cpu },
  { name: 'Comedy', label: 'Late-Night Standup', icon: Mic2 },
  { name: 'Theater', label: 'Stage & Visual', icon: Theater },
  { name: 'Workshops', label: 'Hands-On Labs', icon: Users },
  { name: 'Nightlife', label: 'After Hours', icon: Sparkles },
];

export function Categories() {
  return (
    <section className="bg-canvas-dark px-4 py-12 text-white md:px-6 md:py-24">
      <div className="mx-auto max-w-[1152px]">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-on-dark-muted">
              CURATED FORMATS
            </p>
            <h2 className="mt-2 font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.2]">
              Pick your frequency<span className="text-accent-pink">.</span>
            </h2>
          </div>
          <Link
            href="/events"
            className="text-[14px] font-bold uppercase tracking-[0.2px] text-white underline underline-offset-4"
          >
            Explore All Categories
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <Link
                key={cat.name}
                href={`/events?category=${encodeURIComponent(cat.name)}`}
                className="group flex flex-col justify-between rounded-[12px] border border-hairline-violet bg-night p-5 transition-colors hover:border-white/50"
              >
                <Icon className="h-6 w-6 text-accent-pink" />
                <div className="mt-6">
                  <div className="text-[18px] font-medium text-white">{cat.name}</div>
                  <div className="mt-1 text-[14px] text-on-dark-muted">{cat.label}</div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
