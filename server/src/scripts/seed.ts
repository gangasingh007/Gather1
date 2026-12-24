import bcrypt from 'bcryptjs';
import { connectDb, disconnectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { Event, OrganizerProfile, Seat, TicketTier, User } from '../models/index.js';

async function seed() {
  await connectDb();

  // 1. Seed Admin
  const adminHash = await bcrypt.hash(env.ADMIN_SEED_PASSWORD, 10);
  const admin = await User.findOneAndUpdate(
    { email: env.ADMIN_SEED_EMAIL.toLowerCase() },
    {
      $setOnInsert: {
        name: env.ADMIN_SEED_NAME,
        email: env.ADMIN_SEED_EMAIL.toLowerCase(),
        passwordHash: adminHash,
        role: 'admin',
      },
    },
    { upsert: true, new: true },
  );

  // 2. Seed Demo Approved Organizer
  const orgEmail = 'organizer@gather.local';
  const orgHash = await bcrypt.hash('Organizer123!', 10);
  const organizer = await User.findOneAndUpdate(
    { email: orgEmail },
    {
      $setOnInsert: {
        name: 'Kira Vance',
        email: orgEmail,
        passwordHash: orgHash,
        role: 'organizer',
      },
    },
    { upsert: true, new: true },
  );

  await OrganizerProfile.findOneAndUpdate(
    { userId: organizer._id },
    {
      $setOnInsert: {
        userId: organizer._id,
        displayName: 'Midnight Signal Collective',
        bio: 'Curating live synth, systems engineering summits, and underground electronic sets.',
        website: 'https://gather.local',
        status: 'APPROVED',
        reviewedBy: admin._id,
        reviewedAt: new Date(),
      },
    },
    { upsert: true, new: true },
  );

  // 3. Seed Demo Attendee
  const attHash = await bcrypt.hash('Attendee123!', 10);
  await User.findOneAndUpdate(
    { email: 'attendee@gather.local' },
    {
      $setOnInsert: {
        name: 'Rohan Mehta',
        email: 'attendee@gather.local',
        passwordHash: attHash,
        role: 'attendee',
      },
    },
    { upsert: true, new: true },
  );

  // 4. Seed Sample Seated & GA Events if none exist
  const existingCount = await Event.countDocuments();
  if (existingCount === 0) {
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const nextWeekEnd = new Date(nextWeek.getTime() + 4 * 60 * 60 * 1000);

    const seatedEvent = await Event.create({
      organizerId: organizer._id,
      title: 'Subharmonic Live: Modular & Laser Set',
      slug: 'subharmonic-live-modular-set',
      description:
        'An intimate late-night audio-visual performance with custom spatial audio and live-coded visuals.',
      category: 'Music',
      city: 'Bengaluru',
      venue: 'Indiranagar Soundstage 4',
      coverImage: {
        url: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=1400&q=80',
      },
      inventoryMode: 'SEATED',
      status: 'PUBLISHED',
      startTime: nextWeek,
      endTime: nextWeekEnd,
      isFeatured: true,
      minPricePaise: 120000,
      totalCapacity: 48,
    });

    const [frontTier, balconyTier] = await TicketTier.insertMany([
      {
        eventId: seatedEvent._id,
        name: 'Front Console',
        pricePaise: 240000,
        perks: ['Direct acoustic sweet spot', 'Priority door lane', 'Signed setlist zine'],
        isFeatured: true,
        capacity: 24,
      },
      {
        eventId: seatedEvent._id,
        name: 'Upper Deck',
        pricePaise: 120000,
        perks: ['Elevated sightline', 'Full stage view'],
        isFeatured: false,
        capacity: 24,
      },
    ]);

    const seatDocs: Array<Record<string, unknown>> = [];
    for (const row of ['A', 'B', 'C']) {
      for (let col = 1; col <= 8; col += 1) {
        seatDocs.push({
          eventId: seatedEvent._id,
          tierId: frontTier._id,
          section: 'Front',
          row,
          number: col,
          label: `Front · ${row}-${col}`,
          status: 'AVAILABLE',
        });
      }
    }
    for (const row of ['D', 'E', 'F']) {
      for (let col = 1; col <= 8; col += 1) {
        seatDocs.push({
          eventId: seatedEvent._id,
          tierId: balconyTier._id,
          section: 'Deck',
          row,
          number: col,
          label: `Deck · ${row}-${col}`,
          status: 'AVAILABLE',
        });
      }
    }
    await Seat.insertMany(seatDocs);

    const twoWeeks = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const gaEvent = await Event.create({
      organizerId: organizer._id,
      title: 'Distributed Systems After Hours',
      slug: 'distributed-systems-after-hours',
      description:
        'Deep-dive lightning talks on consensus, deterministic simulation testing, and low-latency queues.',
      category: 'Tech',
      city: 'Mumbai',
      venue: 'Lower Parel Foundry Hall',
      coverImage: {
        url: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1400&q=80',
      },
      inventoryMode: 'GA',
      status: 'PUBLISHED',
      startTime: twoWeeks,
      endTime: new Date(twoWeeks.getTime() + 3 * 60 * 60 * 1000),
      isFeatured: true,
      minPricePaise: 79900,
      totalCapacity: 120,
    });

    await TicketTier.insertMany([
      {
        eventId: gaEvent._id,
        name: 'Early Engineer',
        pricePaise: 79900,
        perks: ['All lightning talks', 'Mixer access'],
        isFeatured: false,
        capacity: 80,
      },
      {
        eventId: gaEvent._id,
        name: 'Backstage + Workshop',
        pricePaise: 199900,
        perks: ['Speaker Q&A lounge', 'Hands-on chaos lab', 'Dinner included'],
        isFeatured: true,
        capacity: 40,
      },
    ]);
  }

  console.log('[Seed] Admin, Organizer, Attendee, and sample events ready.');
  await disconnectDb();
}

seed().catch((err) => {
  console.error('[Seed] Failed:', err);
  process.exit(1);
});
