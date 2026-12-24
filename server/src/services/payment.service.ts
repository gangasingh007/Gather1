import crypto from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { nanoid } from 'nanoid';
import { env } from '../config/env.js';
import {
  AuditLog,
  Booking,
  Event,
  Hold,
  PromoCode,
  Refund,
  Seat,
  Ticket,
  TicketTier,
  User,
  WebhookEvent,
  type IBooking,
  type ITicket,
} from '../models/index.js';
import {
  emitEventUpdate,
  emitOrganizerOpsUpdate,
  emitUserUpdate,
} from '../socket/emitter.js';
import {
  sha256Hex,
  signTicketQr,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import {
  cancelScheduledHoldExpiry,
  enqueueBulkEventRefund,
  enqueueEmail,
  enqueueWaitlistCascade,
} from '../worker/queues.js';
import { renderBookingConfirmationEmail } from './email.service.js';
import { getRazorpayGateway } from './razorpay.client.js';
import { forceDeleteRedisSeatLocks } from './redisLock.js';

function makeCode(prefix: string): string {
  return `${prefix}-${nanoid(8).toUpperCase()}`;
}

export async function createOrderForHold(holdId: string, userId: string) {
  const hold = await Hold.findById(holdId);
  if (!hold || hold.userId.toString() !== userId) {
    throw new AppError(404, 'HOLD_NOT_FOUND', 'Hold not found');
  }
  if (hold.status !== 'ACTIVE' || hold.expiresAt <= new Date()) {
    throw new AppError(409, 'HOLD_EXPIRED', 'Your seat hold has expired. Please reselect seats.');
  }

  if (hold.razorpayOrderId) {
    return {
      holdId: hold._id.toString(),
      razorpayOrderId: hold.razorpayOrderId,
      amountPaise: hold.totalPaise,
      currency: 'INR',
      keyId: env.RAZORPAY_KEY_ID,
      expiresAt: hold.expiresAt.toISOString(),
    };
  }

  const order = await getRazorpayGateway().createOrder({
    amountPaise: hold.totalPaise,
    currency: 'INR',
    receipt: `hold_${hold._id.toString()}`,
    notes: {
      holdId: hold._id.toString(),
      eventId: hold.eventId.toString(),
      userId,
    },
  });

  hold.razorpayOrderId = order.id;
  await hold.save();

  return {
    holdId: hold._id.toString(),
    razorpayOrderId: order.id,
    amountPaise: hold.totalPaise,
    currency: order.currency,
    keyId: env.RAZORPAY_KEY_ID,
    expiresAt: hold.expiresAt.toISOString(),
  };
}

export interface ConfirmPaymentResult {
  alreadyProcessed: boolean;
  autoRefunded: boolean;
  booking: IBooking;
  tickets: Array<ITicket & { qrPayload?: string }>;
}

export async function confirmBookingFromPayment(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  expectedUserId?: string;
}): Promise<ConfirmPaymentResult> {
  // Fast idempotency check
  const existingByPayment = await Booking.findOne({
    razorpayPaymentId: params.razorpayPaymentId,
  });
  if (existingByPayment) {
    const existingTickets = await Ticket.find({ bookingId: existingByPayment._id });
    return {
      alreadyProcessed: true,
      autoRefunded: existingByPayment.status === 'REFUNDED_HOLD_EXPIRED',
      booking: existingByPayment,
      tickets: existingTickets.map((t) =>
        Object.assign(t, {
          qrPayload: signTicketQr(t._id.toString(), t.eventId.toString(), t.ticketCode, t.qrNonce),
        }),
      ),
    };
  }

  const holdLookup = await Hold.findOne({ razorpayOrderId: params.razorpayOrderId });
  if (!holdLookup) {
    throw new AppError(404, 'HOLD_NOT_FOUND', 'No hold associated with this Razorpay order');
  }
  if (params.expectedUserId && holdLookup.userId.toString() !== params.expectedUserId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not own this hold');
  }

  const session = await mongoose.startSession();
  let booking!: IBooking;
  let createdTickets: ITicket[] = [];
  let needsAutoRefund = false;
  let alreadyProcessed = false;
  let refundDocId: Types.ObjectId | null = null;
  let confirmedSeatIds: string[] = [];

  try {
    await session.withTransaction(async () => {
      const now = new Date();

      const dup = await Booking.findOne({
        $or: [{ razorpayPaymentId: params.razorpayPaymentId }, { holdId: holdLookup._id }],
      }).session(session);
      if (dup) {
        booking = dup;
        createdTickets = await Ticket.find({ bookingId: dup._id }).session(session);
        alreadyProcessed = true;
        needsAutoRefund = dup.status === 'REFUNDED_HOLD_EXPIRED';
        return;
      }

      const hold = await Hold.findById(holdLookup._id).session(session);
      if (!hold) {
        throw new AppError(404, 'HOLD_NOT_FOUND', 'Hold not found');
      }

      const isHoldStillValid = hold.status === 'ACTIVE' && hold.expiresAt > now;

      if (hold.inventoryMode === 'SEATED') {
        const seatObjectIds = hold.seatIds;
        if (isHoldStillValid) {
          const res = await Seat.updateMany(
            {
              _id: { $in: seatObjectIds },
              currentHoldId: hold._id,
              status: 'HELD',
            },
            {
              $set: { status: 'BOOKED', holdExpiresAt: null },
            },
            { session },
          );
          if (res.modifiedCount !== seatObjectIds.length) {
            needsAutoRefund = true;
          }
        } else {
          // Late payment: try atomic re-acquisition if seats are still unbooked
          const res = await Seat.updateMany(
            {
              _id: { $in: seatObjectIds },
              eventId: hold.eventId,
              isDisabled: false,
              $or: [
                { status: 'AVAILABLE' },
                { status: 'HELD', currentHoldId: hold._id },
                { status: 'HELD', holdExpiresAt: { $lte: now } },
              ],
            },
            {
              $set: { status: 'BOOKED', currentHoldId: hold._id, holdExpiresAt: null },
            },
            { session },
          );
          if (res.modifiedCount !== seatObjectIds.length) {
            needsAutoRefund = true;
            // Revert any partial seat match in this sub-step by aborting or using explicit rollback
            await Seat.updateMany(
              {
                _id: { $in: seatObjectIds },
                currentHoldId: hold._id,
                status: 'BOOKED',
              },
              {
                $set: { status: 'AVAILABLE', currentHoldId: null, holdExpiresAt: null },
              },
              { session },
            );
          }
        }
        confirmedSeatIds = seatObjectIds.map((id) => id.toString());
      } else {
        // General Admission mode
        const modifiedTiers: Array<{ tierId: Types.ObjectId; qty: number; wasHeld: boolean }> = [];
        for (const item of hold.gaItems) {
          if (isHoldStillValid) {
            const tier = await TicketTier.findOneAndUpdate(
              { _id: item.tierId, heldCount: { $gte: item.qty } },
              { $inc: { heldCount: -item.qty, soldCount: item.qty } },
              { new: true, session },
            );
            if (!tier) {
              needsAutoRefund = true;
              break;
            }
            modifiedTiers.push({ tierId: item.tierId, qty: item.qty, wasHeld: true });
          } else {
            // Hold expired: if hold.status === 'ACTIVE', its heldCount wasn't cleaned yet; otherwise heldCount was already decremented
            const wasStillCountedAsHeld = hold.status === 'ACTIVE';
            const filter = wasStillCountedAsHeld
              ? { _id: item.tierId, heldCount: { $gte: item.qty } }
              : {
                  _id: item.tierId,
                  $expr: {
                    $lte: [{ $add: ['$soldCount', '$heldCount', item.qty] }, '$capacity'],
                  },
                };
            const update = wasStillCountedAsHeld
              ? { $inc: { heldCount: -item.qty, soldCount: item.qty } }
              : { $inc: { soldCount: item.qty } };
            const tier = await TicketTier.findOneAndUpdate(filter, update, { new: true, session });
            if (!tier) {
              needsAutoRefund = true;
              break;
            }
            modifiedTiers.push({
              tierId: item.tierId,
              qty: item.qty,
              wasHeld: wasStillCountedAsHeld,
            });
          }
        }

        if (needsAutoRefund && modifiedTiers.length > 0) {
          for (const rev of modifiedTiers) {
            await TicketTier.updateOne(
              { _id: rev.tierId },
              {
                $inc: {
                  soldCount: -rev.qty,
                  ...(rev.wasHeld ? { heldCount: rev.qty } : {}),
                },
              },
              { session },
            );
          }
        }
      }

      if (needsAutoRefund) {
        await Hold.updateOne({ _id: hold._id }, { $set: { status: 'EXPIRED' } }, { session });
        const [refundBooking] = await Booking.create(
          [
            {
              bookingCode: makeCode('GTH'),
              userId: hold.userId,
              eventId: hold.eventId,
              holdId: hold._id,
              razorpayOrderId: params.razorpayOrderId,
              razorpayPaymentId: params.razorpayPaymentId,
              subtotalPaise: hold.subtotalPaise,
              discountPaise: hold.discountPaise,
              totalPaise: hold.totalPaise,
              status: 'REFUNDED_HOLD_EXPIRED',
            },
          ],
          { session },
        );
        const [refundRec] = await Refund.create(
          [
            {
              bookingId: refundBooking._id,
              holdId: hold._id,
              userId: hold.userId,
              eventId: hold.eventId,
              razorpayPaymentId: params.razorpayPaymentId,
              amountPaise: hold.totalPaise,
              reason: 'HOLD_EXPIRED_CONFLICT',
              status: 'PENDING',
            },
          ],
          { session },
        );
        booking = refundBooking;
        refundDocId = refundRec._id;
        return;
      }

      // Confirmation succeeds
      await Hold.updateOne({ _id: hold._id }, { $set: { status: 'CONFIRMED' } }, { session });

      if (hold.promoCodeId) {
        await PromoCode.updateOne(
          { _id: hold.promoCodeId },
          { $inc: { usedCount: 1 } },
          { session },
        );
      }

      const [confirmedBooking] = await Booking.create(
        [
          {
            bookingCode: makeCode('GTH'),
            userId: hold.userId,
            eventId: hold.eventId,
            holdId: hold._id,
            razorpayOrderId: params.razorpayOrderId,
            razorpayPaymentId: params.razorpayPaymentId,
            subtotalPaise: hold.subtotalPaise,
            discountPaise: hold.discountPaise,
            totalPaise: hold.totalPaise,
            status: 'CONFIRMED',
          },
        ],
        { session },
      );
      booking = confirmedBooking;

      const ticketDocs: Array<Record<string, unknown>> = [];
      if (hold.inventoryMode === 'SEATED') {
        const seats = await Seat.find({ _id: { $in: hold.seatIds } })
          .session(session)
          .lean();
        const tierIds = [...new Set(seats.map((s) => s.tierId.toString()))];
        const tiers = await TicketTier.find({ _id: { $in: tierIds } })
          .session(session)
          .lean();
        const tierMap = new Map(tiers.map((t) => [t._id.toString(), t]));

        for (const seat of seats) {
          ticketDocs.push({
            bookingId: confirmedBooking._id,
            eventId: hold.eventId,
            userId: hold.userId,
            tierId: seat.tierId,
            seatId: seat._id,
            seatLabel: seat.label,
            ticketCode: makeCode('TCK'),
            qrNonce: crypto.randomBytes(12).toString('hex'),
            pricePaise: tierMap.get(seat.tierId.toString())?.pricePaise ?? 0,
            status: 'VALID',
          });
        }
      } else {
        for (const item of hold.gaItems) {
          for (let i = 0; i < item.qty; i += 1) {
            ticketDocs.push({
              bookingId: confirmedBooking._id,
              eventId: hold.eventId,
              userId: hold.userId,
              tierId: item.tierId,
              ticketCode: makeCode('TCK'),
              qrNonce: crypto.randomBytes(12).toString('hex'),
              pricePaise: item.unitPricePaise,
              status: 'VALID',
            });
          }
        }
      }

      createdTickets = (await Ticket.insertMany(ticketDocs, { session })) as unknown as ITicket[];
    });
  } catch (err) {
    // Handle concurrent /verify + webhook collision on unique razorpayPaymentId
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000
    ) {
      const concurrent = await Booking.findOne({ razorpayPaymentId: params.razorpayPaymentId });
      if (concurrent) {
        const tix = await Ticket.find({ bookingId: concurrent._id });
        return {
          alreadyProcessed: true,
          autoRefunded: concurrent.status === 'REFUNDED_HOLD_EXPIRED',
          booking: concurrent,
          tickets: tix.map((t) =>
            Object.assign(t, {
              qrPayload: signTicketQr(t._id.toString(), t.eventId.toString(), t.ticketCode, t.qrNonce),
            }),
          ),
        };
      }
    }
    throw err;
  } finally {
    await session.endSession();
  }

  if (alreadyProcessed) {
    return {
      alreadyProcessed: true,
      autoRefunded: booking.status === 'REFUNDED_HOLD_EXPIRED',
      booking,
      tickets: createdTickets.map((t) =>
        Object.assign(t, {
          qrPayload: signTicketQr(t._id.toString(), t.eventId.toString(), t.ticketCode, t.qrNonce),
        }),
      ),
    };
  }

  const eventIdStr = holdLookup.eventId.toString();
  const userIdStr = holdLookup.userId.toString();
  await cancelScheduledHoldExpiry(holdLookup._id.toString());

  if (needsAutoRefund && refundDocId) {
    try {
      const rzpRefund = await getRazorpayGateway().refundPayment({
        paymentId: params.razorpayPaymentId,
        amountPaise: holdLookup.totalPaise,
        notes: { reason: 'HOLD_EXPIRED_CONFLICT', bookingCode: booking.bookingCode },
      });
      await Refund.updateOne(
        { _id: refundDocId },
        { $set: { status: 'PROCESSED', razorpayRefundId: rzpRefund.id } },
      );
    } catch (refundErr) {
      await Refund.updateOne(
        { _id: refundDocId },
        {
          $set: {
            status: 'FAILED',
            errorMessage: refundErr instanceof Error ? refundErr.message : 'Refund gateway error',
          },
        },
      );
    }

    emitUserUpdate(userIdStr, 'booking:refunded', {
      bookingId: booking._id.toString(),
      bookingCode: booking.bookingCode,
      reason: 'HOLD_EXPIRED_CONFLICT',
    });

    return {
      alreadyProcessed: false,
      autoRefunded: true,
      booking,
      tickets: [],
    };
  }

  if (holdLookup.inventoryMode === 'SEATED' && confirmedSeatIds.length > 0) {
    await forceDeleteRedisSeatLocks(eventIdStr, confirmedSeatIds);
    emitEventUpdate(eventIdStr, 'seat:updated', {
      eventId: eventIdStr,
      seats: confirmedSeatIds.map((seatId) => ({ seatId, status: 'BOOKED', holdId: null })),
    });
  } else {
    const tiers = await TicketTier.find({ eventId: holdLookup.eventId }).lean();
    emitEventUpdate(eventIdStr, 'tier:updated', {
      eventId: eventIdStr,
      tiers: tiers.map((t) => ({
        tierId: t._id.toString(),
        available: Math.max(0, t.capacity - t.soldCount - t.heldCount),
      })),
    });
  }

  emitUserUpdate(userIdStr, 'booking:confirmed', {
    bookingId: booking._id.toString(),
    bookingCode: booking.bookingCode,
  });
  emitOrganizerOpsUpdate(eventIdStr, 'ops:sale', {
    bookingId: booking._id.toString(),
    totalPaise: booking.totalPaise,
    ticketCount: createdTickets.length,
  });

  const [userDoc, eventDoc] = await Promise.all([
    User.findById(holdLookup.userId).lean(),
    Event.findById(holdLookup.eventId).lean(),
  ]);
  if (userDoc && eventDoc) {
    const email = renderBookingConfirmationEmail({
      attendeeName: userDoc.name,
      eventTitle: eventDoc.title,
      venue: `${eventDoc.venue}, ${eventDoc.city}`,
      startTime: eventDoc.startTime,
      bookingCode: booking.bookingCode,
      ticketCodes: createdTickets.map((t) => t.ticketCode),
      totalPaise: booking.totalPaise,
    });
    await enqueueEmail({ to: userDoc.email, ...email });
  }

  return {
    alreadyProcessed: false,
    autoRefunded: false,
    booking,
    tickets: createdTickets.map((t) =>
      Object.assign(t, {
        qrPayload: signTicketQr(t._id.toString(), t.eventId.toString(), t.ticketCode, t.qrNonce),
      }),
    ),
  };
}

export async function verifyAndConfirmClientPayment(params: {
  userId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<ConfirmPaymentResult> {
  const valid = verifyRazorpayCheckoutSignature(
    params.razorpayOrderId,
    params.razorpayPaymentId,
    params.razorpaySignature,
  );
  if (!valid) {
    throw new AppError(400, 'INVALID_PAYMENT_SIGNATURE', 'Razorpay payment signature verification failed');
  }

  return confirmBookingFromPayment({
    razorpayOrderId: params.razorpayOrderId,
    razorpayPaymentId: params.razorpayPaymentId,
    expectedUserId: params.userId,
  });
}

export async function handleRazorpayWebhook(params: {
  rawBody: Buffer;
  signature: string | undefined;
  eventIdHeader?: string;
}): Promise<{ status: 'ok' | 'duplicate' | 'ignored'; result?: ConfirmPaymentResult }> {
  if (!params.signature || !verifyRazorpayWebhookSignature(params.rawBody, params.signature)) {
    throw new AppError(400, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid Razorpay webhook signature');
  }

  const payloadHash = sha256Hex(params.rawBody);
  const parsed = JSON.parse(params.rawBody.toString('utf8')) as {
    event: string;
    payload?: {
      payment?: { entity?: { id: string; order_id: string; status: string } };
      order?: { entity?: { id: string } };
    };
  };

  const eventId = params.eventIdHeader || `${parsed.event}:${payloadHash}`;

  try {
    await WebhookEvent.create({
      eventId,
      eventType: parsed.event,
      payloadHash,
    });
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000
    ) {
      return { status: 'duplicate' };
    }
    throw err;
  }

  if (parsed.event === 'payment.captured' || parsed.event === 'order.paid') {
    const paymentEntity = parsed.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id || parsed.payload?.order?.entity?.id;
    const paymentId = paymentEntity?.id;
    if (!orderId || !paymentId) {
      return { status: 'ignored' };
    }
    const result = await confirmBookingFromPayment({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
    });
    return { status: 'ok', result };
  }

  return { status: 'ignored' };
}

export async function cancelAttendeeBooking(bookingId: string, userId: string) {
  const booking = await Booking.findById(bookingId);
  if (!booking || booking.userId.toString() !== userId) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
  }
  if (booking.status !== 'CONFIRMED') {
    throw new AppError(409, 'CANNOT_CANCEL', 'Booking is already refunded or not active');
  }

  const event = await Event.findById(booking.eventId).lean();
  if (!event) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }

  const cutoffMs = event.cancellationCutoffHours * 60 * 60 * 1000;
  if (Date.now() > event.startTime.getTime() - cutoffMs) {
    throw new AppError(
      400,
      'CANCELLATION_WINDOW_CLOSED',
      `Cancellations must be made at least ${event.cancellationCutoffHours} hours before event start`,
    );
  }

  const tickets = await Ticket.find({ bookingId: booking._id, status: 'VALID' }).lean();
  const checkedInCount = await Ticket.countDocuments({
    bookingId: booking._id,
    status: 'CHECKED_IN',
  });
  if (checkedInCount > 0) {
    throw new AppError(409, 'ALREADY_CHECKED_IN', 'Cannot cancel a booking after check-in');
  }

  const session = await mongoose.startSession();
  let refundDocId!: Types.ObjectId;
  const freedSeatIds: string[] = [];

  try {
    await session.withTransaction(async () => {
      const updated = await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'CONFIRMED' },
        { $set: { status: 'REFUNDED' } },
        { new: true, session },
      );
      if (!updated) {
        throw new AppError(409, 'CANNOT_CANCEL', 'Booking already cancelled');
      }

      await Ticket.updateMany(
        { bookingId: booking._id, status: 'VALID' },
        { $set: { status: 'CANCELLED' } },
        { session },
      );

      for (const t of tickets) {
        if (t.seatId) {
          freedSeatIds.push(t.seatId.toString());
        } else {
          await TicketTier.updateOne(
            { _id: t.tierId, soldCount: { $gte: 1 } },
            { $inc: { soldCount: -1 } },
            { session },
          );
        }
      }

      if (freedSeatIds.length > 0) {
        await Seat.updateMany(
          { _id: { $in: freedSeatIds.map((id) => new Types.ObjectId(id)) } },
          { $set: { status: 'AVAILABLE', currentHoldId: null, holdExpiresAt: null } },
          { session },
        );
      }

      const [refundRec] = await Refund.create(
        [
          {
            bookingId: booking._id,
            userId: booking.userId,
            eventId: booking.eventId,
            razorpayPaymentId: booking.razorpayPaymentId,
            amountPaise: booking.totalPaise,
            reason: 'ATTENDEE_CANCEL',
            status: 'PENDING',
          },
        ],
        { session },
      );
      refundDocId = refundRec._id;
    });
  } finally {
    await session.endSession();
  }

  let refundStatus: 'PROCESSED' | 'FAILED' = 'PROCESSED';
  try {
    const rzpRefund = await getRazorpayGateway().refundPayment({
      paymentId: booking.razorpayPaymentId,
      amountPaise: booking.totalPaise,
      notes: { reason: 'ATTENDEE_CANCEL', bookingCode: booking.bookingCode },
    });
    await Refund.updateOne(
      { _id: refundDocId },
      { $set: { status: 'PROCESSED', razorpayRefundId: rzpRefund.id } },
    );
  } catch (err) {
    refundStatus = 'FAILED';
    await Refund.updateOne(
      { _id: refundDocId },
      { $set: { status: 'FAILED', errorMessage: err instanceof Error ? err.message : 'Error' } },
    );
  }

  const eventIdStr = booking.eventId.toString();
  if (freedSeatIds.length > 0) {
    emitEventUpdate(eventIdStr, 'seat:updated', {
      eventId: eventIdStr,
      seats: freedSeatIds.map((seatId) => ({ seatId, status: 'AVAILABLE', holdId: null })),
    });
  } else {
    const tiers = await TicketTier.find({ eventId: booking.eventId }).lean();
    emitEventUpdate(eventIdStr, 'tier:updated', {
      eventId: eventIdStr,
      tiers: tiers.map((t) => ({
        tierId: t._id.toString(),
        available: Math.max(0, t.capacity - t.soldCount - t.heldCount),
      })),
    });
  }

  await enqueueWaitlistCascade({ eventId: eventIdStr });
  return { bookingId: booking._id.toString(), status: 'REFUNDED', refundStatus };
}

export async function cancelEventByOrganizer(eventId: string, actorId: string, actorRole: string) {
  const event = await Event.findById(eventId);
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  if (actorRole !== 'admin' && event.organizerId.toString() !== actorId) {
    throw new AppError(403, 'FORBIDDEN', 'Only the event organizer can cancel this event');
  }
  event.status = 'CANCELLED';
  await event.save();

  await AuditLog.create({
    actorId: new Types.ObjectId(actorId),
    actorRole,
    action: 'EVENT_CANCELLED',
    targetType: 'Event',
    targetId: event._id.toString(),
  });

  await enqueueBulkEventRefund({ eventId: event._id.toString(), actorId });
  return event;
}

export async function processBulkEventRefunds(eventId: string): Promise<number> {
  const bookings = await Booking.find({
    eventId: new Types.ObjectId(eventId),
    status: 'CONFIRMED',
  });
  let refundedCount = 0;

  for (const booking of bookings) {
    const session = await mongoose.startSession();
    let refundId!: Types.ObjectId;
    try {
      await session.withTransaction(async () => {
        const updated = await Booking.findOneAndUpdate(
          { _id: booking._id, status: 'CONFIRMED' },
          { $set: { status: 'REFUNDED' } },
          { new: true, session },
        );
        if (!updated) return;
        await Ticket.updateMany(
          { bookingId: booking._id, status: { $ne: 'CANCELLED' } },
          { $set: { status: 'CANCELLED' } },
          { session },
        );
        const [rec] = await Refund.create(
          [
            {
              bookingId: booking._id,
              userId: booking.userId,
              eventId: booking.eventId,
              razorpayPaymentId: booking.razorpayPaymentId,
              amountPaise: booking.totalPaise,
              reason: 'EVENT_CANCELLED',
              status: 'PENDING',
            },
          ],
          { session },
        );
        refundId = rec._id;
      });
    } finally {
      await session.endSession();
    }

    if (!refundId) continue;
    try {
      const rzp = await getRazorpayGateway().refundPayment({
        paymentId: booking.razorpayPaymentId,
        amountPaise: booking.totalPaise,
        notes: { reason: 'EVENT_CANCELLED', bookingCode: booking.bookingCode },
      });
      await Refund.updateOne(
        { _id: refundId },
        { $set: { status: 'PROCESSED', razorpayRefundId: rzp.id } },
      );
      refundedCount += 1;
    } catch (err) {
      await Refund.updateOne(
        { _id: refundId },
        { $set: { status: 'FAILED', errorMessage: err instanceof Error ? err.message : 'Error' } },
      );
    }
  }
  return refundedCount;
}
