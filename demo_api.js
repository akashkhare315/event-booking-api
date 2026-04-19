const action = process.argv[2];

const BASE_URL = 'http://localhost:3000/api';
let globalToken = '';

async function run() {
  console.log(`\n========================================`);
  console.log(`   Running API Demo: [ ${action ? action.toUpperCase() : 'NONE'} ]`);
  console.log(`========================================\n`);

  try {
    if (action === 'auth') {
      await demoAuth();
    } else if (action === 'events') {
      await demoEvents();
    } else if (action === 'bookings') {
      await demoBookings();
    } else {
      console.log('Please provide a valid command: auth, events, or bookings');
      console.log('Example: node demo_api.js auth');
    }
  } catch (err) {
    if (err.cause && err.cause.code === 'ECONNREFUSED') {
       console.log("❌ ERROR: Server is not running! Please do 'npm start' in another terminal first.");
    } else {
       console.error("❌ Error:", err.message);
    }
  }
}

async function demoAuth() {
  const timestamp = Date.now();
  
  console.log("1. Creating a new user account (POST /api/auth/register)...");
  const regRes = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Alice Organizer',
      email: `alice${timestamp}@test.com`,
      password: 'password123', // Fixed password length! Must be >= 6 chars
      role: 'organizer'
    })
  });
  const regData = await regRes.json();
  console.log("✅ Response:", regData);
  globalToken = regData.token;

  console.log("\n2. Checking user profile using JWT token (GET /api/auth/me)...");
  const meRes = await fetch(`${BASE_URL}/auth/me`, {
    headers: { 'Authorization': `Bearer ${globalToken}` }
  });
  const meData = await meRes.json();
  console.log("✅ Response:", meData);
}

async function demoEvents() {
  console.log("-> Logging in as organizer...");
  const loginRes = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bob', email: `bob${Date.now()}@test.com`, password: 'password123', role: 'organizer' })
  });
  const loginData = await loginRes.json();
  const token = loginData.token;

  console.log("\n1. Organizer creates a new event (POST /api/events)...");
  const evtRes = await fetch(`${BASE_URL}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({
      title: 'Awesome Live Concert',
      date: '2025-10-10',
      venue: 'Main Stadium',
      totalTickets: 500,
      ticketPrice: 99,
      status: 'published'
    })
  });
  const evtData = await evtRes.json();
  console.log("✅ Response:", evtData);

  console.log("\n2. Fetching all published events (GET /api/events)...");
  const getRes = await fetch(`${BASE_URL}/events`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const getData = await getRes.json();
  console.log("✅ Response:", getData);
}

async function demoBookings() {
   console.log("-> Setting up event and customer...");
   
   // Register organizer
   const orgRes = await fetch(`${BASE_URL}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'O', email: `o${Date.now()}@t.com`, password: 'password123', role: 'organizer' }) });
   const orgToken = (await orgRes.json()).token;
   
   // Create event
   const evtRes = await fetch(`${BASE_URL}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${orgToken}` }, body: JSON.stringify({ title: 'Bookable Event', date: '2025', venue: 'V', totalTickets: 10, ticketPrice: 50, status: 'published' }) });
   const eventId = (await evtRes.json()).event.id;
   
   // Register customer
   const custRes = await fetch(`${BASE_URL}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'C', email: `c${Date.now()}@t.com`, password: 'password123', role: 'customer' }) });
   const custToken = (await custRes.json()).token;

   console.log("\n1. Customer books 2 tickets for the event (POST /api/bookings)...");
   const bookRes = await fetch(`${BASE_URL}/bookings`, {
     method: 'POST',
     headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${custToken}` },
     body: JSON.stringify({ eventId: eventId, ticketsBooked: 2 })
   });
   const bookData = await bookRes.json();
   console.log("✅ Response:", bookData);

   console.log("\n2. Checking 'My Bookings' (GET /api/bookings/my)...");
   const myRes = await fetch(`${BASE_URL}/bookings/my`, {
     headers: { 'Authorization': `Bearer ${custToken}` }
   });
   const myData = await myRes.json();
   console.log("✅ Response:", myData);
}

run();
