import { Router } from 'express';
import { z } from 'zod';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';
import { Event, Hold, Seat, TicketTier } from '../models/index.js';
import { acquireHold, releaseHold } from '../services/hold.service.js';
import { AppError } from '../utils/errors.js';

export const holdsRouter = Router();

const createHoldSchema = z.object({
  eventId: z.string().min(1),
  seatIds: z.array(z.string().min(1)).optional(),
  gaItems: z
    .array(
      z.object({
        tierId: z.string().min(1),
        qty: z.number().int().min(1).max(6),
      }),
    )
    .optional(),
  promoCode: z.string().trim().max(40).optional(),
});

holdsRouter.post('/', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createHoldSchema.parse(req.body);
    const hold = await acquireHold({
      userId: req.user!.sub,
      eventId: body.eventId,
      seatIds: body.seatIds,
      gaItems: body.gaItems,
      promoCode: body.promoCode,
    });

    res.status(201).json({
      hold: {
        id: hold._id.toString(),
        eventId: hold.eventId.toString(),
        inventoryMode: hold.inventoryMode,
        seatIds: hold.seatIds.map((s) => s.toString()),
        gaItems: hold.gaItems.map((i) => ({
          tierId: i.tierId.toString(),
          qty: i.qty,
          unitPricePaise: i.unitPricePaise,
        })),
        subtotalPaise: hold.subtotalPaise,
        discountPaise: hold.discountPaise,
        totalPaise: hold.totalPaise,
        status: hold.status,
        expiresAt: hold.expiresAt.toISOString(),
        serverNow: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

holdsRouter.get('/:id', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const hold = await Hold.findById(req.params.id).lean();
    if (!hold || hold.userId.toString() !== req.user!.sub) {
      throw new AppError(404, 'HOLD_NOT_FOUND', 'Hold not found');
    }

    const [event, seats, tiers] = await Promise.all([
      Event.findById(hold.eventId).lean(),
      hold.seatIds.length > 0 ? Seat.find({ _id: { $in: hold.seatIds } }).lean() : Promise.resolve([]),
      TicketTier.find({ eventId: hold.eventId }).lean(),
    ]);

    const tierMap = new Map(tiers.map((t) => [t._id.toString(), t]));

    res.json({
      hold: {
        id: hold._id.toString(),
        eventId: hold.eventId.toString(),
        inventoryMode: hold.inventoryMode,
        subtotalPaise: hold.subtotalPaise,
        discountPaise: hold.discountPaise,
        totalPaise: hold.totalPaise,
        status:
          hold.status === 'ACTIVE' && hold.expiresAt <= new Date() ? 'EXPIRED' : hold.status,
        expiresAt: hold.expiresAt.toISOString(),
        serverNow: new Date().toISOString(),
        seats: seats.map((s) => ({
          id: s._id.toString(),
          label: s.label,
          section: s.section,
          row: s.row,
          number: s.number,
          tierName: tierMap.get(s.tierId.toString())?.name ?? 'Seat',
          pricePaise: tierMap.get(s.tierId.toString())?.pricePaise ?? 0,
        })),
        gaItems: hold.gaItems.map((i) => ({
          tierId: i.tierId.toString(),
          tierName: tierMap.get(i.tierId.toString())?.name ?? 'General Admission',
          qty: i.qty,
          unitPricePaise: i.unitPricePaise,
        })),
      },
      event: event
        ? {
            id: event._id.toString(),
            slug: event.slug,
            title: event.title,
            venue: event.venue,
            city: event.city,
            startTime: event.startTime.toISOString(),
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

holdsRouter.delete('/:id', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    await releaseHold(req.params.id, req.user!.sub);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
