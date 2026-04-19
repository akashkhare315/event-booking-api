// booking routes

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');
const { enqueue, JOB_TYPES } = require('../jobs/queue');

const router = express.Router();

// book tickets
router.post('/', authenticate, authorize('customer'), (req, res) => {
  const { eventId, ticketsBooked } = req.body;

  if (!eventId || !ticketsBooked) {
    return res.status(400).json({ error: 'eventId and ticketsBooked are required' });
  }
  if (!Number.isInteger(Number(ticketsBooked)) || Number(ticketsBooked) <= 0) {
    return res.status(400).json({ error: 'ticketsBooked must be a positive integer' });
  }

  const event = db.events.findById(eventId);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  if (event.status !== 'published') {
    return res.status(400).json({ error: 'Event is not available for booking' });
  }

  // Check availability
  const confirmed = db.bookings.findAll({ eventId, status: 'confirmed' });
  const bookedCount = confirmed.reduce((sum, b) => sum + b.ticketsBooked, 0);
  const available = event.totalTickets - bookedCount;

  if (Number(ticketsBooked) > available) {
    return res.status(409).json({
      error: `Not enough tickets. Requested: ${ticketsBooked}, Available: ${available}`,
    });
  }

  // Prevent duplicate active booking by same customer for same event
  const existing = db.bookings.findAll({ eventId, customerId: req.user.userId, status: 'confirmed' });
  if (existing.length > 0) {
    return res.status(409).json({
      error: 'You already have an active booking for this event. Cancel it first to rebook.',
    });
  }

  const totalAmount = Number(ticketsBooked) * event.ticketPrice;

  const booking = db.bookings.create({
    id: uuidv4(),
    eventId,
    customerId: req.user.userId,
    ticketsBooked: Number(ticketsBooked),
    totalAmount,
    status: 'confirmed',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  // trigger background task
  enqueue(JOB_TYPES.BOOKING_CONFIRMATION, { bookingId: booking.id });

  res.status(201).json({
    message: 'Booking confirmed',
    booking: withEventDetails(booking),
  });
});

// my bookings
router.get('/my', authenticate, authorize('customer'), (req, res) => {
  const { status } = req.query;
  const filters = { customerId: req.user.userId };
  if (status) filters.status = status;

  const bookings = db.bookings.findAll(filters);
  res.json({ bookings: bookings.map(withEventDetails) });
});

// get event bookings
router.get('/event/:eventId', authenticate, authorize('organizer'), (req, res) => {
  const event = db.events.findById(req.params.eventId);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  if (event.organizerId !== req.user.userId) {
    return res.status(403).json({ error: 'You can only view bookings for your own events' });
  }

  const bookings = db.bookings.findAll({ eventId: req.params.eventId });
  const enriched = bookings.map(b => ({
    ...withEventDetails(b),
    customer: (() => {
      const u = db.users.findById(b.customerId);
      return u ? { id: u.id, name: u.name, email: u.email } : null;
    })(),
  }));

  const totalRevenue = bookings
    .filter(b => b.status === 'confirmed')
    .reduce((sum, b) => sum + b.totalAmount, 0);

  res.json({
    eventId: req.params.eventId,
    totalBookings: bookings.length,
    totalRevenue,
    bookings: enriched,
  });
});

// get single booking
router.get('/:id', authenticate, (req, res) => {
  const booking = db.bookings.findById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found' });

  // Customers can only see their own bookings
  if (req.user.role === 'customer' && booking.customerId !== req.user.userId) {
    return res.status(403).json({ error: 'Access denied' });
  }

  // Organizers can see bookings for their own events
  if (req.user.role === 'organizer') {
    const event = db.events.findById(booking.eventId);
    if (!event || event.organizerId !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }
  }

  res.json({ booking: withEventDetails(booking) });
});

// cancel booking
router.delete('/:id', authenticate, authorize('customer'), (req, res) => {
  const booking = db.bookings.findById(req.params.id);
  if (!booking) return res.status(404).json({ error: 'Booking not found' });

  if (booking.customerId !== req.user.userId) {
    return res.status(403).json({ error: 'You can only cancel your own bookings' });
  }
  if (booking.status === 'cancelled') {
    return res.status(400).json({ error: 'Booking is already cancelled' });
  }

  const updated = db.bookings.update(booking.id, { status: 'cancelled' });
  res.json({ message: 'Booking cancelled', booking: withEventDetails(updated) });
});

// helper
function withEventDetails(booking) {
  const event = db.events.findById(booking.eventId);
  return {
    ...booking,
    event: event
      ? { id: event.id, title: event.title, date: event.date, venue: event.venue, status: event.status }
      : null,
  };
}

module.exports = router;
