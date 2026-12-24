import { Types } from 'mongoose';
import { nanoid } from 'nanoid';
import { Event, Seat, TicketTier, User, WaitlistEntry } from '../models/index.js';
import { emitUserUpdate } from '../socket/emitter.js';
import { AppError } from '../utils/errors.js';
import { enqueueEmail, enqueueWaitlistCascade } from '../worker/queues.js';

const WAITLIST_OFFER_WINDOW_MS = 15 * 60 * 1000;

export async function joinWaitlist(params: {
  userId: string;
  eventId: string;
  tierId?: string;
  qty?: number;
}) {
  const event = await Event.findById(params.eventId).lean();
  if (!event || event.status !== 'PUBLISHED') {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Published event not found');
  }

  const entry = await WaitlistEntry.create({
    eventId: event._id,
    tierId: params.tierId ? new Types.ObjectId(params.tierId) : undefined,
    userId: new Types.ObjectId(params.userId),
    qty: params.qty ?? 1,
    status: 'WAITING',
  });

  return entry;
}

export async function processNextWaitlistOffer(eventId: string): Promise<boolean> {
  const event = await Event.findById(eventId).lean();
  if (!event || event.status !== 'PUBLISHED') return false;

  // Check if there is actually open capacity before notifying
  let hasAvailability = false;
  if (event.inventoryMode === 'SEATED') {
    const availCount = await Seat.countDocuments({
      eventId: event._id,
      isDisabled: false,
      $or: [
        { status: 'AVAILABLE' },
        { status: 'HELD', holdExpiresAt: { $lte: new Date() } },
      ],
    });
    hasAvailability = availCount > 0;
  } else {
    const tiers = await TicketTier.find({ eventId: event._id }).lean();
    hasAvailability = tiers.some((t) => t.capacity - t.soldCount - t.heldCount > 0);
  }

  if (!hasAvailability) return false;

  // Expire any stale OFFERED entries first
  await WaitlistEntry.updateMany(
    {
      eventId: event._id,
      status: 'OFFERED',
      offerExpiresAt: { $lte: new Date() },
    },
    { $set: { status: 'EXPIRED' } },
  );

  // Respect existing active offer
  const activeOffer = await WaitlistEntry.findOne({
    eventId: event._id,
    status: 'OFFERED',
    offerExpiresAt: { $gt: new Date() },
  }).lean();
  if (activeOffer) return false;

  const offerExpiresAt = new Date(Date.now() + WAITLIST_OFFER_WINDOW_MS);
  const offerToken = nanoid(24);

  const nextEntry = await WaitlistEntry.findOneAndUpdate(
    { eventId: event._id, status: 'WAITING' },
    { $set: { status: 'OFFERED', offerToken, offerExpiresAt } },
    { sort: { createdAt: 1 }, new: true },
  );

  if (!nextEntry) return false;

  const user = await User.findById(nextEntry.userId).lean();
  if (user) {
    emitUserUpdate(user._id.toString(), 'waitlist:offer', {
      eventId,
      slug: event.slug,
      eventTitle: event.title,
      offerToken,
      offerExpiresAt: offerExpiresAt.toISOString(),
    });
    await enqueueEmail({
      to: user.email,
      subject: `Waitlist spot open: ${event.title} (15 min window)`,
      text: `A ticket opened up for ${event.title}. Claim it within 15 minutes using offer token ${offerToken}.`,
      html: `<p>A ticket opened up for <strong>${event.title}</strong>! Visit Gather within 15 minutes to claim your spot.</p>`,
    });
  }

  await enqueueWaitlistCascade(
    { eventId, previousEntryId: nextEntry._id.toString() },
    WAITLIST_OFFER_WINDOW_MS,
  );
  return true;
}
