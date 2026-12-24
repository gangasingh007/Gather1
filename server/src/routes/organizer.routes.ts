import { Router } from 'express';
import { Types } from 'mongoose';
import multer from 'multer';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import {
  authenticate,
  requireApprovedOrganizer,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import {
  Announcement,
  Booking,
  Event,
  PromoCode,
  Seat,
  Ticket,
  TicketTier,
  User,
} from '../models/index.js';
import { checkInTicket } from '../services/checkin.service.js';
import { uploadEventBanner } from '../services/cloudinary.service.js';
import { cancelEventByOrganizer } from '../services/payment.service.js';
import { emitEventUpdate } from '../socket/emitter.js';
import { AppError } from '../utils/errors.js';

export const organizerRouter = Router();

organizerRouter.use(authenticate, requireApprovedOrganizer);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new AppError(400, 'INVALID_IMAGE_TYPE', 'Only JPEG, PNG, and WebP images are allowed'));
    }
  },
});

const tierInputSchema = z.object({
  name: z.string().min(1).max(80),
  pricePaise: z.number().int().min(0),
  perks: z.array(z.string().max(120)).default([]),
  isFeatured: z.boolean().default(false),
  capacity: z.number().int().min(0).default(0),
});

const createEventSchema = z.object({
  title: z.string().min(3).max(140),
  description: z.string().min(10).max(5000),
  category: z.string().min(2).max(60),
  city: z.string().min(2).max(80),
  venue: z.string().min(2).max(140),
  coverUrl: z
    .string()
    .url()
    .default('https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1400&q=80'),
  inventoryMode: z.enum(['SEATED', 'GA']),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  cancellationCutoffHours: z.number().int().min(0).max(720).default(24),
  tiers: z.array(tierInputSchema).min(1),
});

const seatMapSchema = z.object({
  sections: z
    .array(
      z.object({
        tierId: z.string().min(1),
        section: z.string().min(1).max(40),
        rows: z.array(z.string().min(1).max(10)).min(1),
        cols: z.number().int().min(1).max(40),
        disabledLabels: z.array(z.string()).default([]),
      }),
    )
    .min(1),
});

const promoSchema = z.object({
  code: z.string().min(3).max(32),
  discountType: z.enum(['PERCENT', 'FLAT_PAISE']),
  value: z.number().int().min(1),
  maxUses: z.number().int().min(1),
  expiresAt: z.string().datetime().optional(),
});

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${base}-${nanoid(5).toLowerCase()}`;
}

async function assertEventOwnership(eventId: string, userId: string, role: string) {
  const event = await Event.findById(eventId);
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  if (role !== 'admin' && event.organizerId.toString() !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not own this event');
  }
  return event;
}

organizerRouter.get('/events', async (req: AuthenticatedRequest, res, next) => {
  try {
    const filter =
      req.user!.role === 'admin' ? {} : { organizerId: new Types.ObjectId(req.user!.sub) };
    const events = await Event.find(filter).sort({ createdAt: -1 }).lean();
    const eventIds = events.map((e) => e._id);
    const [tiers, ticketStats] = await Promise.all([
      TicketTier.find({ eventId: { $in: eventIds } }).lean(),
      Ticket.aggregate<{ _id: string; sold: number; checkedIn: number; revenue: number }>([
        { $match: { eventId: { $in: eventIds }, status: { $in: ['VALID', 'CHECKED_IN'] } } },
        {
          $group: {
            _id: { $toString: '$eventId' },
            sold: { $sum: 1 },
            checkedIn: { $sum: { $cond: [{ $eq: ['$status', 'CHECKED_IN'] }, 1, 0] } },
            revenue: { $sum: '$pricePaise' },
          },
        },
      ]),
    ]);

    const statMap = new Map(ticketStats.map((s) => [s._id, s]));
    const tiersMap = new Map<string, typeof tiers>();
    for (const t of tiers) {
      const k = t.eventId.toString();
      tiersMap.set(k, [...(tiersMap.get(k) || []), t]);
    }

    res.json({
      events: events.map((e) => {
        const idStr = e._id.toString();
        const stats = statMap.get(idStr);
        return {
          id: idStr,
          title: e.title,
          slug: e.slug,
          category: e.category,
          city: e.city,
          venue: e.venue,
          inventoryMode: e.inventoryMode,
          status: e.status,
          startTime: e.startTime.toISOString(),
          totalCapacity: e.totalCapacity,
          soldCount: stats?.sold ?? 0,
          checkedInCount: stats?.checkedIn ?? 0,
          revenuePaise: stats?.revenue ?? 0,
          tiers: (tiersMap.get(idStr) || []).map((t) => ({
            id: t._id.toString(),
            name: t.name,
            pricePaise: t.pricePaise,
            capacity: t.capacity,
          })),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

organizerRouter.post('/events', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createEventSchema.parse(req.body);
    const startTime = new Date(body.startTime);
    const endTime = new Date(body.endTime);
    if (endTime <= startTime) {
      throw new AppError(400, 'INVALID_DATES', 'End time must be after start time');
    }

    const minPricePaise = Math.min(...body.tiers.map((t) => t.pricePaise));
    const totalCapacity =
      body.inventoryMode === 'GA'
        ? body.tiers.reduce((s, t) => s + t.capacity, 0)
        : 0;

    const event = await Event.create({
      organizerId: new Types.ObjectId(req.user!.sub),
      title: body.title,
      slug: slugify(body.title),
      description: body.description,
      category: body.category,
      city: body.city,
      venue: body.venue,
      coverImage: { url: body.coverUrl },
      inventoryMode: body.inventoryMode,
      status: 'DRAFT',
      startTime,
      endTime,
      cancellationCutoffHours: body.cancellationCutoffHours,
      totalCapacity,
      minPricePaise,
    });

    const createdTiers = await TicketTier.insertMany(
      body.tiers.map((t) => ({
        eventId: event._id,
        name: t.name,
        pricePaise: t.pricePaise,
        perks: t.perks,
        isFeatured: t.isFeatured,
        capacity: t.capacity,
      })),
    );

    res.status(201).json({
      event: {
        id: event._id.toString(),
        slug: event.slug,
        title: event.title,
        status: event.status,
        inventoryMode: event.inventoryMode,
      },
      tiers: createdTiers.map((t) => ({
        id: t._id.toString(),
        name: t.name,
        pricePaise: t.pricePaise,
        capacity: t.capacity,
      })),
    });
  } catch (err) {
    next(err);
  }
});

organizerRouter.patch('/events/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
    const patchSchema = createEventSchema.partial().omit({ inventoryMode: true, tiers: true });
    const body = patchSchema.parse(req.body);

    if (body.title) event.title = body.title;
    if (body.description) event.description = body.description;
    if (body.category) event.category = body.category;
    if (body.city) event.city = body.city;
    if (body.venue) event.venue = body.venue;
    if (body.coverUrl) event.coverImage = { url: body.coverUrl };
    if (body.startTime) event.startTime = new Date(body.startTime);
    if (body.endTime) event.endTime = new Date(body.endTime);
    if (body.cancellationCutoffHours !== undefined) {
      event.cancellationCutoffHours = body.cancellationCutoffHours;
    }

    await event.save();
    res.json({ event: { id: event._id.toString(), title: event.title, status: event.status } });
  } catch (err) {
    next(err);
  }
});

organizerRouter.post(
  '/events/:id/cover',
  upload.single('image'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
      if (!req.file) throw new AppError(400, 'MISSING_FILE', 'Image file is required');
      const uploaded = await uploadEventBanner(req.file.buffer, req.file.originalname);
      event.coverImage = uploaded;
      await event.save();
      res.json({ coverImage: event.coverImage });
    } catch (err) {
      next(err);
    }
  },
);

organizerRouter.post('/events/:id/seat-map', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
    if (event.inventoryMode !== 'SEATED') {
      throw new AppError(400, 'NOT_SEATED_EVENT', 'Seat maps apply only to SEATED events');
    }

    const existingBookings = await Ticket.countDocuments({
      eventId: event._id,
      status: { $in: ['VALID', 'CHECKED_IN'] },
    });
    if (existingBookings > 0) {
      throw new AppError(409, 'SEATS_LOCKED', 'Cannot regenerate seat map after tickets are sold');
    }

    const body = seatMapSchema.parse(req.body);
    const tiers = await TicketTier.find({ eventId: event._id }).lean();
    const tierIds = new Set(tiers.map((t) => t._id.toString()));

    const docs: Array<Record<string, unknown>> = [];
    const countByTier = new Map<string, number>();

    for (const sec of body.sections) {
      if (!tierIds.has(sec.tierId)) {
        throw new AppError(400, 'INVALID_TIER', `Tier ${sec.tierId} does not belong to event`);
      }
      const disabledSet = new Set(sec.disabledLabels.map((l) => l.toUpperCase()));
      for (const row of sec.rows) {
        for (let col = 1; col <= sec.cols; col += 1) {
          const label = `${row}-${col}`.toUpperCase();
          const isDisabled = disabledSet.has(label) || disabledSet.has(`${sec.section}:${label}`.toUpperCase());
          docs.push({
            eventId: event._id,
            tierId: new Types.ObjectId(sec.tierId),
            section: sec.section,
            row,
            number: col,
            label: `${sec.section} · ${row}-${col}`,
            isDisabled,
            status: 'AVAILABLE',
          });
          if (!isDisabled) {
            countByTier.set(sec.tierId, (countByTier.get(sec.tierId) ?? 0) + 1);
          }
        }
      }
    }

    await Seat.deleteMany({ eventId: event._id });
    const inserted = await Seat.insertMany(docs);

    let totalCap = 0;
    for (const t of tiers) {
      const cap = countByTier.get(t._id.toString()) ?? 0;
      totalCap += cap;
      await TicketTier.updateOne({ _id: t._id }, { $set: { capacity: cap } });
    }
    event.totalCapacity = totalCap;
    await event.save();

    res.status(201).json({
      seatCount: inserted.length,
      activeCapacity: totalCap,
    });
  } catch (err) {
    next(err);
  }
});

organizerRouter.post('/events/:id/publish', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
    if (event.status === 'SUSPENDED') {
      throw new AppError(403, 'EVENT_SUSPENDED', 'Suspended events cannot be published by organizer');
    }

    if (event.inventoryMode === 'SEATED') {
      const activeSeats = await Seat.countDocuments({ eventId: event._id, isDisabled: false });
      if (activeSeats === 0) {
        throw new AppError(400, 'NO_SEATS', 'Generate a seat map before publishing a seated event');
      }
    } else {
      const tiers = await TicketTier.find({ eventId: event._id }).lean();
      if (tiers.reduce((s, t) => s + t.capacity, 0) <= 0) {
        throw new AppError(400, 'NO_CAPACITY', 'At least one tier must have capacity > 0');
      }
    }

    event.status = 'PUBLISHED';
    await event.save();
    res.json({ event: { id: event._id.toString(), status: event.status, slug: event.slug } });
  } catch (err) {
    next(err);
  }
});

organizerRouter.post('/events/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await cancelEventByOrganizer(req.params.id, req.user!.sub, req.user!.role);
    res.json({ event: { id: event._id.toString(), status: event.status } });
  } catch (err) {
    next(err);
  }
});

organizerRouter.get('/events/:id/attendees', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
    const tickets = await Ticket.find({ eventId: event._id }).sort({ createdAt: -1 }).lean();
    const userIds = [...new Set(tickets.map((t) => t.userId.toString()))];
    const [users, tiers, bookings] = await Promise.all([
      User.find({ _id: { $in: userIds } }).select('name email').lean(),
      TicketTier.find({ eventId: event._id }).lean(),
      Booking.find({ eventId: event._id }).select('bookingCode').lean(),
    ]);

    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const tierMap = new Map(tiers.map((t) => [t._id.toString(), t]));
    const bookingMap = new Map(bookings.map((b) => [b._id.toString(), b.bookingCode]));

    const rows = tickets.map((t) => ({
      ticketId: t._id.toString(),
      ticketCode: t.ticketCode,
      bookingCode: bookingMap.get(t.bookingId.toString()) ?? '',
      attendeeName: userMap.get(t.userId.toString())?.name ?? 'Guest',
      attendeeEmail: userMap.get(t.userId.toString())?.email ?? '',
      tierName: tierMap.get(t.tierId.toString())?.name ?? 'Ticket',
      seatLabel: t.seatLabel ?? 'General Admission',
      pricePaise: t.pricePaise,
      status: t.status,
      checkedInAt: t.checkedInAt?.toISOString() ?? null,
    }));

    if (req.query.format === 'csv') {
      const header = 'TicketCode,BookingCode,Name,Email,Tier,Seat,PriceINR,Status,CheckedInAt\n';
      const csvRows = rows
        .map((r) =>
          [
            r.ticketCode,
            r.bookingCode,
            `"${r.attendeeName.replace(/"/g, '""')}"`,
            r.attendeeEmail,
            `"${r.tierName.replace(/"/g, '""')}"`,
            `"${r.seatLabel.replace(/"/g, '""')}"`,
            (r.pricePaise / 100).toFixed(2),
            r.status,
            r.checkedInAt ?? '',
          ].join(','),
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${event.slug}-attendees.csv"`);
      res.send(header + csvRows);
      return;
    }

    res.json({ attendees: rows });
  } catch (err) {
    next(err);
  }
});

organizerRouter.get('/events/:id/analytics', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
    const [tickets, tiers, bookingCount] = await Promise.all([
      Ticket.find({ eventId: event._id }).lean(),
      TicketTier.find({ eventId: event._id }).lean(),
      Booking.countDocuments({ eventId: event._id, status: 'CONFIRMED' }),
    ]);

    const active = tickets.filter((t) => t.status === 'VALID' || t.status === 'CHECKED_IN');
    const checkedIn = tickets.filter((t) => t.status === 'CHECKED_IN');
    const revenuePaise = active.reduce((sum, t) => sum + t.pricePaise, 0);

    res.json({
      analytics: {
        totalCapacity: event.totalCapacity,
        ticketsSold: active.length,
        checkedInCount: checkedIn.length,
        confirmedBookings: bookingCount,
        revenuePaise,
        byTier: tiers.map((t) => {
          const tierTickets = active.filter((tk) => tk.tierId.toString() === t._id.toString());
          return {
            tierId: t._id.toString(),
            name: t.name,
            capacity: t.capacity,
            sold: tierTickets.length,
            revenuePaise: tierTickets.reduce((s, tk) => s + tk.pricePaise, 0),
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

organizerRouter.get('/events/:id/promo-codes', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
    const promos = await PromoCode.find({ eventId: event._id }).sort({ createdAt: -1 }).lean();
    res.json({
      promoCodes: promos.map((p) => ({
        id: p._id.toString(),
        code: p.code,
        discountType: p.discountType,
        value: p.value,
        maxUses: p.maxUses,
        usedCount: p.usedCount,
        isActive: p.isActive,
        expiresAt: p.expiresAt?.toISOString() ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

organizerRouter.post('/events/:id/promo-codes', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
    const body = promoSchema.parse(req.body);
    if (body.discountType === 'PERCENT' && body.value > 100) {
      throw new AppError(400, 'INVALID_DISCOUNT', 'Percentage discount cannot exceed 100');
    }
    const promo = await PromoCode.create({
      eventId: event._id,
      code: body.code.toUpperCase().trim(),
      discountType: body.discountType,
      value: body.value,
      maxUses: body.maxUses,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
    });
    res.status(201).json({ promoCode: { id: promo._id.toString(), code: promo.code } });
  } catch (err) {
    next(err);
  }
});

organizerRouter.post('/events/:id/announcements', async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await assertEventOwnership(req.params.id, req.user!.sub, req.user!.role);
    const { message } = z.object({ message: z.string().min(2).max(500) }).parse(req.body);
    const announcement = await Announcement.create({
      eventId: event._id,
      organizerId: new Types.ObjectId(req.user!.sub),
      message,
    });
    const payload = {
      id: announcement._id.toString(),
      eventId: event._id.toString(),
      message: announcement.message,
      createdAt: announcement.createdAt.toISOString(),
    };
    emitEventUpdate(event._id.toString(), 'event:announcement', payload);
    res.status(201).json({ announcement: payload });
  } catch (err) {
    next(err);
  }
});

organizerRouter.post('/events/:id/check-in', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        qrPayload: z.string().optional(),
        ticketCode: z.string().optional(),
      })
      .parse(req.body);

    const result = await checkInTicket({
      eventId: req.params.id,
      organizerUserId: req.user!.sub,
      organizerRole: req.user!.role,
      qrPayload: body.qrPayload,
      ticketCode: body.ticketCode,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});
