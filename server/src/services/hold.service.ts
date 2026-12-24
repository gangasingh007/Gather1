import mongoose, { Types } from 'mongoose';
import { env } from '../config/env.js';
import { Event, Hold, PromoCode, Seat, TicketTier, type IHold } from '../models/index.js';
import { emitEventUpdate } from '../socket/emitter.js';
import { AppError } from '../utils/errors.js';
import { cancelScheduledHoldExpiry, enqueueWaitlistCascade, scheduleHoldExpiry } from '../worker/queues.js';
import {
  acquireRedisSeatLocks,
  forceDeleteRedisSeatLocks,
  releaseRedisSeatLocks,
} from './redisLock.js';

export interface CreateHoldInput {
  userId: string;
  eventId: string;
  seatIds?: string[];
  gaItems?: Array<{ tierId: string; qty: number }>;
  promoCode?: string;
}

function calculatePromoDiscount(
  subtotalPaise: number,
  discountType: 'PERCENT' | 'FLAT_PAISE',
  value: number,
): number {
  if (discountType === 'PERCENT') {
    return Math.min(subtotalPaise, Math.floor((subtotalPaise * value) / 100));
  }
  return Math.min(subtotalPaise, value);
}

/**
 * Reconciles any expired ACTIVE holds for an event directly in MongoDB so
 * availability is ALWAYS accurate even if BullMQ cleanup jobs are delayed.
 */
export async function reconcileExpiredHoldsForEvent(eventId: string): Promise<number> {
  const now = new Date();
  const expiredHolds = await Hold.find({
    eventId: new Types.ObjectId(eventId),
    status: 'ACTIVE',
    expiresAt: { $lte: now },
  }).lean();

  if (expiredHolds.length === 0) return 0;

  let releasedCount = 0;
  for (const hold of expiredHolds) {
    const didExpire = await expireSingleHold(hold._id.toString());
    if (didExpire) releasedCount += 1;
  }
  return releasedCount;
}

export async function expireSingleHold(holdId: string): Promise<boolean> {
  const session = await mongoose.startSession();
  let expiredHold: IHold | null = null;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const hold = await Hold.findOneAndUpdate(
        { _id: holdId, status: 'ACTIVE', expiresAt: { $lte: now } },
        { $set: { status: 'EXPIRED' } },
        { new: true, session },
      );

      if (!hold) return;
      expiredHold = hold;

      if (hold.inventoryMode === 'SEATED' && hold.seatIds.length > 0) {
        await Seat.updateMany(
          {
            _id: { $in: hold.seatIds },
            currentHoldId: hold._id,
            status: 'HELD',
          },
          {
            $set: { status: 'AVAILABLE', currentHoldId: null, holdExpiresAt: null },
          },
          { session },
        );
      }

      if (hold.inventoryMode === 'GA' && hold.gaItems.length > 0) {
        for (const item of hold.gaItems) {
          await TicketTier.updateOne(
            { _id: item.tierId, heldCount: { $gte: item.qty } },
            { $inc: { heldCount: -item.qty } },
            { session },
          );
        }
      }
    });
  } finally {
    await session.endSession();
  }

  if (!expiredHold) return false;

  const h = expiredHold as IHold;
  const eventIdStr = h.eventId.toString();

  if (h.inventoryMode === 'SEATED' && h.seatIds.length > 0) {
    const seatIdStrs = h.seatIds.map((id) => id.toString());
    await releaseRedisSeatLocks(eventIdStr, seatIdStrs, h.userId.toString());
    emitEventUpdate(eventIdStr, 'seat:updated', {
      eventId: eventIdStr,
      seats: seatIdStrs.map((seatId) => ({ seatId, status: 'AVAILABLE', holdId: null })),
    });
  } else if (h.inventoryMode === 'GA') {
    const tiers = await TicketTier.find({ eventId: h.eventId }).lean();
    emitEventUpdate(eventIdStr, 'tier:updated', {
      eventId: eventIdStr,
      tiers: tiers.map((t) => ({
        tierId: t._id.toString(),
        available: Math.max(0, t.capacity - t.soldCount - t.heldCount),
      })),
    });
  }

  await enqueueWaitlistCascade({ eventId: eventIdStr });
  return true;
}

export async function acquireHold(input: CreateHoldInput): Promise<IHold> {
  const event = await Event.findById(input.eventId);
  if (!event || event.status !== 'PUBLISHED') {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Published event not found');
  }

  // Eagerly reconcile any stale expired holds before competing for inventory
  await reconcileExpiredHoldsForEvent(input.eventId);

  const ttlMs = env.HOLD_DURATION_SECONDS * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const existingUserHold = await Hold.findOne({
    userId: input.userId,
    eventId: input.eventId,
    status: 'ACTIVE',
  }).lean();

  if (event.inventoryMode === 'SEATED') {
    const uniqueSeatIds = [...new Set(input.seatIds || [])];
    if (uniqueSeatIds.length === 0) {
      throw new AppError(400, 'NO_SEATS_SELECTED', 'Select at least one seat');
    }
    if (uniqueSeatIds.length > env.MAX_SEATS_PER_HOLD) {
      throw new AppError(
        400,
        'MAX_SEATS_EXCEEDED',
        `You can hold at most ${env.MAX_SEATS_PER_HOLD} seats per order`,
      );
    }

    // 1. Fast distributed Redis gate
    const acquiredRedis = await acquireRedisSeatLocks(
      input.eventId,
      uniqueSeatIds,
      input.userId,
      ttlMs,
    );
    if (!acquiredRedis) {
      throw new AppError(409, 'SEAT_UNAVAILABLE', 'One or more selected seats are already held or booked');
    }

    const newlyAcquiredForRollback = existingUserHold
      ? uniqueSeatIds.filter(
          (id) => !existingUserHold.seatIds.map((s) => s.toString()).includes(id),
        )
      : uniqueSeatIds;

    const session = await mongoose.startSession();
    let createdHold!: IHold;
    let releasedOldSeats: string[] = [];

    try {
      await session.withTransaction(async () => {
        const now = new Date();
        const seatObjectIds = uniqueSeatIds.map((id) => new Types.ObjectId(id));

        const seats = await Seat.find({
          _id: { $in: seatObjectIds },
          eventId: event._id,
          isDisabled: false,
        })
          .session(session)
          .lean();

        if (seats.length !== uniqueSeatIds.length) {
          throw new AppError(404, 'SEAT_NOT_FOUND', 'One or more seats do not exist or are disabled');
        }

        const tierIds = [...new Set(seats.map((s) => s.tierId.toString()))];
        const tiers = await TicketTier.find({ _id: { $in: tierIds } })
          .session(session)
          .lean();
        const tierMap = new Map(tiers.map((t) => [t._id.toString(), t]));

        const subtotalPaise = seats.reduce((sum, s) => {
          const tier = tierMap.get(s.tierId.toString());
          return sum + (tier?.pricePaise ?? 0);
        }, 0);

        let discountPaise = 0;
        let promoCodeId: Types.ObjectId | undefined;
        if (input.promoCode) {
          const promo = await PromoCode.findOne({
            eventId: event._id,
            code: input.promoCode.toUpperCase().trim(),
            isActive: true,
          }).session(session);
          if (
            !promo ||
            promo.usedCount >= promo.maxUses ||
            (promo.expiresAt && promo.expiresAt <= now)
          ) {
            throw new AppError(400, 'INVALID_PROMO_CODE', 'Promo code is invalid or expired');
          }
          discountPaise = calculatePromoDiscount(subtotalPaise, promo.discountType, promo.value);
          promoCodeId = promo._id;
        }

        const totalPaise = Math.max(0, subtotalPaise - discountPaise);

        // Supersede previous active hold by the same user on this event
        let prevHoldId: Types.ObjectId | null = null;
        if (existingUserHold) {
          const prev = await Hold.findOneAndUpdate(
            { _id: existingUserHold._id, status: 'ACTIVE' },
            { $set: { status: 'SUPERSEDED' } },
            { session, new: true },
          );
          if (prev) {
            prevHoldId = prev._id;
            releasedOldSeats = prev.seatIds
              .map((s) => s.toString())
              .filter((id) => !uniqueSeatIds.includes(id));

            if (releasedOldSeats.length > 0) {
              await Seat.updateMany(
                {
                  _id: { $in: releasedOldSeats.map((id) => new Types.ObjectId(id)) },
                  currentHoldId: prev._id,
                },
                { $set: { status: 'AVAILABLE', currentHoldId: null, holdExpiresAt: null } },
                { session },
              );
            }
          }
        }

        const [hold] = await Hold.create(
          [
            {
              userId: new Types.ObjectId(input.userId),
              eventId: event._id,
              inventoryMode: 'SEATED',
              seatIds: seatObjectIds,
              gaItems: [],
              promoCodeId,
              subtotalPaise,
              discountPaise,
              totalPaise,
              status: 'ACTIVE',
              expiresAt,
            },
          ],
          { session },
        );

        const allowedHoldFilter: Record<string, unknown>[] = [
          { status: 'AVAILABLE' },
          { status: 'HELD', holdExpiresAt: { $lte: now } },
        ];
        if (prevHoldId) {
          allowedHoldFilter.push({ status: 'HELD', currentHoldId: prevHoldId });
        }

        const updateRes = await Seat.updateMany(
          {
            _id: { $in: seatObjectIds },
            eventId: event._id,
            isDisabled: false,
            $or: allowedHoldFilter,
          },
          {
            $set: {
              status: 'HELD',
              currentHoldId: hold._id,
              holdExpiresAt: expiresAt,
            },
          },
          { session },
        );

        if (updateRes.modifiedCount !== uniqueSeatIds.length) {
          throw new AppError(
            409,
            'SEAT_UNAVAILABLE',
            'One or more selected seats were just claimed by someone else',
          );
        }

        createdHold = hold;
      });
    } catch (err) {
      await releaseRedisSeatLocks(input.eventId, newlyAcquiredForRollback, input.userId);
      // Map MongoDB WriteConflict (112) under heavy concurrency to 409 Conflict
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 112
      ) {
        throw new AppError(409, 'SEAT_UNAVAILABLE', 'Seat contention detected, please retry');
      }
      throw err;
    } finally {
      await session.endSession();
    }

    if (releasedOldSeats.length > 0) {
      await releaseRedisSeatLocks(input.eventId, releasedOldSeats, input.userId);
      emitEventUpdate(input.eventId, 'seat:updated', {
        eventId: input.eventId,
        seats: releasedOldSeats.map((seatId) => ({ seatId, status: 'AVAILABLE', holdId: null })),
      });
    }
    if (existingUserHold) {
      await cancelScheduledHoldExpiry(existingUserHold._id.toString());
    }

    await scheduleHoldExpiry(createdHold._id.toString(), input.eventId, ttlMs);
    emitEventUpdate(input.eventId, 'seat:updated', {
      eventId: input.eventId,
      seats: uniqueSeatIds.map((seatId) => ({
        seatId,
        status: 'HELD',
        holdId: createdHold._id.toString(),
        holdExpiresAt: expiresAt.toISOString(),
      })),
    });

    return createdHold;
  }

  // General Admission (GA) mode
  const gaItemsInput = input.gaItems || [];
  const totalQty = gaItemsInput.reduce((s, item) => s + item.qty, 0);
  if (gaItemsInput.length === 0 || totalQty <= 0) {
    throw new AppError(400, 'NO_TICKETS_SELECTED', 'Select at least one ticket');
  }
  if (totalQty > env.MAX_SEATS_PER_HOLD) {
    throw new AppError(
      400,
      'MAX_SEATS_EXCEEDED',
      `You can hold at most ${env.MAX_SEATS_PER_HOLD} tickets per order`,
    );
  }

  const session = await mongoose.startSession();
  let createdHold!: IHold;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      if (existingUserHold) {
        const prev = await Hold.findOneAndUpdate(
          { _id: existingUserHold._id, status: 'ACTIVE' },
          { $set: { status: 'SUPERSEDED' } },
          { session, new: true },
        );
        if (prev) {
          for (const item of prev.gaItems) {
            await TicketTier.updateOne(
              { _id: item.tierId, heldCount: { $gte: item.qty } },
              { $inc: { heldCount: -item.qty } },
              { session },
            );
          }
        }
      }

      const resolvedItems: Array<{ tierId: Types.ObjectId; qty: number; unitPricePaise: number }> = [];
      let subtotalPaise = 0;

      for (const item of gaItemsInput) {
        const tier = await TicketTier.findOneAndUpdate(
          {
            _id: new Types.ObjectId(item.tierId),
            eventId: event._id,
            $expr: {
              $lte: [{ $add: ['$soldCount', '$heldCount', item.qty] }, '$capacity'],
            },
          },
          { $inc: { heldCount: item.qty } },
          { new: true, session },
        );

        if (!tier) {
          throw new AppError(409, 'TIER_SOLD_OUT', 'Not enough tickets remaining in selected tier');
        }

        subtotalPaise += tier.pricePaise * item.qty;
        resolvedItems.push({
          tierId: tier._id,
          qty: item.qty,
          unitPricePaise: tier.pricePaise,
        });
      }

      let discountPaise = 0;
      let promoCodeId: Types.ObjectId | undefined;
      if (input.promoCode) {
        const promo = await PromoCode.findOne({
          eventId: event._id,
          code: input.promoCode.toUpperCase().trim(),
          isActive: true,
        }).session(session);
        if (!promo || promo.usedCount >= promo.maxUses || (promo.expiresAt && promo.expiresAt <= now)) {
          throw new AppError(400, 'INVALID_PROMO_CODE', 'Promo code is invalid or expired');
        }
        discountPaise = calculatePromoDiscount(subtotalPaise, promo.discountType, promo.value);
        promoCodeId = promo._id;
      }

      const [hold] = await Hold.create(
        [
          {
            userId: new Types.ObjectId(input.userId),
            eventId: event._id,
            inventoryMode: 'GA',
            seatIds: [],
            gaItems: resolvedItems,
            promoCodeId,
            subtotalPaise,
            discountPaise,
            totalPaise: Math.max(0, subtotalPaise - discountPaise),
            status: 'ACTIVE',
            expiresAt,
          },
        ],
        { session },
      );
      createdHold = hold;
    });
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 112
    ) {
      throw new AppError(409, 'TIER_SOLD_OUT', 'Ticket contention detected, please retry');
    }
    throw err;
  } finally {
    await session.endSession();
  }

  if (existingUserHold) {
    await cancelScheduledHoldExpiry(existingUserHold._id.toString());
  }
  await scheduleHoldExpiry(createdHold._id.toString(), input.eventId, ttlMs);

  const tiers = await TicketTier.find({ eventId: event._id }).lean();
  emitEventUpdate(input.eventId, 'tier:updated', {
    eventId: input.eventId,
    tiers: tiers.map((t) => ({
      tierId: t._id.toString(),
      available: Math.max(0, t.capacity - t.soldCount - t.heldCount),
    })),
  });

  return createdHold;
}

export async function releaseHold(holdId: string, userId: string): Promise<void> {
  const session = await mongoose.startSession();
  let releasedHold: IHold | null = null;

  try {
    await session.withTransaction(async () => {
      const hold = await Hold.findOneAndUpdate(
        { _id: holdId, userId: new Types.ObjectId(userId), status: 'ACTIVE' },
        { $set: { status: 'RELEASED' } },
        { new: true, session },
      );
      if (!hold) {
        throw new AppError(404, 'HOLD_NOT_FOUND', 'Active hold not found');
      }
      releasedHold = hold;

      if (hold.inventoryMode === 'SEATED' && hold.seatIds.length > 0) {
        await Seat.updateMany(
          { _id: { $in: hold.seatIds }, currentHoldId: hold._id, status: 'HELD' },
          { $set: { status: 'AVAILABLE', currentHoldId: null, holdExpiresAt: null } },
          { session },
        );
      } else if (hold.inventoryMode === 'GA') {
        for (const item of hold.gaItems) {
          await TicketTier.updateOne(
            { _id: item.tierId, heldCount: { $gte: item.qty } },
            { $inc: { heldCount: -item.qty } },
            { session },
          );
        }
      }
    });
  } finally {
    await session.endSession();
  }

  const h = releasedHold!;
  const eventIdStr = h.eventId.toString();
  await cancelScheduledHoldExpiry(holdId);

  if (h.inventoryMode === 'SEATED' && h.seatIds.length > 0) {
    const seatIdStrs = h.seatIds.map((s) => s.toString());
    await forceDeleteRedisSeatLocks(eventIdStr, seatIdStrs);
    emitEventUpdate(eventIdStr, 'seat:updated', {
      eventId: eventIdStr,
      seats: seatIdStrs.map((seatId) => ({ seatId, status: 'AVAILABLE', holdId: null })),
    });
  } else {
    const tiers = await TicketTier.find({ eventId: h.eventId }).lean();
    emitEventUpdate(eventIdStr, 'tier:updated', {
      eventId: eventIdStr,
      tiers: tiers.map((t) => ({
        tierId: t._id.toString(),
        available: Math.max(0, t.capacity - t.soldCount - t.heldCount),
      })),
    });
  }

  await enqueueWaitlistCascade({ eventId: eventIdStr });
}
