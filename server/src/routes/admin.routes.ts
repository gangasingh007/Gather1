import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { AuditLog, Event, OrganizerProfile, User } from '../models/index.js';
import { AppError } from '../utils/errors.js';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('admin'));

adminRouter.get('/organizer-applications', async (_req, res, next) => {
  try {
    const profiles = await OrganizerProfile.find().sort({ createdAt: -1 }).lean();
    const userIds = profiles.map((p) => p.userId);
    const users = await User.find({ _id: { $in: userIds } }).select('name email role').lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    res.json({
      applications: profiles.map((p) => ({
        id: p._id.toString(),
        userId: p.userId.toString(),
        userName: userMap.get(p.userId.toString())?.name ?? '',
        userEmail: userMap.get(p.userId.toString())?.email ?? '',
        displayName: p.displayName,
        bio: p.bio,
        website: p.website ?? null,
        status: p.status,
        rejectionReason: p.rejectionReason ?? null,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.post(
  '/organizer-applications/:id/approve',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const profile = await OrganizerProfile.findById(req.params.id);
      if (!profile) throw new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found');

      profile.status = 'APPROVED';
      profile.reviewedBy = new Types.ObjectId(req.user!.sub);
      profile.reviewedAt = new Date();
      profile.rejectionReason = undefined;
      await profile.save();

      await User.updateOne({ _id: profile.userId }, { $set: { role: 'organizer' } });
      await AuditLog.create({
        actorId: new Types.ObjectId(req.user!.sub),
        actorRole: 'admin',
        action: 'ORGANIZER_APPROVED',
        targetType: 'OrganizerProfile',
        targetId: profile._id.toString(),
        metadata: { userId: profile.userId.toString(), displayName: profile.displayName },
      });

      res.json({ application: { id: profile._id.toString(), status: profile.status } });
    } catch (err) {
      next(err);
    }
  },
);

adminRouter.post(
  '/organizer-applications/:id/reject',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { reason } = z
        .object({ reason: z.string().min(3).max(500).default('Does not meet criteria') })
        .parse(req.body || {});
      const profile = await OrganizerProfile.findById(req.params.id);
      if (!profile) throw new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found');

      profile.status = 'REJECTED';
      profile.reviewedBy = new Types.ObjectId(req.user!.sub);
      profile.reviewedAt = new Date();
      profile.rejectionReason = reason;
      await profile.save();

      await AuditLog.create({
        actorId: new Types.ObjectId(req.user!.sub),
        actorRole: 'admin',
        action: 'ORGANIZER_REJECTED',
        targetType: 'OrganizerProfile',
        targetId: profile._id.toString(),
        metadata: { reason },
      });

      res.json({ application: { id: profile._id.toString(), status: profile.status } });
    } catch (err) {
      next(err);
    }
  },
);

adminRouter.get('/events', async (_req, res, next) => {
  try {
    const events = await Event.find().sort({ createdAt: -1 }).lean();
    res.json({
      events: events.map((e) => ({
        id: e._id.toString(),
        title: e.title,
        slug: e.slug,
        city: e.city,
        status: e.status,
        inventoryMode: e.inventoryMode,
        isFeatured: e.isFeatured,
        startTime: e.startTime.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/events/:id/moderate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        status: z.enum(['PUBLISHED', 'SUSPENDED']),
        isFeatured: z.boolean().optional(),
      })
      .parse(req.body);

    const event = await Event.findById(req.params.id);
    if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');

    event.status = body.status;
    if (body.isFeatured !== undefined) event.isFeatured = body.isFeatured;
    await event.save();

    await AuditLog.create({
      actorId: new Types.ObjectId(req.user!.sub),
      actorRole: 'admin',
      action: body.status === 'SUSPENDED' ? 'EVENT_SUSPENDED' : 'EVENT_RESTORED',
      targetType: 'Event',
      targetId: event._id.toString(),
    });

    res.json({ event: { id: event._id.toString(), status: event.status, isFeatured: event.isFeatured } });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/audit-logs', async (_req, res, next) => {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json({
      logs: logs.map((l) => ({
        id: l._id.toString(),
        actorId: l.actorId.toString(),
        actorRole: l.actorRole,
        action: l.action,
        targetType: l.targetType,
        targetId: l.targetId,
        metadata: l.metadata,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});
