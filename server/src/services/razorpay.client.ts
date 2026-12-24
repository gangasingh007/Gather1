import Razorpay from 'razorpay';
import { nanoid } from 'nanoid';
import { env } from '../config/env.js';

export interface RazorpayGateway {
  createOrder(params: {
    amountPaise: number;
    currency?: string;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<{ id: string; amount: number; currency: string; receipt: string }>;
  refundPayment(params: {
    paymentId: string;
    amountPaise?: number;
    notes?: Record<string, string>;
  }): Promise<{ id: string; payment_id: string; amount: number; status: string }>;
}

const isLocalMockMode = (): boolean =>
  env.RAZORPAY_KEY_ID === 'rzp_test_local_mock' || env.NODE_ENV === 'test';

class LiveRazorpayGateway implements RazorpayGateway {
  private client: Razorpay;

  constructor() {
    this.client = new Razorpay({
      key_id: env.RAZORPAY_KEY_ID,
      key_secret: env.RAZORPAY_KEY_SECRET,
    });
  }

  async createOrder(params: {
    amountPaise: number;
    currency?: string;
    receipt: string;
    notes?: Record<string, string>;
  }) {
    const order = await this.client.orders.create({
      amount: params.amountPaise,
      currency: params.currency || 'INR',
      receipt: params.receipt,
      notes: params.notes,
    });
    return {
      id: order.id,
      amount: Number(order.amount),
      currency: order.currency,
      receipt: order.receipt || params.receipt,
    };
  }

  async refundPayment(params: {
    paymentId: string;
    amountPaise?: number;
    notes?: Record<string, string>;
  }) {
    const refund = await this.client.payments.refund(params.paymentId, {
      ...(params.amountPaise !== undefined ? { amount: params.amountPaise } : {}),
      ...(params.notes ? { notes: params.notes } : {}),
    });
    return {
      id: refund.id,
      payment_id: refund.payment_id,
      amount: Number(refund.amount ?? params.amountPaise ?? 0),
      status: refund.status ?? 'processed',
    };
  }
}

class MockRazorpayGateway implements RazorpayGateway {
  async createOrder(params: {
    amountPaise: number;
    currency?: string;
    receipt: string;
  }) {
    return {
      id: `order_mock_${nanoid(14)}`,
      amount: params.amountPaise,
      currency: params.currency || 'INR',
      receipt: params.receipt,
    };
  }

  async refundPayment(params: { paymentId: string; amountPaise?: number }) {
    return {
      id: `rfnd_mock_${nanoid(14)}`,
      payment_id: params.paymentId,
      amount: params.amountPaise ?? 0,
      status: 'processed',
    };
  }
}

let activeGateway: RazorpayGateway | null = null;

export function getRazorpayGateway(): RazorpayGateway {
  if (activeGateway) return activeGateway;
  activeGateway = isLocalMockMode() ? new MockRazorpayGateway() : new LiveRazorpayGateway();
  return activeGateway;
}

export function setRazorpayGatewayForTest(gateway: RazorpayGateway | null): void {
  activeGateway = gateway;
}
