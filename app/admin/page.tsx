'use client';

import { useCallback, useEffect, useState } from 'react';
import { Footer } from '@/components/landing/Footer';
import { Navbar } from '@/components/landing/Navbar';
import { useAuth } from '@/components/providers/AuthProvider';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/States';
import { ApiError, apiFetch, formatDateTime } from '@/lib/api';

interface OrganizerApplication {
  id: string;
  userName: string;
  userEmail: string;
  displayName: string;
  bio: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

interface AdminEvent {
  id: string;
  title: string;
  slug: string;
  city: string;
  status: string;
  isFeatured: boolean;
  startTime: string;
}

interface AuditEntry {
  id: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
}

export default function AdminPage() {
  const { user, loading: authLoading } = useAuth();
  const [apps, setApps] = useState<OrganizerApplication[]>([]);
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appRes, evtRes, logRes] = await Promise.all([
        apiFetch<{ applications: OrganizerApplication[] }>('/admin/organizer-applications'),
        apiFetch<{ events: AdminEvent[] }>('/admin/events'),
        apiFetch<{ logs: AuditEntry[] }>('/admin/audit-logs'),
      ]);
      setApps(appRes.applications);
      setEvents(evtRes.events);
      setLogs(logRes.logs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load admin console');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user?.role === 'admin') {
      void loadAdminData();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadAdminData]);

  const handleDecision = async (id: string, approve: boolean) => {
    await apiFetch(`/admin/organizer-applications/${id}/${approve ? 'approve' : 'reject'}`, {
      method: 'POST',
      body: JSON.stringify(approve ? {} : { reason: 'Incomplete organizer profile' }),
    });
    await loadAdminData();
  };

  const handleModerate = async (id: string, status: 'PUBLISHED' | 'SUSPENDED', isFeatured: boolean) => {
    await apiFetch(`/admin/events/${id}/moderate`, {
      method: 'POST',
      body: JSON.stringify({ status, isFeatured }),
    });
    await loadAdminData();
  };

  return (
    <div className="min-h-screen bg-canvas-light text-ink">
      <Navbar theme="light" />
      <main className="mx-auto max-w-[1152px] px-4 py-10 md:px-6 md:py-16">
        <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-violet">
          ADMIN MODERATION
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-[36px] font-medium leading-[1.15]">
          Organizers, events & audit log
        </h1>

        {!authLoading && user?.role !== 'admin' ? (
          <div className="mt-8">
            <EmptyState
              message="Admin credentials are required to access moderation controls."
              actionLabel="Back to Events"
              actionHref="/events"
              theme="light"
            />
          </div>
        ) : loading ? (
          <div className="mt-8">
            <LoadingSkeleton rows={3} theme="light" />
          </div>
        ) : error ? (
          <div className="mt-8">
            <ErrorState message={error} onRetry={() => void loadAdminData()} theme="light" />
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            <section>
              <h2 className="mb-3 text-[20px] font-semibold">Organizer Applications</h2>
              <div className="overflow-x-auto rounded-[12px] border border-hairline-cloud bg-white">
                <table className="w-full min-w-[680px] text-left text-[14px]">
                  <thead className="border-b border-hairline-cloud bg-press-light text-[12px] font-bold uppercase text-muted-light">
                    <tr>
                      <th className="px-4 py-3">Applicant</th>
                      <th className="px-4 py-3">Collective</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-cloud">
                    {apps.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-3">
                          {a.userName}
                          <div className="text-[12px] text-muted-light">{a.userEmail}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{a.displayName}</div>
                          <div className="text-[12px] text-muted-light">{a.bio}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] font-bold">{a.status}</td>
                        <td className="px-4 py-3">
                          {a.status === 'PENDING' && (
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => void handleDecision(a.id, true)}
                                className="rounded-[6px] bg-primary px-3 py-1.5 text-[12px] font-bold uppercase text-white"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDecision(a.id, false)}
                                className="rounded-[6px] border border-danger px-3 py-1.5 text-[12px] font-bold uppercase text-danger"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <h2 className="mb-3 text-[20px] font-semibold">Event Moderation</h2>
              <div className="overflow-x-auto rounded-[12px] border border-hairline-cloud bg-white">
                <table className="w-full min-w-[680px] text-left text-[14px]">
                  <thead className="border-b border-hairline-cloud bg-press-light text-[12px] font-bold uppercase text-muted-light">
                    <tr>
                      <th className="px-4 py-3">Title</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Featured</th>
                      <th className="px-4 py-3">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-cloud">
                    {events.map((e) => (
                      <tr key={e.id}>
                        <td className="px-4 py-3 font-medium">{e.title}</td>
                        <td className="px-4 py-3 font-mono text-[12px] font-bold">{e.status}</td>
                        <td className="px-4 py-3 font-mono text-[12px]">
                          {e.isFeatured ? 'YES' : 'NO'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleModerate(
                                  e.id,
                                  e.status === 'SUSPENDED' ? 'PUBLISHED' : 'SUSPENDED',
                                  e.isFeatured,
                                )
                              }
                              className="rounded-[6px] border border-hairline-cool px-3 py-1.5 text-[12px] font-bold uppercase"
                            >
                              {e.status === 'SUSPENDED' ? 'Restore' : 'Suspend'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleModerate(e.id, 'PUBLISHED', !e.isFeatured)
                              }
                              className="rounded-[6px] bg-accent-violet px-3 py-1.5 text-[12px] font-bold uppercase text-white"
                            >
                              Toggle Featured
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <h2 className="mb-3 text-[20px] font-semibold">Recent Audit Log</h2>
              <div className="overflow-x-auto rounded-[12px] border border-hairline-cloud bg-white">
                <table className="w-full min-w-[600px] text-left text-[13px]">
                  <thead className="border-b border-hairline-cloud bg-press-light text-[12px] font-bold uppercase text-muted-light">
                    <tr>
                      <th className="px-4 py-2.5">Time</th>
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5">Action</th>
                      <th className="px-4 py-2.5">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-cloud">
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2.5 font-mono text-[12px]">
                          {formatDateTime(l.createdAt)}
                        </td>
                        <td className="px-4 py-2.5 font-mono uppercase">{l.actorRole}</td>
                        <td className="px-4 py-2.5 font-mono font-bold">{l.action}</td>
                        <td className="px-4 py-2.5 font-mono text-[12px]">
                          {l.targetType}:{l.targetId}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
