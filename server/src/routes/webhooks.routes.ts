import { Router } from 'express';
import { handleRazorpayWebhook } from '../services/payment.service.js';

export const webhooksRouter = Router();

webhooksRouter.post('/razorpay', async (req, res, next) => {
  try {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body || {}), 'utf8');

    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    const eventIdHeader = req.headers['x-razorpay-event-id'] as string | undefined;

    const outcome = await handleRazorpayWebhook({
      rawBody,
      signature,
      eventIdHeader,
    });

    res.status(200).json({ status: outcome.status });
  } catch (err) {
    next(err);
  }
});
