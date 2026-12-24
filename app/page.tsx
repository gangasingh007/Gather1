import { Categories } from '@/components/landing/Categories';
import { CTABanner } from '@/components/landing/CTABanner';
import { FeaturedEvents, type EventSummaryItem } from '@/components/landing/FeaturedEvents';
import { Footer } from '@/components/landing/Footer';
import { Hero } from '@/components/landing/Hero';
import { HowItWorks } from '@/components/landing/HowItWorks';
import { LivePreview } from '@/components/landing/LivePreview';
import { Navbar } from '@/components/landing/Navbar';
import { OrganizerSection } from '@/components/landing/OrganizerSection';
import { Testimonials } from '@/components/landing/Testimonials';

async function getFeaturedEvents(): Promise<EventSummaryItem[]> {
  try {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
    const res = await fetch(`${apiBase}/events?featured=true&limit=6`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { events: EventSummaryItem[] };
    return data.events || [];
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const featuredEvents = await getFeaturedEvents();

  return (
    <div className="min-h-screen bg-canvas-dark text-white">
      <Navbar theme="dark" />
      <main>
        <Hero />
        <Categories />
        <FeaturedEvents events={featuredEvents} />
        <LivePreview />
        <HowItWorks />
        <OrganizerSection />
        <Testimonials />
        <CTABanner />
      </main>
      <Footer />
    </div>
  );
}
