import { notFound } from 'next/navigation';
import { EventDetailClient, type EventDetailPayload } from '@/components/events/EventDetailClient';
import { Footer } from '@/components/landing/Footer';
import { Navbar } from '@/components/landing/Navbar';

async function getEventBySlug(slug: string): Promise<EventDetailPayload | null> {
  try {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
    const res = await fetch(`${apiBase}/events/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as EventDetailPayload;
  } catch {
    return null;
  }
}

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await getEventBySlug(slug);
  if (!data) notFound();

  return (
    <div className="min-h-screen bg-canvas-dark text-white">
      <Navbar theme="dark" />
      <main>
        <EventDetailClient initialData={data} />
      </main>
      <Footer />
    </div>
  );
}
