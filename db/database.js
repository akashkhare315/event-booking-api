// simple database file

const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, '../data/db.json');

// Ensure data directory exists
const dataDir = path.dirname(DB_FILE);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

// In-memory store
let store = {
  users: [],
  events: [],
  bookings: [],
};

// Load existing data on startup
function load() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      store = JSON.parse(raw);
    }
  } catch (e) {
    console.error('[DB] Failed to load persisted data, starting fresh:', e.message);
  }
}

// Persist to disk
function save() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(store, null, 2));
  } catch (e) {
    console.error('[DB] Failed to persist data:', e.message);
  }
}

load();

// Generic CRUD helpers
const db = {
  // Users
  users: {
    findAll: () => [...store.users],
    findById: (id) => store.users.find(u => u.id === id) || null,
    findByEmail: (email) => store.users.find(u => u.email === email) || null,
    create: (user) => {
      store.users.push(user);
      save();
      return user;
    },
    update: (id, updates) => {
      const idx = store.users.findIndex(u => u.id === id);
      if (idx === -1) return null;
      store.users[idx] = { ...store.users[idx], ...updates, updatedAt: new Date().toISOString() };
      save();
      return store.users[idx];
    },
  },

  // Events
  events: {
    findAll: (filters = {}) => {
      let events = [...store.events];
      if (filters.organizerId) events = events.filter(e => e.organizerId === filters.organizerId);
      if (filters.status) events = events.filter(e => e.status === filters.status);
      return events;
    },
    findById: (id) => store.events.find(e => e.id === id) || null,
    create: (event) => {
      store.events.push(event);
      save();
      return event;
    },
    update: (id, updates) => {
      const idx = store.events.findIndex(e => e.id === id);
      if (idx === -1) return null;
      store.events[idx] = { ...store.events[idx], ...updates, updatedAt: new Date().toISOString() };
      save();
      return store.events[idx];
    },
    delete: (id) => {
      const idx = store.events.findIndex(e => e.id === id);
      if (idx === -1) return false;
      store.events.splice(idx, 1);
      save();
      return true;
    },
  },

  // Bookings
  bookings: {
    findAll: (filters = {}) => {
      let bookings = [...store.bookings];
      if (filters.customerId) bookings = bookings.filter(b => b.customerId === filters.customerId);
      if (filters.eventId) bookings = bookings.filter(b => b.eventId === filters.eventId);
      if (filters.status) bookings = bookings.filter(b => b.status === filters.status);
      return bookings;
    },
    findById: (id) => store.bookings.find(b => b.id === id) || null,
    create: (booking) => {
      store.bookings.push(booking);
      save();
      return booking;
    },
    update: (id, updates) => {
      const idx = store.bookings.findIndex(b => b.id === id);
      if (idx === -1) return null;
      store.bookings[idx] = { ...store.bookings[idx], ...updates, updatedAt: new Date().toISOString() };
      save();
      return store.bookings[idx];
    },
  },

  // Reset (for testing)
  _reset: () => {
    store = { users: [], events: [], bookings: [] };
    save();
  },
};

module.exports = db;
