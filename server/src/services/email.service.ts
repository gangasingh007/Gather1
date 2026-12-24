import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { env } from '../config/env.js';

export async function sendEmailDirect(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  if (env.RESEND_API_KEY) {
    const resend = new Resend(env.RESEND_API_KEY);
    await resend.emails.send({
      from: env.EMAIL_FROM,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return;
  }

  if (env.NODE_ENV === 'test') {
    return;
  }

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: false,
  });

  await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: params.to,
    subject: params.subject,
    html: params.html,
    text: params.text,
  });
}

export function renderBookingConfirmationEmail(params: {
  attendeeName: string;
  eventTitle: string;
  venue: string;
  startTime: Date;
  bookingCode: string;
  ticketCodes: string[];
  totalPaise: number;
}): { subject: string; html: string; text: string } {
  const inr = (params.totalPaise / 100).toFixed(2);
  const subject = `Confirmed: ${params.eventTitle} [${params.bookingCode}]`;
  const text = [
    `Hi ${params.attendeeName},`,
    `Your booking ${params.bookingCode} for ${params.eventTitle} is confirmed.`,
    `Venue: ${params.venue}`,
    `Starts: ${params.startTime.toUTCString()}`,
    `Total Paid: INR ${inr}`,
    `Tickets: ${params.ticketCodes.join(', ')}`,
  ].join('\n');

  const html = `
  <div style="font-family: Rubik, Arial, sans-serif; background:#1f1633; color:#ffffff; padding:32px;">
    <div style="max-width:560px; margin:0 auto; background:#ffffff; color:#1f1633; border-radius:12px; padding:24px;">
      <p style="font-size:12px; font-weight:700; letter-spacing:1px; text-transform:uppercase; color:#6a5fc1;">GATHER PASS CONFIRMATION</p>
      <h1 style="margin:8px 0 12px; font-size:24px;">${params.eventTitle}</h1>
      <p style="margin:0 0 16px; color:#5f5a6e;">${params.venue} · ${params.startTime.toUTCString()}</p>
      <div style="background:#f0f0f0; padding:14px; border-radius:8px; margin-bottom:16px;">
        <div><strong>Booking ID:</strong> <code>${params.bookingCode}</code></div>
        <div><strong>Total Paid:</strong> INR ${inr}</div>
      </div>
      <p style="font-size:14px; font-weight:600; margin-bottom:8px;">Ticket Codes (${params.ticketCodes.length})</p>
      <ul style="font-family:Monaco, monospace; font-size:13px; padding-left:18px;">
        ${params.ticketCodes.map((c) => `<li>${c}</li>`).join('')}
      </ul>
      <p style="font-size:13px; color:#5f5a6e; margin-top:16px;">Open your Gather Bookings page to view your scannable QR passes.</p>
    </div>
  </div>`;

  return { subject, html, text };
}
