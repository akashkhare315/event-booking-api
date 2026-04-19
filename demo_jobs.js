const db = require('./db/database');
const { enqueue, JOB_TYPES } = require('./jobs/queue');

console.log("--- Starting Background Task Demo ---\n");

// 1. Create a mock user
const user = db.users.create({
  id: 'demo-user-1',
  name: 'Demo Video User',
  email: 'video.demo@example.com',
  passwordHash: 'fake',
  role: 'customer'
});

// 2. Create a mock event
const event = db.events.create({
  id: 'demo-event-1',
  title: 'Awesome Live Demo Event',
  date: '2025-12-01',
  venue: 'Main Stage',
  totalTickets: 100,
  ticketPrice: 50,
  status: 'published'
});

// 3. Create a mock booking
const booking = db.bookings.create({
  id: 'demo-booking-1',
  eventId: event.id,
  customerId: user.id,
  ticketsBooked: 2,
  status: 'confirmed'
});

// Trigger Background Task 1: Booking Confirmation
console.log("Triggering Task 1: Booking Confirmation...");
enqueue(JOB_TYPES.BOOKING_CONFIRMATION, { bookingId: booking.id });

// Trigger Background Task 2: Event Update Notification
console.log("Triggering Task 2: Event Update Notification...");
enqueue(JOB_TYPES.EVENT_UPDATE_NOTIFICATION, { 
  eventId: event.id,
  updatedFields: ['venue', 'time'] // simulating a venue change
});

// Keep process alive briefly so the async queue can process the jobs
setTimeout(() => {
  console.log("--- Background Task Demo Finished ---");
  process.exit();
}, 2000);
