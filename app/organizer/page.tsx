'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Download, Megaphone, Plus, QrCode, Tag, X } from 'lucide-react';
import { Footer } from '@/components/landing/Footer';
import { Navbar } from '@/components/landing/Navbar';
import { useAuth } from '@/components/providers/AuthProvider';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/States';
import { ApiError, apiFetch, formatDateTime, formatInr } from '@/lib/api';

interface OrganizerEvent {
  id: string;
  title: string;
  slug: string;
  category: string;
  city: string;
  venue: string;
  inventoryMode: 'SEATED' | 'GA';
  status: string;
  startTime: string;
  totalCapacity: number;
  soldCount: number;
  checkedInCount: number;
  revenuePaise: number;
  tiers: Array<{ id: string; name: string; pricePaise: number; capacity: number }>;
}

interface AttendeeRow {
  ticketId: string;
  ticketCode: string;
  bookingCode: string;
  attendeeName: string;
  attendeeEmail: string;
  tierName: string;
  seatLabel: string;
  pricePaise: number;
  status: string;
  checkedInAt: string | null;
}

export default function OrganizerPage() {
  const { user, loading: authLoading, refreshUser } = useAuth();

  // Application form for attendees
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [website, setWebsite] = useState('');
  const [appMsg, setAppMsg] = useState<string | null>(null);

  // Organizer workspace state
  const [events, setEvents] = useState<OrganizerEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create event fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Music');
  const [city, setCity] = useState('Bengaluru');
  const [venue, setVenue] = useState('');
  const [inventoryMode, setInventoryMode] = useState<'SEATED' | 'GA'>('SEATED');
  const [tierName, setTierName] = useState('General');
  const [tierPriceInr, setTierPriceInr] = useState('1200');
  const [tierCapacity, setTierCapacity] = useState('40');

  // Selected event inspection
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [seatSection, setSeatSection] = useState('Main');
  const [seatRows, setSeatRows] = useState('A,B,C');
  const [seatCols, setSeatCols] = useState('8');
  const [disabledSeats, setDisabledSeats] = useState('');
  const [announcementText, setAnnouncementText] = useState('');
  const [promoCodeText, setPromoCodeText] = useState('');
  const [promoPercent, setPromoPercent] = useState('20');
  const [opMessage, setOpMessage] = useState<string | null>(null);

  const isApprovedOrganizer =
    user?.role === 'admin' ||
    (user?.role === 'organizer' && user.organizerProfile?.status === 'APPROVED');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ events: OrganizerEvent[] }>('/organizer/events');
      setEvents(res.events);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load organizer events');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && isApprovedOrganizer) {
      void loadEvents();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, isApprovedOrganizer, loadEvents]);

  const handleApplyOrganizer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/auth/apply-organizer', {
        method: 'POST',
        body: JSON.stringify({ displayName, bio, website }),
      });
      await refreshUser();
      setAppMsg('Application submitted! An Admin can now approve your organizer profile.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit application');
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const start = new Date(Date.now() + 7 * 24 * 3600 * 1000);
      const end = new Date(start.getTime() + 3 * 3600 * 1000);
      const res = await apiFetch<{ event: { id: string } }>('/organizer/events', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          category,
          city,
          venue,
          inventoryMode,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          tiers: [
            {
              name: tierName,
              pricePaise: Math.round(Number(tierPriceInr) * 100),
              perks: ['Standard entry'],
              isFeatured: true,
              capacity: inventoryMode === 'GA' ? Number(tierCapacity) : 0,
            },
          ],
        }),
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setVenue('');
      await loadEvents();
      setActiveEventId(res.event.id);
      setOpMessage('Draft created. Generate a seat map (if Seated) and publish when ready.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create event');
    }
  };

  const loadAttendees = async (eventId: string) => {
    setActiveEventId(eventId);
    setOpMessage(null);
    try {
      const res = await apiFetch<{ attendees: AttendeeRow[] }>(`/organizer/events/${eventId}/attendees`);
      setAttendees(res.attendees);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load attendees');
    }
  };

  const handleGenerateSeatMap = async (evt: OrganizerEvent) => {
    if (!evt.tiers[0]) return;
    setError(null);
    try {
      const rowsArr = seatRows
        .split(',')
        .map((r) => r.trim().toUpperCase())
        .filter(Boolean);
      const disabledArr = disabledSeats
        .split(',')
        .map((d) => d.trim().toUpperCase())
        .filter(Boolean);

      const res = await apiFetch<{ seatCount: number; activeCapacity: number }>(
        `/organizer/events/${evt.id}/seat-map`,
        {
          method: 'POST',
          body: JSON.stringify({
            sections: [
              {
                tierId: evt.tiers[0].id,
                section: seatSection,
                rows: rowsArr,
                cols: Number(seatCols),
                disabledLabels: disabledArr,
              },
            ],
          }),
        },
      );
      setOpMessage(`Generated ${res.seatCount} seats (${res.activeCapacity} active).`);
      await loadEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate seat map');
    }
  };

  const handlePublish = async (eventId: string) => {
    setError(null);
    try {
      await apiFetch(`/organizer/events/${eventId}/publish`, { method: 'POST' });
      setOpMessage('Event published live to catalog.');
      await loadEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not publish event');
    }
  };

  const handleSendAnnouncement = async (eventId: string) => {
    if (!announcementText.trim()) return;
    setError(null);
    try {
      await apiFetch(`/organizer/events/${eventId}/announcements`, {
        method: 'POST',
        body: JSON.stringify({ message: announcementText }),
      });
      setAnnouncementText('');
      setOpMessage('Live announcement broadcasted to connected attendees.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send announcement');
    }
  };

  const handleCreatePromo = async (eventId: string) => {
    if (!promoCodeText.trim()) return;
    setError(null);
    try {
      await apiFetch(`/organizer/events/${eventId}/promo-codes`, {
        method: 'POST',
        body: JSON.stringify({
          code: promoCodeText.trim().toUpperCase(),
          discountType: 'PERCENT',
          value: Number(promoPercent),
          maxUses: 50,
        }),
      });
      setPromoCodeText('');
      setOpMessage(`Promo code created.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create promo code');
    }
  };

  const totalRevenue = events.reduce((s, e) => s + e.revenuePaise, 0);
  const totalSold = events.reduce((s, e) => s + e.soldCount, 0);
  const totalCheckedIn = events.reduce((s, e) => s + e.checkedInCount, 0);
  const activeEvent = events.find((e) => e.id === activeEventId) || null;

  return (
    <div className="min-h-screen bg-canvas-light text-ink">
      <Navbar theme="light" />
      <main className="mx-auto max-w-[1152px] px-4 py-10 md:px-6 md:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-violet">
              ORGANIZER CONSOLE
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-[36px] font-medium leading-[1.15]">
              Events, seat maps & door ops
            </h1>
          </div>

          {isApprovedOrganizer && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[8px] bg-primary px-4 py-3 text-[14px] font-bold uppercase tracking-[0.2px] text-white hover:bg-ink-press"
            >
              {showCreate ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{showCreate ? 'Close Form' : 'Create Event'}</span>
            </button>
          )}
        </div>

        {error && (
          <div className="mt-6">
            <ErrorState message={error} theme="light" />
          </div>
        )}

        {opMessage && (
          <p role="status" className="mt-6 rounded-[8px] border border-accent-violet bg-accent-violet/10 px-4 py-3 text-[14px] font-medium text-ink">
            {opMessage}
          </p>
        )}

        {!authLoading && !user ? (
          <div className="mt-8">
            <EmptyState
              message="Sign in to apply as an organizer or manage your events."
              actionLabel="Sign In"
              actionHref="/login?next=/organizer"
              theme="light"
            />
          </div>
        ) : !authLoading && !isApprovedOrganizer ? (
          <section className="mt-8 max-w-xl rounded-[12px] border border-hairline-cloud bg-white p-6 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.06)]">
            <h2 className="text-[22px] font-semibold">Become a Gather Organizer</h2>
            {user?.organizerProfile?.status === 'PENDING' ? (
              <p className="mt-3 text-[15px] text-muted-light">
                Your application for <strong>{user.organizerProfile.displayName}</strong> is{' '}
                <span className="font-mono font-bold text-accent-violet">PENDING</span> admin
                review.
              </p>
            ) : (
              <>
                {user?.organizerProfile?.status === 'REJECTED' && (
                  <p className="mt-3 rounded-[6px] border border-danger bg-danger/10 p-3 text-[14px] text-danger">
                    Previous application rejected: {user.organizerProfile.rejectionReason}
                  </p>
                )}
                <form onSubmit={(e) => void handleApplyOrganizer(e)} className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="org-name" className="block text-[14px] font-medium">
                      Collective / Brand Name
                    </label>
                    <input
                      id="org-name"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="mt-1 h-[44px] w-full rounded-[6px] border border-hairline-cool px-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="org-bio" className="block text-[14px] font-medium">
                      What events do you host?
                    </label>
                    <textarea
                      id="org-bio"
                      required
                      minLength={10}
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="mt-1 w-full rounded-[6px] border border-hairline-cool p-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="org-web" className="block text-[14px] font-medium">
                      Website (optional)
                    </label>
                    <input
                      id="org-web"
                      type="url"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://..."
                      className="mt-1 h-[44px] w-full rounded-[6px] border border-hairline-cool px-3"
                    />
                  </div>
                  {appMsg && <p className="text-[14px] text-accent-violet">{appMsg}</p>}
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-[8px] bg-primary px-5 py-3 text-[14px] font-bold uppercase text-white"
                  >
                    Submit Application
                  </button>
                </form>
              </>
            )}
          </section>
        ) : loading ? (
          <div className="mt-8">
            <LoadingSkeleton rows={3} theme="light" />
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            {/* Stat cards per DESIGN.md */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-[12px] border border-hairline-cloud bg-white p-5">
                <div className="text-[13px] font-bold uppercase tracking-[0.2px] text-muted-light">
                  GROSS SALES
                </div>
                <div className="mt-2 font-mono text-[28px] font-bold tabular-nums">
                  {formatInr(totalRevenue)}
                </div>
              </div>
              <div className="rounded-[12px] border border-hairline-cloud bg-white p-5">
                <div className="text-[13px] font-bold uppercase tracking-[0.2px] text-muted-light">
                  TICKETS SOLD
                </div>
                <div className="mt-2 font-mono text-[28px] font-bold tabular-nums">{totalSold}</div>
              </div>
              <div className="rounded-[12px] border border-hairline-cloud bg-white p-5">
                <div className="text-[13px] font-bold uppercase tracking-[0.2px] text-muted-light">
                  CHECKED IN
                </div>
                <div className="mt-2 font-mono text-[28px] font-bold tabular-nums">
                  {totalCheckedIn}
                </div>
              </div>
            </div>

            {showCreate && (
              <form
                onSubmit={(e) => void handleCreateEvent(e)}
                className="grid grid-cols-1 gap-4 rounded-[12px] border border-hairline-cloud bg-press-light p-6 md:grid-cols-2"
              >
                <h2 className="md:col-span-2 text-[20px] font-semibold">New Event Draft</h2>
                <input
                  required
                  placeholder="Event Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                />
                <select
                  value={inventoryMode}
                  onChange={(e) => setInventoryMode(e.target.value as 'SEATED' | 'GA')}
                  className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                >
                  <option value="SEATED">Assigned Seating (Seat Map)</option>
                  <option value="GA">General Admission (Tiers)</option>
                </select>
                <input
                  required
                  placeholder="Category (e.g., Music, Tech)"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                />
                <input
                  required
                  placeholder="City"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                />
                <input
                  required
                  placeholder="Venue"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3 md:col-span-2"
                />
                <textarea
                  required
                  minLength={10}
                  placeholder="Event description..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="rounded-[6px] border border-hairline-cool bg-white p-3 md:col-span-2"
                />
                <input
                  required
                  placeholder="Primary Tier Name"
                  value={tierName}
                  onChange={(e) => setTierName(e.target.value)}
                  className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                />
                <div className="flex gap-3">
                  <input
                    required
                    type="number"
                    min={0}
                    placeholder="Price (INR)"
                    value={tierPriceInr}
                    onChange={(e) => setTierPriceInr(e.target.value)}
                    className="h-[44px] flex-1 rounded-[6px] border border-hairline-cool bg-white px-3"
                  />
                  {inventoryMode === 'GA' && (
                    <input
                      required
                      type="number"
                      min={1}
                      placeholder="GA Capacity"
                      value={tierCapacity}
                      onChange={(e) => setTierCapacity(e.target.value)}
                      className="h-[44px] w-32 rounded-[6px] border border-hairline-cool bg-white px-3"
                    />
                  )}
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-[8px] bg-primary px-5 py-3 text-[14px] font-bold uppercase text-white"
                  >
                    Create Draft Event
                  </button>
                </div>
              </form>
            )}

            {/* Events table inside horizontal scroll container */}
            {events.length === 0 ? (
              <EmptyState
                message="You haven't created any events yet."
                actionLabel="Create Your First Event"
                onAction={() => setShowCreate(true)}
                theme="light"
              />
            ) : (
              <div className="overflow-x-auto rounded-[12px] border border-hairline-cloud bg-white">
                <table className="w-full min-w-[760px] text-left text-[14px]">
                  <thead className="sticky top-0 border-b border-hairline-cloud bg-press-light text-[12px] font-bold uppercase tracking-[0.2px] text-muted-light">
                    <tr>
                      <th className="px-4 py-3">Event</th>
                      <th className="px-4 py-3">Mode</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Sold / Cap</th>
                      <th className="px-4 py-3">Revenue</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-cloud">
                    {events.map((evt) => (
                      <tr key={evt.id} className="hover:bg-press-light/40">
                        <td className="px-4 py-3">
                          <Link href={`/events/${evt.slug}`} className="font-semibold hover:underline">
                            {evt.title}
                          </Link>
                          <div className="text-[12px] text-muted-light">
                            {evt.city} · {formatDateTime(evt.startTime)}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px]">{evt.inventoryMode}</td>
                        <td className="px-4 py-3">
                          <span className="rounded-[4px] bg-press-light px-2 py-0.5 font-mono text-[12px] font-bold">
                            {evt.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {evt.soldCount} / {evt.totalCapacity}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {formatInr(evt.revenuePaise)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            {evt.status === 'DRAFT' && (
                              <button
                                type="button"
                                onClick={() => void handlePublish(evt.id)}
                                className="rounded-[6px] bg-primary px-2.5 py-1.5 text-[12px] font-bold uppercase text-white"
                              >
                                Publish
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void loadAttendees(evt.id)}
                              className="rounded-[6px] border border-hairline-cool px-2.5 py-1.5 text-[12px] font-bold uppercase"
                            >
                              Manage
                            </button>
                            <Link
                              href={`/organizer/events/${evt.id}/check-in`}
                              className="inline-flex items-center gap-1 rounded-[6px] bg-accent-violet px-2.5 py-1.5 text-[12px] font-bold uppercase text-white"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              Scan
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {activeEvent && (
              <section className="space-y-6 rounded-[12px] border border-hairline-cloud bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline-cloud pb-4">
                  <h2 className="text-[22px] font-semibold">Managing: {activeEvent.title}</h2>
                  <a
                    href={`/api/v1/organizer/events/${activeEvent.id}/attendees?format=csv`}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-[8px] border border-hairline-cool px-3 py-2 text-[13px] font-bold uppercase"
                  >
                    <Download className="h-4 w-4" />
                    Export CSV
                  </a>
                </div>

                {activeEvent.inventoryMode === 'SEATED' && (
                  <div className="grid grid-cols-1 gap-3 rounded-[8px] bg-press-light p-4 md:grid-cols-5">
                    <input
                      value={seatSection}
                      onChange={(e) => setSeatSection(e.target.value)}
                      placeholder="Section"
                      className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                    />
                    <input
                      value={seatRows}
                      onChange={(e) => setSeatRows(e.target.value)}
                      placeholder="Rows (A,B,C)"
                      className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                    />
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={seatCols}
                      onChange={(e) => setSeatCols(e.target.value)}
                      placeholder="Cols"
                      className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                    />
                    <input
                      value={disabledSeats}
                      onChange={(e) => setDisabledSeats(e.target.value)}
                      placeholder="Disabled (e.g. A-1)"
                      className="h-[44px] rounded-[6px] border border-hairline-cool bg-white px-3"
                    />
                    <button
                      type="button"
                      onClick={() => void handleGenerateSeatMap(activeEvent)}
                      className="min-h-[44px] rounded-[8px] bg-primary px-4 text-[13px] font-bold uppercase text-white"
                    >
                      Generate Seats
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex gap-2">
                    <input
                      value={announcementText}
                      onChange={(e) => setAnnouncementText(e.target.value)}
                      placeholder="Broadcast live announcement..."
                      className="h-[44px] flex-1 rounded-[6px] border border-hairline-cool px-3"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSendAnnouncement(activeEvent.id)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] bg-primary px-4 text-[13px] font-bold uppercase text-white"
                    >
                      <Megaphone className="h-4 w-4" />
                      Send
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      value={promoCodeText}
                      onChange={(e) => setPromoCodeText(e.target.value)}
                      placeholder="Promo code (e.g. VIP20)"
                      className="h-[44px] flex-1 rounded-[6px] border border-hairline-cool px-3 font-mono uppercase"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={promoPercent}
                      onChange={(e) => setPromoPercent(e.target.value)}
                      className="h-[44px] w-20 rounded-[6px] border border-hairline-cool px-3"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCreatePromo(activeEvent.id)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-hairline-cool px-4 text-[13px] font-bold uppercase"
                    >
                      <Tag className="h-4 w-4" />
                      Add %
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="mb-3 text-[16px] font-semibold">Attendee Roster ({attendees.length})</h3>
                  {attendees.length === 0 ? (
                    <p className="text-[14px] text-muted-light">No tickets booked yet.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-[8px] border border-hairline-cloud">
                      <table className="w-full min-w-[680px] text-left text-[13px]">
                        <thead className="border-b border-hairline-cloud bg-press-light text-[12px] font-bold uppercase text-muted-light">
                          <tr>
                            <th className="px-3 py-2.5">Ticket</th>
                            <th className="px-3 py-2.5">Attendee</th>
                            <th className="px-3 py-2.5">Seat / Tier</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline-cloud">
                          {attendees.map((a) => (
                            <tr key={a.ticketId}>
                              <td className="px-3 py-2.5 font-mono">{a.ticketCode}</td>
                              <td className="px-3 py-2.5">
                                {a.attendeeName}
                                <div className="text-[12px] text-muted-light">{a.attendeeEmail}</div>
                              </td>
                              <td className="px-3 py-2.5">
                                {a.seatLabel} · {a.tierName}
                              </td>
                              <td className="px-3 py-2.5 font-mono font-bold">{a.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
