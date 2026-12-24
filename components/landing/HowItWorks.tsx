import { Lock, QrCode, Radio } from 'lucide-react';

const STEPS = [
  {
    step: '01',
    title: 'Lock seats atomically',
    description:
      'Pick exact seats on a live map or choose a general admission tier. Redis Lua scripts and MongoDB transactions lock your inventory for 10 minutes.',
    icon: Lock,
  },
  {
    step: '02',
    title: 'Pay with idempotent safety',
    description:
      'Checkout on a crisp light canvas via Razorpay. Duplicate webhooks are ignored and late payments after expiry auto-refund if someone else claimed the seat.',
    icon: Radio,
  },
  {
    step: '03',
    title: 'Walk in with signed QR passes',
    description:
      'Every seat receives an individual HMAC-SHA256 signed QR ticket. Door scanners atomically admit each pass once—never twice.',
    icon: QrCode,
  },
];

export function HowItWorks() {
  return (
    <section className="bg-canvas-light px-4 py-12 text-ink md:px-6 md:py-24">
      <div className="mx-auto max-w-[1152px]">
        <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-violet">
          HOW IT WORKS
        </p>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.2]">
          Built like a booking engine, not a brochure.
        </h2>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-[12px] border border-hairline-cloud bg-white p-6 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.06)]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[14px] font-bold text-accent-violet">
                    STEP {item.step}
                  </span>
                  <Icon className="h-5 w-5 text-ink" />
                </div>
                <h3 className="mt-5 text-[20px] font-semibold leading-[1.25]">{item.title}</h3>
                <p className="mt-3 text-[16px] leading-[1.6] text-muted-light">{item.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
