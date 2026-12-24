import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { closeRedisClient, getRedisClient } from '../config/redis.js';
import {
  Booking,
  Event,
  Hold,
  OrganizerProfile,
  Refund,
  Seat,
  Ticket,
  TicketTier,
  User,
  WebhookEvent,
} from '../models/index.js';
import { setRazorpayGatewayForTest, type RazorpayGateway } from '../services/razorpay.client.js';
import { signAccessToken, signTicketQr } from '../utils/crypto.js';

const TEST_DB_URI =
  process.env.TEST_MONGODB_URI ||
  'mongodb://localhost:27017/gather_test?replicaSet=rs0&directConnection=true';

describe('Gather Correctness & Concurrency Invariants', () => {
  const app = createApp();
  const refundSpy = vi.fn(async ({ paymentId, amountPaise }) => ({
    id: `rfnd_test_${paymentId}`,
    payment_id: paymentId,
    amount: amountPaise ?? 0,
    status: 'processed',
  }));

  let organizerId: string;
  let organizerToken: string;
  let eventId: string;
  let eventSlug: string;
  let seatId: string;
  let secondSeatId: string;

  beforeAll(async () => {
    await connectDb(TEST_DB_URI);
    const mockGateway: RazorpayGateway = {
      createOrder: async ({ amountPaise, receipt }) => ({
        id: `order_test_${receipt}`,
        amount: amountPaise,
        currency: 'INR',
        receipt,
      }),
      refundPayment: refundSpy,
    };
    setRazorpayGatewayForTest(mockGateway);
  });

  afterAll(async () => {
    setRazorpayGatewayForTest(null);
    await closeRedisClient();
    await disconnectDb();
  });

  beforeEach(async () => {
    refundSpy.mockClear();
    const redis = getRedisClient();
    await redis.flushdb();

    await Promise.all([
      User.deleteMany({}),
      OrganizerProfile.deleteMany({}),
      Event.deleteMany({}),
      TicketTier.deleteMany({}),
      Seat.deleteMany({}),
      Hold.deleteMany({}),
      Booking.deleteMany({}),
      Ticket.deleteMany({}),
      Refund.deleteMany({}),
      WebhookEvent.deleteMany({}),
    ]);

    const passwordHash = await bcrypt.hash('Password123!', 6);
    const organizer = await User.create({
      name: 'Test Organizer',
      email: 'org@test.local',
      passwordHash,
      role: 'organizer',
    });
    organizerId = organizer._id.toString();
    organizerToken = signAccessToken({
      sub: organizerId,
      email: organizer.email,
      role: 'organizer',
      name: organizer.name,
    });
    await OrganizerProfile.create({
      userId: organizer._id,
      displayName: 'Test Collective',
      bio: 'Concurrency testing collective',
      status: 'APPROVED',
    });

    const event = await Event.create({
      organizerId: organizer._id,
      title: 'Concurrency Stress Concert',
      slug: 'concurrency-stress-concert',
      description: 'Testing 100 concurrent seat requests',
      category: 'Music',
      city: 'Bengaluru',
      venue: 'Test Arena',
      coverImage: { url: 'https://example.com/cover.jpg' },
      inventoryMode: 'SEATED',
      status: 'PUBLISHED',
      startTime: new Date(Date.now() + 72 * 3600 * 1000),
      endTime: new Date(Date.now() + 76 * 3600 * 1000),
      totalCapacity: 2,
      minPricePaise: 150000,
    });
    eventId = event._id.toString();
    eventSlug = event.slug;

    const tier = await TicketTier.create({
      eventId: event._id,
      name: 'VIP Front',
      pricePaise: 150000,
      capacity: 2,
    });

    const [s1, s2] = await Seat.insertMany([
      {
        eventId: event._id,
        tierId: tier._id,
        section: 'VIP',
        row: 'A',
        number: 1,
        label: 'VIP · A-1',
        status: 'AVAILABLE',
      },
      {
        eventId: event._id,
        tierId: tier._id,
        section: 'VIP',
        row: 'A',
        number: 2,
        label: 'VIP · A-2',
        status: 'AVAILABLE',
      },
    ]);
    seatId = s1._id.toString();
    secondSeatId = s2._id.toString();
  });

  async function createAttendeeAndToken(index: number) {
    const user = await User.create({
      name: `Attendee ${index}`,
      email: `attendee_${index}@test.local`,
      passwordHash: 'hash',
      role: 'attendee',
    });
    const token = signAccessToken({
      sub: user._id.toString(),
      email: user.email,
      role: 'attendee',
      name: user.name,
    });
    return { user, token };
  }

  function signWebhook(body: object): { raw: string; signature: string } {
    const raw = JSON.stringify(body);
    const signature = crypto
      .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
      .update(raw)
      .digest('hex');
    return { raw, signature };
  }

  it('100 simultaneous requests for one seat yield exactly 1 booking and 99 rejections', async () => {
    const users = await Promise.all(
      Array.from({ length: 100 }, (_, i) => createAttendeeAndToken(i)),
    );

    const holdResponses = await Promise.all(
      users.map(({ token }) =>
        request(app)
          .post('/api/v1/holds')
          .set('Authorization', `Bearer ${token}`)
          .send({ eventId, seatIds: [seatId] }),
      ),
    );

    const successes = holdResponses.filter((r) => r.status === 201);
    const conflicts = holdResponses.filter((r) => r.status === 409);

    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(99);

    const winnerIdx = holdResponses.findIndex((r) => r.status === 201);
    const winnerToken = users[winnerIdx].token;
    const winningHoldId = successes[0].body.hold.id as string;

    const orderRes = await request(app)
      .post('/api/v1/payments/create-order')
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({ holdId: winningHoldId });
    expect(orderRes.status).toBe(200);
    const orderId = orderRes.body.order.razorpayOrderId as string;
    const paymentId = 'pay_winner_100_test';
    const paymentSig = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: paymentSig,
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.booking.status).toBe('CONFIRMED');

    const totalBookings = await Booking.countDocuments({ eventId, status: 'CONFIRMED' });
    const activeTickets = await Ticket.countDocuments({
      eventId,
      seatId: new mongoose.Types.ObjectId(seatId),
    });
    expect(totalBookings).toBe(1);
    expect(activeTickets).toBe(1);
  });

  it('expired holds free the seat even if the cleanup job has not run', async () => {
    const u1 = await createAttendeeAndToken(1);
    const u2 = await createAttendeeAndToken(2);

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ eventId, seatIds: [seatId] });
    expect(holdRes.status).toBe(201);
    const holdId = holdRes.body.hold.id as string;

    // Simulate a late BullMQ cleanup job: expire timestamps directly without running worker
    const past = new Date(Date.now() - 60_000);
    await Hold.updateOne({ _id: holdId }, { $set: { expiresAt: past } });
    await Seat.updateOne({ _id: seatId }, { $set: { holdExpiresAt: past } });
    await getRedisClient().flushdb();

    // Public/event availability must immediately report the seat AVAILABLE
    const detailRes = await request(app).get(`/api/v1/events/${eventSlug}`);
    expect(detailRes.status).toBe(200);
    const targetSeat = detailRes.body.seats.find((s: { id: string }) => s.id === seatId);
    expect(targetSeat.status).toBe('AVAILABLE');

    // User 2 must be able to claim the seat right away
    const u2HoldRes = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({ eventId, seatIds: [seatId] });
    expect(u2HoldRes.status).toBe(201);
  });

  it('verifies Razorpay webhooks and processes duplicate deliveries idempotently', async () => {
    const u1 = await createAttendeeAndToken(1);
    const holdRes = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ eventId, seatIds: [secondSeatId] });
    const holdId = holdRes.body.hold.id as string;

    const orderRes = await request(app)
      .post('/api/v1/payments/create-order')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ holdId });
    const orderId = orderRes.body.order.razorpayOrderId as string;

    // Invalid signature must fail
    const badRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'bad_sig')
      .send(JSON.stringify({ event: 'payment.captured' }));
    expect(badRes.status).toBe(400);

    const webhookPayload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_idem_001',
            order_id: orderId,
            status: 'captured',
          },
        },
      },
    };
    const { raw, signature } = signWebhook(webhookPayload);

    const deliveries = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post('/api/v1/webhooks/razorpay')
          .set('Content-Type', 'application/json')
          .set('x-razorpay-signature', signature)
          .set('x-razorpay-event-id', 'evt_idem_001')
          .send(raw),
      ),
    );

    expect(deliveries.every((d) => d.status === 200)).toBe(true);
    expect(await Booking.countDocuments({ razorpayPaymentId: 'pay_idem_001' })).toBe(1);
    expect(await Ticket.countDocuments({ eventId })).toBe(1);
  });

  it('auto-refunds a late payment if the seat was already booked after hold expiry', async () => {
    const u1 = await createAttendeeAndToken(1);
    const u2 = await createAttendeeAndToken(2);

    const h1 = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ eventId, seatIds: [seatId] });
    const order1 = await request(app)
      .post('/api/v1/payments/create-order')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ holdId: h1.body.hold.id });
    const orderId1 = order1.body.order.razorpayOrderId as string;

    // Expire User 1's hold
    const past = new Date(Date.now() - 60_000);
    await Hold.updateOne({ _id: h1.body.hold.id }, { $set: { expiresAt: past } });
    await Seat.updateOne({ _id: seatId }, { $set: { holdExpiresAt: past } });
    await getRedisClient().flushdb();

    // User 2 acquires and books the seat
    const h2 = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({ eventId, seatIds: [seatId] });
    expect(h2.status).toBe(201);
    const order2 = await request(app)
      .post('/api/v1/payments/create-order')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({ holdId: h2.body.hold.id });
    const orderId2 = order2.body.order.razorpayOrderId as string;

    const sig2 = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
      .update(`${orderId2}|pay_u2_wins`)
      .digest('hex');
    const verify2 = await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${u2.token}`)
      .send({
        razorpayOrderId: orderId2,
        razorpayPaymentId: 'pay_u2_wins',
        razorpaySignature: sig2,
      });
    expect(verify2.status).toBe(200);
    expect(verify2.body.booking.status).toBe('CONFIRMED');

    // Now User 1's late Razorpay webhook arrives
    const lateWebhook = signWebhook({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_u1_late',
            order_id: orderId1,
            status: 'captured',
          },
        },
      },
    });
    const lateRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', lateWebhook.signature)
      .set('x-razorpay-event-id', 'evt_late_001')
      .send(lateWebhook.raw);

    expect(lateRes.status).toBe(200);
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(refundSpy).toHaveBeenCalledWith(
      expect.objectContaining({ paymentId: 'pay_u1_late', amountPaise: 150000 }),
    );

    const lateBooking = await Booking.findOne({ razorpayPaymentId: 'pay_u1_late' }).lean();
    expect(lateBooking?.status).toBe('REFUNDED_HOLD_EXPIRED');
    expect(await Ticket.countDocuments({ seatId: new mongoose.Types.ObjectId(seatId) })).toBe(1);
  });

  it('allows a ticket to be checked in only once under concurrent scan requests', async () => {
    const u1 = await createAttendeeAndToken(1);
    const holdRes = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ eventId, seatIds: [seatId] });
    const orderRes = await request(app)
      .post('/api/v1/payments/create-order')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ holdId: holdRes.body.hold.id });
    const orderId = orderRes.body.order.razorpayOrderId as string;

    const sig = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|pay_checkin_001`)
      .digest('hex');
    await request(app)
      .post('/api/v1/payments/verify')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_checkin_001',
        razorpaySignature: sig,
      });

    const ticket = await Ticket.findOne({ eventId }).lean();
    expect(ticket).toBeTruthy();
    const qrPayload = signTicketQr(
      ticket!._id.toString(),
      eventId,
      ticket!.ticketCode,
      ticket!.qrNonce,
    );

    const scanResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(`/api/v1/organizer/events/${eventId}/check-in`)
          .set('Authorization', `Bearer ${organizerToken}`)
          .send({ qrPayload }),
      ),
    );

    const admitted = scanResults.filter((r) => r.body.outcome === 'ADMITTED');
    const alreadyUsed = scanResults.filter((r) => r.body.outcome === 'ALREADY_USED');

    expect(admitted).toHaveLength(1);
    expect(alreadyUsed).toHaveLength(9);
  });
});
