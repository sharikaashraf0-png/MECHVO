import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildBotResponse,
  getChatbotApiErrorResponse,
  getChatbotLoadingMessage,
} from './customerChatbotAnswers.js'

const equipmentRecords = [
  { id: 1, name: 'Bulldozer', category: 'Bulldozers', daily_rate: '2500.00', availability_status: 'available' },
  { id: 2, name: 'Road Roller', category: 'Compaction Equipment', daily_rate: '1500.00', availability_status: 'maintenance' },
]

test('lists live equipment rates and only marks API-confirmed availability', async () => {
  const response = await buildBotResponse('What equipment is currently available for rent?', {
    listEquipment: async () => equipmentRecords,
    listBookings: async () => [],
  })

  assert.match(response.text, /Bulldozer — \$2,500\/day — Available/)
  assert.match(response.text, /Road Roller — \$1,500\/day — Under maintenance/)
  assert.doesNotMatch(response.text, /Road Roller — \$1,500\/day — Available/)
})

test('explains the real booking flow and links to request and booking pages', async () => {
  const response = await buildBotResponse('How can I book an excavator?', {
    listEquipment: async () => [],
    listBookings: async () => [],
  })

  assert.match(response.text, /saved to your account as Pending/)
  assert.doesNotMatch(response.text, /browser demo|sample request/)
  assert.deepEqual(response.actions.map((action) => action.href), [
    '/customer/equipment',
    '/customer/book-equipment',
    '/customer/my-bookings',
  ])
})

test('handles cancellation before the generic booking rule', async () => {
  const response = await buildBotResponse('How do I cancel my booking?', {
    listEquipment: async () => [],
    listBookings: async () => [],
  })

  assert.match(response.text, /Pending booking directly/)
  assert.match(response.text, /Approved booking, submit a cancellation request/)
  assert.match(response.text, /Active, Completed, and Rejected bookings cannot/)
  assert.deepEqual(response.actions.map((action) => action.href), ['/customer/my-bookings'])
})

test('loads only the returned customer bookings and explains approval status', async () => {
  const response = await buildBotResponse('What happens after my booking is approved?', {
    listEquipment: async () => [],
    listBookings: async () => [{
      id: 42,
      equipment_name: 'Hydraulic Excavator',
      start_date: '2026-12-01',
      end_date: '2026-12-03',
      booking_status: 'approved',
    }],
  })

  assert.match(response.text, /After Admin approves a request/)
  assert.match(response.text, /BK-42 — Hydraulic Excavator/)
  assert.match(response.text, /Pending — your request is waiting for Admin review/)
  assert.doesNotMatch(response.text, /other customer|sample booking records/)
})

test('looks up a requested machine price and reports missing equipment', async () => {
  const listEquipment = async () => equipmentRecords
  const response = await buildBotResponse('How much does a bulldozer cost per day?', {
    listEquipment,
    listBookings: async () => [],
  })
  assert.match(response.text, /Bulldozer: \$2,500\/day/)
  assert.match(response.text, /availability: Available/)

  const missing = await buildBotResponse('How much does a crane cost per day?', {
    listEquipment,
    listBookings: async () => [],
  })
  assert.match(missing.text, /could not find equipment matching “crane”/)
})

test('shows loading and empty states for live equipment and bookings', async () => {
  assert.equal(getChatbotLoadingMessage('What equipment is currently available?'), 'Checking current equipment…')
  assert.equal(getChatbotLoadingMessage('What happens after my booking is approved?'), 'Loading your bookings…')
  assert.equal(getChatbotLoadingMessage('How much does a bulldozer cost per day?'), 'Checking current equipment and daily rates…')

  const equipment = await buildBotResponse('What equipment is currently available?', {
    listEquipment: async () => [],
    listBookings: async () => [],
  })
  assert.match(equipment.text, /No equipment records are currently listed/)

  const bookings = await buildBotResponse('What is my booking status?', {
    listEquipment: async () => [],
    listBookings: async () => [],
  })
  assert.match(bookings.text, /You do not have any bookings yet/)
})

test('turns authenticated API failures into readable, relevant replies', () => {
  const bookings = getChatbotApiErrorResponse(
    'What is my booking status?',
    new Error('Please sign in again to continue.'),
  )
  assert.match(bookings.text, /I could not load your bookings/)
  assert.match(bookings.text, /Please sign in again/)
  assert.equal(bookings.actions[0].href, '/customer/my-bookings')

  const equipment = getChatbotApiErrorResponse(
    'What equipment is available?',
    new Error('Cannot reach the MECHVO server.'),
  )
  assert.match(equipment.text, /I could not load current equipment information/)
  assert.equal(equipment.actions[0].href, '/customer/equipment')
})
