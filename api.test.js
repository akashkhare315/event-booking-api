/**
 * API Integration Tests
 * Runs a full end-to-end scenario:
 *   1. Register organizer + customer
 *   2. Organizer creates & publishes event
 *   3. Customer browses & books tickets → triggers background email
 *   4. Organizer updates event → triggers background notifications
 *   5. Customer views & cancels booking
 *   6. Edge cases: double booking, over-booking, role guards
 */

const http = require('http');

const BASE = 'http://localhost:3000';
let organizerToken = '';
let customerToken = '';
let eventId = '';
let bookingId = '';

// ─── HTTP helper ──────────────────────────────────────────────────────────────
function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const options = {
      method,
      hostname: 'localhost',
      port: 3000,
      path,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
    };

    const req = http.request(options, res => {
      let data = '';
      res.on('data', chunk => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// ─── Test runner ──────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;

function assert(label, condition, detail = '') {
  if (condition) {
    console.log(`  ✅ ${label}`);
    passed++;
  } else {
    console.log(`  ❌ ${label}${detail ? ' — ' + detail : ''}`);
    failed++;
  }
}

async function run() {
  console.log('\n══════════════════════════════════════════════════');
  console.log('  Event Booking System — Integration Tests');
  console.log('══════════════════════════════════════════════════\n');

  // ── 1. Auth ────────────────────────────────────────────────────────────────
  console.log('▶  1. Authentication');

  // Register organizer
  let r = await request('POST', '/api/auth/register', {
    name: 'Alice Organizer',
    email: `org_${Date.now()}@test.com`,
    password: 'secret123',
    role: 'organizer',
  });
  assert('Register organizer → 201', r.status === 201, JSON.stringify(r.body));
  organizerToken = r.body.token;

  // Register customer
  r = await request('POST', '/api/auth/register', {
    name: 'Bob Customer',
    email: `cust_${Date.now()}@test.com`,
    password: 'secret123',
    role: 'customer',
  });
  assert('Register customer → 201', r.status === 201, JSON.stringify(r.body));
  customerToken = r.body.token;

  // Login
  r = await request('POST', '/api/auth/login', {
    email: r.body.user.email,
    password: 'secret123',
  });
  assert('Login returns token', r.status === 200 && !!r.body.token);

  // Duplicate email
  r = await request('POST', '/api/auth/register', {
    name: 'Dup',
    email: r.body.user.email,
    password: 'secret123',
    role: 'customer',
  });
  assert('Duplicate email → 409', r.status === 409);

  // Invalid role
  r = await request('POST', '/api/auth/register', {
    name: 'X',
    email: 'x@x.com',
    password: 'secret123',
    role: 'admin',
  });
  assert('Invalid role → 400', r.status === 400);

  // Wrong password
  r = await request('POST', '/api/auth/login', { email: 'x@x.com', password: 'wrong' });
  assert('Wrong password → 401', r.status === 401);

  // /me
  r = await request('GET', '/api/auth/me', null, customerToken);
  assert('/me returns user profile', r.status === 200 && r.body.user?.role === 'customer');

  // ── 2. Event Management ────────────────────────────────────────────────────
  console.log('\n▶  2. Event Management (Organizer)');

  // Customer cannot create event
  r = await request(
    'POST',
    '/api/events',
    { title: 'Hack', date: '2025-12-01', venue: 'Hall', totalTickets: 100, ticketPrice: 10 },
    customerToken
  );
  assert('Customer cannot create event → 403', r.status === 403);

  // Create draft event
  r = await request(
    'POST',
    '/api/events',
    {
      title: 'TechConf 2025',
      description: 'A premier tech conference',
      date: '2025-11-15T09:00:00Z',
      venue: 'Silicon Hall, Bangalore',
      totalTickets: 50,
      ticketPrice: 499,
      status: 'draft',
    },
    organizerToken
  );
  assert('Organizer creates event → 201', r.status === 201);
  eventId = r.body.event?.id;

  // Publish event
  r = await request('PUT', `/api/events/${eventId}`, { status: 'published' }, organizerToken);
  assert('Organizer publishes event → 200', r.status === 200 && r.body.event?.status === 'published');

  // Customer can see published event
  r = await request('GET', `/api/events/${eventId}`, null, customerToken);
  assert('Customer sees published event', r.status === 200 && r.body.event?.availableTickets === 50);

  // Draft event hidden from customer
  r = await request(
    'POST',
    '/api/events',
    { title: 'Secret', date: '2025-12-01', venue: 'Cave', totalTickets: 10, ticketPrice: 0, status: 'draft' },
    organizerToken
  );
  const draftId = r.body.event?.id;
  r = await request('GET', `/api/events/${draftId}`, null, customerToken);
  assert('Customer cannot see draft event → 404', r.status === 404);

  // /mine endpoint
  r = await request('GET', '/api/events/mine', null, organizerToken);
  assert('Organizer sees own events via /mine', r.status === 200 && r.body.events?.length >= 1);

  // ── 3. Booking ─────────────────────────────────────────────────────────────
  console.log('\n▶  3. Booking (Customer)');

  // Organizer cannot book
  r = await request('POST', '/api/bookings', { eventId, ticketsBooked: 1 }, organizerToken);
  assert('Organizer cannot book → 403', r.status === 403);

  // Valid booking — triggers background confirmation email
  r = await request('POST', '/api/bookings', { eventId, ticketsBooked: 3 }, customerToken);
  assert('Customer books 3 tickets → 201', r.status === 201 && r.body.booking?.status === 'confirmed');
  bookingId = r.body.booking?.id;
  assert('Booking total amount correct', r.body.booking?.totalAmount === 3 * 499);

  // Availability decremented
  r = await request('GET', `/api/events/${eventId}`, null, customerToken);
  assert('Availability updated after booking', r.body.event?.availableTickets === 47);

  // Double booking rejected
  r = await request('POST', '/api/bookings', { eventId, ticketsBooked: 1 }, customerToken);
  assert('Double booking rejected → 409', r.status === 409);

  // Over-booking
  r = await request(
    'POST',
    '/api/events',
    { title: 'Small Gig', date: '2025-12-01', venue: 'Garage', totalTickets: 2, ticketPrice: 100, status: 'published' },
    organizerToken
  );
  const smallEventId = r.body.event?.id;

  // Register a second customer
  r = await request('POST', '/api/auth/register', {
    name: 'Carol',
    email: `carol_${Date.now()}@test.com`,
    password: 'secret123',
    role: 'customer',
  });
  const carolToken = r.body.token;

  await request('POST', '/api/bookings', { eventId: smallEventId, ticketsBooked: 2 }, carolToken);
  r = await request('POST', '/api/bookings', { eventId: smallEventId, ticketsBooked: 1 }, customerToken);
  assert('Over-booking rejected → 409', r.status === 409);

  // ── 4. Event Update → Notification ────────────────────────────────────────
  console.log('\n▶  4. Event Update → Background Notification');

  r = await request(
    'PUT',
    `/api/events/${eventId}`,
    { venue: 'New Venue, Mumbai', date: '2025-11-20T10:00:00Z' },
    organizerToken
  );
  assert('Organizer updates event → 200', r.status === 200);
  // Background job will log notification to console ↑

  // Another organizer cannot update this event
  r = await request('POST', '/api/auth/register', {
    name: 'Evil Org',
    email: `evil_${Date.now()}@test.com`,
    password: 'secret123',
    role: 'organizer',
  });
  const evilToken = r.body.token;
  r = await request('PUT', `/api/events/${eventId}`, { title: 'Hijacked' }, evilToken);
  assert('Other organizer cannot update → 403', r.status === 403);

  // ── 5. Booking Management ──────────────────────────────────────────────────
  console.log('\n▶  5. Booking Management');

  // My bookings
  r = await request('GET', '/api/bookings/my', null, customerToken);
  assert('Customer sees own bookings', r.status === 200 && r.body.bookings?.length >= 1);

  // Organizer sees event bookings
  r = await request('GET', `/api/bookings/event/${eventId}`, null, organizerToken);
  assert('Organizer sees event bookings', r.status === 200 && r.body.bookings?.length >= 1);
  assert('Organizer sees total revenue', r.body.totalRevenue > 0);

  // Cancel booking
  r = await request('DELETE', `/api/bookings/${bookingId}`, null, customerToken);
  assert('Customer cancels booking → 200', r.status === 200 && r.body.booking?.status === 'cancelled');

  // Re-cancel is rejected
  r = await request('DELETE', `/api/bookings/${bookingId}`, null, customerToken);
  assert('Re-cancel rejected → 400', r.status === 400);

  // Tickets freed after cancellation
  r = await request('GET', `/api/events/${eventId}`, null, customerToken);
  assert('Tickets freed after cancellation', r.body.event?.availableTickets === 50);

  // ── 6. Event Deletion ──────────────────────────────────────────────────────
  console.log('\n▶  6. Event Deletion');

  // Soft-delete (has bookings in carol's small gig)
  r = await request('DELETE', `/api/events/${smallEventId}`, null, organizerToken);
  assert('Event with bookings soft-deleted (cancelled)', r.status === 200 && r.body.event?.status === 'cancelled');

  // Hard-delete event with no bookings
  r = await request(
    'POST',
    '/api/events',
    { title: 'Empty Event', date: '2025-12-31', venue: 'Nowhere', totalTickets: 5, ticketPrice: 0, status: 'draft' },
    organizerToken
  );
  const emptyId = r.body.event?.id;
  r = await request('DELETE', `/api/events/${emptyId}`, null, organizerToken);
  assert('Event with no bookings hard-deleted', r.status === 200 && r.body.message?.includes('deleted'));

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════');
  console.log(`  Tests passed: ${passed}  |  Failed: ${failed}`);
  console.log('══════════════════════════════════════════════════\n');
  if (failed > 0) process.exitCode = 1;
}

run().catch(err => {
  console.error('Test runner crashed:', err);
  process.exit(1);
});
