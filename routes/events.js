// event routes

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');
const { enqueue, JOB_TYPES } = require('../jobs/queue');

const router = express.Router();

// create event
router.post('/', authenticate, authorize('organizer'), (req, res) => {
  const { title, description, date, venue, totalTickets, ticketPrice, status = 'draft' } = req.body;

  if (!title || !date || !venue || totalTickets == null || ticketPrice == null) {
    return res.status(400).json({
      error: 'title, date, venue, totalTickets, and ticketPrice are required',
    });
  }
  if (!['draft', 'published'].includes(status)) {
    return res.status(400).json({ error: 'status must be "draft" or "published"' });
  }
  if (totalTickets <= 0) {
    return res.status(400).json({ error: 'totalTickets must be greater than 0' });
  }
  if (ticketPrice < 0) {
    return res.status(400).json({ error: 'ticketPrice must be >= 0' });
  }

  const event = db.events.create({
    id: uuidv4(),
    title,
    description: description || '',
    date,
    venue,
    totalTickets: Number(totalTickets),
    ticketPrice: Number(ticketPrice),
    status,
    organizerId: req.user.userId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  res.status(201).json({ message: 'Event created', event: withAvailability(event) });
});

// list events
router.get('/', authenticate, (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;

  // Customers only see published events; organizers can filter by status
  let events;
  if (req.user.role === 'organizer') {
    events = db.events.findAll(status ? { status } : {});
    // Show only own events or all? Design: all, but organizer management uses /mine
    events = events.filter(e => e.status !== 'cancelled' || req.user.role === 'organizer');
  } else {
    events = db.events.findAll({ status: 'published' });
  }

  // Pagination
  const total = events.length;
  const start = (Number(page) - 1) * Number(limit);
  const paginated = events.slice(start, start + Number(limit));

  res.json({
    total,
    page: Number(page),
    limit: Number(limit),
    events: paginated.map(withAvailability),
  });
});

// get my events
router.get('/mine', authenticate, authorize('organizer'), (req, res) => {
  const events = db.events.findAll({ organizerId: req.user.userId });
  res.json({ events: events.map(withAvailability) });
});

// get event data
router.get('/:id', authenticate, (req, res) => {
  const event = db.events.findById(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  // Customers cannot see draft/cancelled events
  if (req.user.role === 'customer' && event.status !== 'published') {
    return res.status(404).json({ error: 'Event not found' });
  }

  res.json({ event: withAvailability(event) });
});

// update event
router.put('/:id', authenticate, authorize('organizer'), (req, res) => {
  const event = db.events.findById(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  // Ownership check
  if (event.organizerId !== req.user.userId) {
    return res.status(403).json({ error: 'You can only update your own events' });
  }
  if (event.status === 'cancelled') {
    return res.status(400).json({ error: 'Cannot update a cancelled event' });
  }

  const allowed = ['title', 'description', 'date', 'venue', 'totalTickets', 'ticketPrice', 'status'];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  if (updates.status && !['draft', 'published', 'cancelled'].includes(updates.status)) {
    return res.status(400).json({ error: 'Invalid status value' });
  }

  // Ensure totalTickets not reduced below already-confirmed bookings
  if (updates.totalTickets !== undefined) {
    const confirmedBookings = db.bookings.findAll({ eventId: event.id, status: 'confirmed' });
    const bookedCount = confirmedBookings.reduce((sum, b) => sum + b.ticketsBooked, 0);
    if (Number(updates.totalTickets) < bookedCount) {
      return res.status(400).json({
        error: `Cannot reduce totalTickets below already-booked count (${bookedCount})`,
      });
    }
  }

  const updated = db.events.update(event.id, updates);

  // trigger notification
  enqueue(JOB_TYPES.EVENT_UPDATE_NOTIFICATION, {
    eventId: event.id,
    updatedFields: Object.keys(updates),
  });

  res.json({ message: 'Event updated', event: withAvailability(updated) });
});

// delete event
router.delete('/:id', authenticate, authorize('organizer'), (req, res) => {
  const event = db.events.findById(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  if (event.organizerId !== req.user.userId) {
    return res.status(403).json({ error: 'You can only delete your own events' });
  }

  // soft delete if it has bookings already
  const bookings = db.bookings.findAll({ eventId: event.id });
  if (bookings.length > 0) {
    // Soft delete — cancel the event
    const updated = db.events.update(event.id, { status: 'cancelled' });

    // Notify booked customers via background task
    enqueue(JOB_TYPES.EVENT_UPDATE_NOTIFICATION, {
      eventId: event.id,
      updatedFields: ['status (cancelled)'],
    });

    return res.json({ message: 'Event cancelled (has existing bookings — soft delete)', event: updated });
  }

  // Hard delete if no bookings
  db.events.delete(event.id);
  res.json({ message: 'Event deleted' });
});

// helper function
function withAvailability(event) {
  const confirmed = db.bookings.findAll({ eventId: event.id, status: 'confirmed' });
  const bookedCount = confirmed.reduce((sum, b) => sum + b.ticketsBooked, 0);
  return {
    ...event,
    availableTickets: event.totalTickets - bookedCount,
    bookedTickets: bookedCount,
  };
}

module.exports = router;
