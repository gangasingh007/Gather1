const QUOTES = [
  {
    quote:
      'We opened 400 front-row seats at noon and didn’t get a single support email about double-charged carts.',
    author: 'Kira Vance',
    role: 'Midnight Signal Collective',
  },
  {
    quote:
      'Two volunteers scanned the same VIP pass at separate doors—one saw Admitted, the other immediately saw Already Used.',
    author: 'Dev Patel',
    role: 'Foundry Systems Summit',
  },
  {
    quote:
      'The 10-minute Monaco countdown and automatic late-payment refund saved us hours of manual Razorpay reconciliation.',
    author: 'Ananya Rao',
    role: 'Stagecraft Bengaluru',
  },
];

export function Testimonials() {
  return (
    <section className="bg-canvas-dark px-4 py-12 text-white md:px-6 md:py-24">
      <div className="mx-auto max-w-[1152px]">
        <p className="text-[14px] font-bold uppercase tracking-[0.2px] text-accent-pink">
          FIELD NOTES
        </p>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.2]">
          Trusted when doors open.
        </h2>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {QUOTES.map((q) => (
            <figure
              key={q.author}
              className="flex flex-col justify-between rounded-[12px] border border-hairline-violet bg-night p-6"
            >
              <blockquote className="text-[16px] leading-[1.6] text-white">
                &ldquo;{q.quote}&rdquo;
              </blockquote>
              <figcaption className="mt-6 border-t border-hairline-violet pt-4">
                <div className="font-medium text-white">{q.author}</div>
                <div className="text-[14px] text-on-dark-muted">{q.role}</div>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
