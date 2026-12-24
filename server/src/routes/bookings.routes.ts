import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';
import { Booking, Event, Refund, Ticket, TicketTier, WaitlistEntry } from '../models/index.js';
import { cancelAttendeeBooking } from '../services/payment.service.js';
import { joinWaitlist } from '../services/waitlist.service.js';
import { signTicketQr } from '../utils/crypto.js';

export const bookingsRouter = Router();

bookingsRouter.use(authenticate);

bookingsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const bookings = await Booking.find({ userId: new Types.ObjectId(req.user!.sub) })
      .sort({ createdAt: -1 })
      .lean();

    const bookingIds = bookings.map((b) => b._id);
    const eventIds = [...new Set(bookings.map((b) => b.eventId.toString()))].map(
      (id) => new Types.ObjectId(id),
    );

    const [tickets, events, tiers, refunds] = await Promise.all([
      Ticket.find({ bookingId: { $in: bookingIds } }).lean(),
      Event.find({ _id: { $in: eventIds } }).lean(),
      TicketTier.find({ eventId: { $in: eventIds } }).lean(),
      Refund.find({ bookingId: { $in: bookingIds } }).lean(),
    ]);

    const eventMap = new Map(events.map((e) => [e._id.toString(), e]));
    const tierMap = new Map(tiers.map((t) => [t._id.toString(), t]));
    const refundMap = new Map(refunds.map((r) => [r.bookingId?.toString() ?? '', r]));

    const ticketsByBooking = new Map<string, typeof tickets>();
    for (const t of tickets) {
      const k = t.bookingId.toString();
      ticketsByBooking.set(k, [...(ticketsByBooking.get(k) || []), t]);
    }

    res.json({
      bookings: bookings.map((b) => {
        const evt = eventMap.get(b.eventId.toString());
        const ref = refundMap.get(b._id.toString());
        const tix = ticketsByBooking.get(b._id.toString()) || [];
        return {
          id: b._id.toString(),
          bookingCode: b.bookingCode,
          status: b.status,
          subtotalPaise: b.subtotalPaise,
          discountPaise: b.discountPaise,
          totalPaise: b.totalPaise,
          createdAt: b.createdAt.toISOString(),
          event: evt
            ? {
                id: evt._id.toString(),
                title: evt.title,
                slug: evt.slug,
                venue: evt.venue,
                city: evt.city,
                startTime: evt.startTime.toISOString(),
                cancellationCutoffHours: evt.cancellationCutoffHours,
              }
            : null,
          refund: ref
            ? {
                status: ref.status,
                reason: ref.reason,
                amountPaise: ref.amountPaise,
              }
            : null,
          tickets: tix.map((t) => ({
            id: t._id.toString(),
            ticketCode: t.ticketCode,
            tierName: tierMap.get(t.tierId.toString())?.name ?? 'Ticket',
            seatLabel: t.seatLabel ?? 'General Admission',
            pricePaise: t.pricePaise,
            status: t.status,
            checkedInAt: t.checkedInAt?.toISOString() ?? null,
            qrPayload: signTicketQr(
              t._id.toString(),
              t.eventId.toString(),
              t.ticketCode,
              t.qrNonce,
            ),
          })),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

bookingsRouter.post('/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await cancelAttendeeBooking(req.params.id, req.user!.sub);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

bookingsRouter.post('/waitlist', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        eventId: z.string().min(1),
        tierId: z.string().optional(),
        qty: z.number().int().min(1).max(6).default(1),
      })
      .parse(req.body);

    const entry = await joinWaitlist({
      userId: req.user!.sub,
      eventId: body.eventId,
      tierId: body.tierId,
      qty: body.qty,
    });
    res.status(201).json({
      entry: {
        id: entry._id.toString(),
        status: entry.status,
      },
    });
  } catch (err) {
    next(err);
  }
});

bookingsRouter.get('/waitlist/mine', async (req: AuthenticatedRequest, res, next) => {
  try {
    const entries = await WaitlistEntry.find({ userId: new Types.ObjectId(req.user!.sub) })
      .sort({ createdAt: -1 })
      .lean();
    res.json({
      entries: entries.map((e) => ({
        id: e._id.toString(),
        eventId: e.eventId.toString(),
        status: e.status,
        offerExpiresAt: e.offerExpiresAt?.toISOString() ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
});
