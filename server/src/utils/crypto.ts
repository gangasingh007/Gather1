import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export type UserRole = 'attendee' | 'organizer' | 'admin';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  name: string;
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
}

export function signRefreshToken(payload: RefreshTokenPayload): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d`,
  });
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export interface QrPayload {
  t: string; // ticketId
  e: string; // eventId
  c: string; // ticketCode
  sig: string; // HMAC-SHA256 hex
}

export function signTicketQr(ticketId: string, eventId: string, ticketCode: string, nonce: string): string {
  const sig = crypto
    .createHmac('sha256', env.QR_SIGNING_SECRET)
    .update(`${ticketId}:${eventId}:${ticketCode}:${nonce}`)
    .digest('hex');

  const payload: QrPayload = { t: ticketId, e: eventId, c: ticketCode, sig };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function parseAndVerifyTicketQrSignature(
  encodedOrJson: string,
  expectedNonceLookup: (ticketId: string) => Promise<{ eventId: string; ticketCode: string; nonce: string } | null>,
): Promise<{ valid: boolean; ticketId?: string; eventId?: string; ticketCode?: string }> {
  return (async () => {
    let parsed: Partial<QrPayload>;
    try {
      const raw = encodedOrJson.trim().startsWith('{')
        ? encodedOrJson.trim()
        : Buffer.from(encodedOrJson.trim(), 'base64url').toString('utf8');
      parsed = JSON.parse(raw) as Partial<QrPayload>;
    } catch {
      return { valid: false };
    }

    if (!parsed.t || !parsed.e || !parsed.c || !parsed.sig) {
      return { valid: false };
    }

    const record = await expectedNonceLookup(parsed.t);
    if (!record) return { valid: false };

    const expectedSig = crypto
      .createHmac('sha256', env.QR_SIGNING_SECRET)
      .update(`${parsed.t}:${record.eventId}:${record.ticketCode}:${record.nonce}`)
      .digest('hex');

    const sigBuf = Buffer.from(parsed.sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false };
    }

    if (record.eventId !== parsed.e || record.ticketCode !== parsed.c) {
      return { valid: false };
    }

    return { valid: true, ticketId: parsed.t, eventId: parsed.e, ticketCode: parsed.c };
  })();
}

export function verifyRazorpayCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: string,
): boolean {
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayWebhookSignature(rawBody: Buffer, signature: string): boolean {
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
