import { Router } from 'express';
import { optionalAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { Announcement, Event, Hold, Seat, TicketTier } from '../models/index.js';
import { reconcileExpiredHoldsForEvent } from '../services/hold.service.js';
import { AppError } from '../utils/errors.js';

export const eventsRouter = Router();

eventsRouter.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
    const featured = req.query.featured === 'true';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(24, Math.max(1, Number(req.query.limit || 12)));

    const filter: Record<string, unknown> = { status: 'PUBLISHED' };
    if (category && category !== 'All') filter.category = category;
    if (city && city !== 'All') filter.city = new RegExp(`^${city}$`, 'i');
    if (mode === 'SEATED' || mode === 'GA') filter.inventoryMode = mode;
    if (featured) filter.isFeatured = true;
    if (q) {
      filter.$or = [
        { title: new RegExp(q, 'i') },
        { description: new RegExp(q, 'i') },
        { city: new RegExp(q, 'i') },
        { venue: new RegExp(q, 'i') },
      ];
    }

    const [events, total] = await Promise.all([
      Event.find(filter)
        .sort({ isFeatured: -1, startTime: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Event.countDocuments(filter),
    ]);

    const eventIds = events.map((e) => e._id);
    const [tiers, seatedAvailableCounts] = await Promise.all([
      TicketTier.find({ eventId: { $in: eventIds } }).lean(),
      Seat.aggregate<{ _id: string; available: number }>([
        {
          $match: {
            eventId: { $in: eventIds },
            isDisabled: false,
            $or: [
              { status: 'AVAILABLE' },
              { status: 'HELD', holdExpiresAt: { $lte: new Date() } },
            ],
          },
        },
        { $group: { _id: { $toString: '$eventId' }, available: { $sum: 1 } } },
      ]),
    ]);

    const seatedMap = new Map(seatedAvailableCounts.map((s) => [s._id, s.available]));
    const tiersByEvent = new Map<string, typeof tiers>();
    for (const t of tiers) {
      const key = t.eventId.toString();
      const arr = tiersByEvent.get(key) || [];
      arr.push(t);
      tiersByEvent.set(key, arr);
    }

    const items = events.map((e) => {
      const idStr = e._id.toString();
      let remaining = 0;
      if (e.inventoryMode === 'SEATED') {
        remaining = seatedMap.get(idStr) ?? 0;
      } else {
        const eventTiers = tiersByEvent.get(idStr) || [];
        remaining = eventTiers.reduce(
          (sum, t) => sum + Math.max(0, t.capacity - t.soldCount - t.heldCount),
          0,
        );
      }

      const ratio = e.totalCapacity > 0 ? remaining / e.totalCapacity : 0;
      const availabilityBadge =
        remaining <= 0 ? 'SOLD_OUT' : ratio <= 0.2 ? 'SELLING_FAST' : 'AVAILABLE';

      return {
        id: idStr,
        title: e.title,
        slug: e.slug,
        category: e.category,
        city: e.city,
        venue: e.venue,
        coverImage: e.coverImage,
        inventoryMode: e.inventoryMode,
        startTime: e.startTime.toISOString(),
        endTime: e.endTime.toISOString(),
        minPricePaise: e.minPricePaise,
        totalCapacity: e.totalCapacity,
        remainingCount: remaining,
        availabilityBadge,
        isFeatured: e.isFeatured,
      };
    });

    res.json({
      events: items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

eventsRouter.get('/:slug', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await Event.findOne({ slug: req.params.slug.toLowerCase() }).lean();
    if (!event || (event.status !== 'PUBLISHED' && req.user?.role !== 'admin' && event.organizerId.toString() !== req.user?.sub)) {
      throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
    }

    // Reconcile stale holds so availability is accurate even if cleanup job is delayed
    await reconcileExpiredHoldsForEvent(event._id.toString());

    const now = new Date();
    const [tiers, seats, announcements, myActiveHold] = await Promise.all([
      TicketTier.find({ eventId: event._id }).sort({ pricePaise: 1 }).lean(),
      event.inventoryMode === 'SEATED'
        ? Seat.find({ eventId: event._id }).sort({ section: 1, row: 1, number: 1 }).lean()
        : Promise.resolve([]),
      Announcement.find({ eventId: event._id }).sort({ createdAt: -1 }).limit(10).lean(),
      req.user
        ? Hold.findOne({
            userId: req.user.sub,
            eventId: event._id,
            status: 'ACTIVE',
            expiresAt: { $gt: now },
          }).lean()
        : Promise.resolve(null),
    ]);

    const myHoldIdStr = myActiveHold?._id.toString();

    res.json({
      event: {
        id: event._id.toString(),
        title: event.title,
        slug: event.slug,
        description: event.description,
        category: event.category,
        city: event.city,
        venue: event.venue,
        coverImage: event.coverImage,
        inventoryMode: event.inventoryMode,
        status: event.status,
        startTime: event.startTime.toISOString(),
        endTime: event.endTime.toISOString(),
        cancellationCutoffHours: event.cancellationCutoffHours,
        totalCapacity: event.totalCapacity,
        minPricePaise: event.minPricePaise,
      },
      tiers: tiers.map((t) => ({
        id: t._id.toString(),
        name: t.name,
        pricePaise: t.pricePaise,
        perks: t.perks,
        isFeatured: t.isFeatured,
        capacity: t.capacity,
        available:
          event.inventoryMode === 'GA'
            ? Math.max(0, t.capacity - t.soldCount - t.heldCount)
            : seats.filter(
                (s) =>
                  s.tierId.toString() === t._id.toString() &&
                  !s.isDisabled &&
                  (s.status === 'AVAILABLE' ||
                    (s.status === 'HELD' && s.holdExpiresAt && s.holdExpiresAt <= now)),
              ).length,
      })),
      seats: seats.map((s) => {
        const effectivelyExpired =
          s.status === 'HELD' && s.holdExpiresAt && s.holdExpiresAt <= now;
        const effectiveStatus = effectivelyExpired ? 'AVAILABLE' : s.status;
        return {
          id: s._id.toString(),
          tierId: s.tierId.toString(),
          section: s.section,
          row: s.row,
          number: s.number,
          label: s.label,
          isDisabled: s.isDisabled,
          status: effectiveStatus,
          isHeldByMe:
            effectiveStatus === 'HELD' &&
            Boolean(myHoldIdStr && s.currentHoldId?.toString() === myHoldIdStr),
        };
      }),
      activeHold: myActiveHold
        ? {
            id: myActiveHold._id.toString(),
            expiresAt: myActiveHold.expiresAt.toISOString(),
            seatIds: myActiveHold.seatIds.map((id) => id.toString()),
            totalPaise: myActiveHold.totalPaise,
          }
        : null,
      announcements: announcements.map((a) => ({
        id: a._id.toString(),
        message: a.message,
        createdAt: a.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});
