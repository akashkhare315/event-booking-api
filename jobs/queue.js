// simple background job queue

const db = require('../db/database');

// Job type constants (exported for use in routes)
const JOB_TYPES = {
  BOOKING_CONFIRMATION: 'booking_confirmation',
  EVENT_UPDATE_NOTIFICATION: 'event_update_notification',
};

// In-process async queue
const queue = [];
let processing = false;

/**
 * Enqueue a background job.
 * @param {string} type  - One of JOB_TYPES
 * @param {object} payload
 */
function enqueue(type, payload) {
  const job = {
    id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    payload,
    enqueuedAt: new Date().toISOString(),
    attempts: 0,
  };
  queue.push(job);
  console.log(`\n[Queue] Job enqueued → type=${type} id=${job.id}`);
  // Kick off processing if idle
  if (!processing) processNext();
  return job.id;
}

/**
 * Process jobs one at a time (FIFO).
 */
async function processNext() {
  if (queue.length === 0) {
    processing = false;
    return;
  }
  processing = true;
  const job = queue.shift();
  job.attempts += 1;

  console.log(`\n[Queue] Processing job id=${job.id} type=${job.type} attempt=${job.attempts}`);

  try {
    await handleJob(job);
    console.log(`[Queue] ✓ Job completed id=${job.id}`);
  } catch (err) {
    console.error(`[Queue] ✗ Job failed id=${job.id}:`, err.message);
    // Simple retry: re-enqueue once
    if (job.attempts < 2) {
      console.log(`[Queue] Retrying job id=${job.id}`);
      queue.unshift(job); // put back at front
    }
  }

  // Process next after a small delay (simulate async nature)
  setTimeout(processNext, 100);
}

/**
 * Route job to the correct handler.
 */
async function handleJob(job) {
  switch (job.type) {
    case JOB_TYPES.BOOKING_CONFIRMATION:
      return handleBookingConfirmation(job.payload);
    case JOB_TYPES.EVENT_UPDATE_NOTIFICATION:
      return handleEventUpdateNotification(job.payload);
    default:
      throw new Error(`Unknown job type: ${job.type}`);
  }
}

// send email when booked
async function handleBookingConfirmation(payload) {
  const { bookingId } = payload;

  // Simulate async email API latency
  await sleep(300);

  const booking = db.bookings.findById(bookingId);
  if (!booking) throw new Error(`Booking ${bookingId} not found`);

  const customer = db.users.findById(booking.customerId);
  const event = db.events.findById(booking.eventId);

  if (!customer || !event) throw new Error('Customer or event not found for booking');

  console.log("Sending email to:", customer.email);
  console.log("Subject: Booking Confirmed -", event.title);
  console.log("Body: Hi", customer.name, "your booking is confirmed!");
}

// notify users when event updates
async function handleEventUpdateNotification(payload) {
  const { eventId, updatedFields } = payload;

  await sleep(200);

  const event = db.events.findById(eventId);
  if (!event) throw new Error(`Event ${eventId} not found`);

  // Find all active bookings for this event
  const bookings = db.bookings.findAll({ eventId, status: 'confirmed' });

  if (bookings.length === 0) {
    console.log(`[Notification] No active bookings for event ${eventId} — no notifications sent.`);
    return;
  }

  // Get unique customers
  const customerIds = [...new Set(bookings.map(b => b.customerId))];
  const customers = customerIds.map(id => db.users.findById(id)).filter(Boolean);

  console.log("Event updated:", event.title);
  console.log("Sending notifications to", customers.length, "customers");

  for (const customer of customers) {
    await sleep(50); // simulate per-recipient delay
    console.log("-> Email sent to", customer.email);
  }


}

// Utility
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = { enqueue, JOB_TYPES };
