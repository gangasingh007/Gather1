import { Types } from 'mongoose';
import { AuditLog, Event, Ticket, User } from '../models/index.js';
import { emitOrganizerOpsUpdate } from '../socket/emitter.js';
import { parseAndVerifyTicketQrSignature } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export type CheckInOutcome = 'ADMITTED' | 'ALREADY_USED' | 'INVALID';

export interface CheckInResult {
  outcome: CheckInOutcome;
  message: string;
  ticketCode?: string;
  seatLabel?: string;
  attendeeName?: string;
  checkedInAt?: string;
}

export async function checkInTicket(params: {
  eventId: string;
  organizerUserId: string;
  organizerRole: string;
  qrPayload?: string;
  ticketCode?: string;
}): Promise<CheckInResult> {
  const event = await Event.findById(params.eventId).lean();
  if (!event) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found');
  }
  if (
    params.organizerRole !== 'admin' &&
    event.organizerId.toString() !== params.organizerUserId
  ) {
    throw new AppError(403, 'FORBIDDEN', 'Only the event organizer can check in tickets');
  }

  let targetTicketId: string | null = null;

  if (params.qrPayload) {
    const verification = await parseAndVerifyTicketQrSignature(params.qrPayload, async (id) => {
      if (!Types.ObjectId.isValid(id)) return null;
      const doc = await Ticket.findById(id).select('eventId ticketCode qrNonce').lean();
      if (!doc) return null;
      return {
        eventId: doc.eventId.toString(),
        ticketCode: doc.ticketCode,
        nonce: doc.qrNonce,
      };
    });

    if (!verification.valid || verification.eventId !== params.eventId || !verification.ticketId) {
      return {
        outcome: 'INVALID',
        message: 'Invalid or forged QR code for this event',
      };
    }
    targetTicketId = verification.ticketId;
  } else if (params.ticketCode) {
    const doc = await Ticket.findOne({
      eventId: event._id,
      ticketCode: params.ticketCode.trim().toUpperCase(),
    })
      .select('_id')
      .lean();
    if (!doc) {
      return { outcome: 'INVALID', message: 'Ticket code not found for this event' };
    }
    targetTicketId = doc._id.toString();
  } else {
    throw new AppError(400, 'MISSING_QR_OR_CODE', 'Provide qrPayload or ticketCode');
  }

  const now = new Date();
  // Atomic state transition VALID -> CHECKED_IN guarantees single-use check-in under concurrent scans
  const admitted = await Ticket.findOneAndUpdate(
    {
      _id: new Types.ObjectId(targetTicketId),
      eventId: event._id,
      status: 'VALID',
    },
    {
      $set: {
        status: 'CHECKED_IN',
        checkedInAt: now,
        checkedInBy: new Types.ObjectId(params.organizerUserId),
      },
    },
    { new: true },
  ).lean();

  if (admitted) {
    const attendee = await User.findById(admitted.userId).select('name').lean();
    await AuditLog.create({
      actorId: new Types.ObjectId(params.organizerUserId),
      actorRole: params.organizerRole,
      action: 'TICKET_CHECKED_IN',
      targetType: 'Ticket',
      targetId: admitted._id.toString(),
      metadata: { eventId: params.eventId, ticketCode: admitted.ticketCode },
    });

    emitOrganizerOpsUpdate(params.eventId, 'ops:checkin', {
      ticketId: admitted._id.toString(),
      ticketCode: admitted.ticketCode,
      checkedInAt: now.toISOString(),
    });

    return {
      outcome: 'ADMITTED',
      message: 'Pass verified. Admit attendee.',
      ticketCode: admitted.ticketCode,
      seatLabel: admitted.seatLabel,
      attendeeName: attendee?.name,
      checkedInAt: now.toISOString(),
    };
  }

  const existing = await Ticket.findOne({
    _id: new Types.ObjectId(targetTicketId),
    eventId: event._id,
  }).lean();

  if (!existing || existing.status === 'CANCELLED') {
    return {
      outcome: 'INVALID',
      message: existing?.status === 'CANCELLED' ? 'Ticket has been cancelled' : 'Ticket not found',
      ticketCode: existing?.ticketCode,
    };
  }

  return {
    outcome: 'ALREADY_USED',
    message: 'This ticket has already been checked in',
    ticketCode: existing.ticketCode,
    seatLabel: existing.seatLabel,
    checkedInAt: existing.checkedInAt?.toISOString(),
  };
}
