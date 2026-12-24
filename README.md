# Gather

Live event discovery, real-time seat holds, idempotent Razorpay checkout, and cryptographically signed QR check-in.

## Stack
- **Frontend:** Next.js (App Router), React 19, TypeScript, Tailwind CSS v4 (`DESIGN.md` tokens), `lucide-react`, Socket.IO client, `qrcode.react`
- **Backend:** Node.js, Express, TypeScript, Zod, Mongoose, Socket.IO (`@socket.io/redis-adapter`), BullMQ
- **Infrastructure:** MongoDB 7 (Replica Set `rs0`), Redis 7, Mailpit, Docker Compose
- **Payments:** Razorpay (Test Mode + raw-body HMAC webhooks)

## Architecture & Correctness Guarantees
1. **Zero Double-Bookings (100-Request Contention Guarantee):** Dual-layer enforcement using an atomic Redis Lua gate (`SET NX PX` per seat) paired with MongoDB transactions, conditional status/expiry writes, and a partial unique index `{ eventId, seatId }` on active `Ticket` documents.
2. **Timer-Independent Expiry:** Both availability reads and hold/booking writes evaluate `holdExpiresAt <= now` directly in MongoDB so seats become available immediately even if a BullMQ `hold-expiry` job runs late.
3. **Verified & Idempotent Webhooks:** `POST /api/v1/webhooks/razorpay` mounts `express.raw` before `express.json`, validates `x-razorpay-signature` via `crypto.timingSafeEqual`, and deduplicates via `WebhookEvent` + unique `Booking.razorpayPaymentId`.
4. **Late-Payment Recovery & Auto-Refund:** If a payment arrives after hold expiry, the confirmation transaction attempts atomic re-acquisition; if another user already claimed the seat, an automatic Razorpay refund is issued and the booking is marked `REFUNDED_HOLD_EXPIRED`.
5. **Single-Use QR Check-In:** Signed QR payloads are verified via HMAC-SHA256 and admitted with an atomic `VALID -> CHECKED_IN` update.

## Local Quickstart

```bash
cp .env.example .env
docker compose up -d mongo redis mailpit

# Install dependencies
npm install
cd server && npm install

# Seed Admin, Organizer, Attendee & Sample Events
cd server && npm run seed

# Start backend (API + BullMQ workers) & frontend
cd server && npm run dev
npm run dev
```

## Verification

```bash
# Backend typecheck, build, and Vitest concurrency/payment/check-in suite
cd server && npm run typecheck && npm run build && npm test

# Frontend typecheck and production build
npm run typecheck && npm run build
```
