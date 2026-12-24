import { Router } from 'express';
import { z } from 'zod';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  createOrderForHold,
  verifyAndConfirmClientPayment,
} from '../services/payment.service.js';

export const paymentsRouter = Router();

const createOrderSchema = z.object({
  holdId: z.string().min(1),
});

const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
});

paymentsRouter.post('/create-order', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createOrderSchema.parse(req.body);
    const order = await createOrderForHold(body.holdId, req.user!.sub);
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.post('/verify', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = verifyPaymentSchema.parse(req.body);
    const result = await verifyAndConfirmClientPayment({
      userId: req.user!.sub,
      razorpayOrderId: body.razorpayOrderId,
      razorpayPaymentId: body.razorpayPaymentId,
      razorpaySignature: body.razorpaySignature,
    });

    res.json({
      alreadyProcessed: result.alreadyProcessed,
      autoRefunded: result.autoRefunded,
      booking: {
        id: result.booking._id.toString(),
        bookingCode: result.booking.bookingCode,
        status: result.booking.status,
        totalPaise: result.booking.totalPaise,
      },
      tickets: result.tickets.map((t) => ({
        id: t._id.toString(),
        ticketCode: t.ticketCode,
        seatLabel: t.seatLabel,
        status: t.status,
        qrPayload: t.qrPayload,
      })),
    });
  } catch (err) {
    next(err);
  }
});
