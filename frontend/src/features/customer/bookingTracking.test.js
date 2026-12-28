import assert from 'node:assert/strict'
import test from 'node:test'
import { getBookingTrackingTimeline, shouldShowBookingTracking } from './bookingTracking.js'

test('tracking is hidden until an approved booking has completed payment', () => {
  const pending = { status: 'pending', customerConfirmationRequired: false }
  const approved = { status: 'approved', customerConfirmationRequired: false }
  const completed = { status: 'completed', customerConfirmationRequired: false }
  const action = { paymentComplete: false }

  assert.equal(shouldShowBookingTracking(pending, action, false), false)
  assert.equal(shouldShowBookingTracking(approved, action, false), false)
  assert.equal(shouldShowBookingTracking(approved, { paymentComplete: true }, false), true)
  assert.equal(shouldShowBookingTracking(completed, { paymentComplete: true }, false), true)
  assert.equal(shouldShowBookingTracking(approved, action, true), true)
})

test('confirmation-required, rejected, and cancelled bookings cannot expose tracking', () => {
  assert.equal(shouldShowBookingTracking({
    status: 'approved',
    customerConfirmationRequired: true,
    customerConfirmedAt: null,
  }, { paymentComplete: true }, true), false)
  for (const status of ['rejected', 'cancelled', 'cancellation_requested']) {
    assert.equal(shouldShowBookingTracking(
      { status, customerConfirmationRequired: false },
      { paymentComplete: true },
      true,
    ), false)
  }
})

test('tracking presents all lifecycle stages without presenting missing updates as saved progress', () => {
  const timeline = getBookingTrackingTimeline('approved', null, { endDate: '2027-01-10' })

  assert.equal(timeline.statusLabel, null)
  assert.deepEqual(timeline.updates, [])
  assert.equal(timeline.stages.length, 12)
  assert.equal(timeline.stages.find(({ key }) => key === 'out-for-delivery').state, 'unrecorded')
  assert.equal(timeline.stages.find(({ key }) => key === 'return-scheduled').state, 'upcoming')
  assert.equal(timeline.stages.find(({ key }) => key === 'return-scheduled').date, '2027-01-10')
  assert.match(timeline.message, /after Admin creates a mobilization record/)
})

test('the 12-stage lifecycle uses saved milestones and keeps planned dates distinct', () => {
  const timeline = getBookingTrackingTimeline('active', {
    status: 'delivered',
    created_at: '2026-12-19T07:00:00Z',
    scheduled_dispatch_at: '2026-12-19T08:00:00Z',
    dispatched_at: '2026-12-19T09:00:00Z',
    scheduled_delivery_at: '2026-12-20T08:00:00Z',
    delivered_at: '2026-12-20T07:45:00Z',
    scheduled_collection_at: '2026-12-25T10:00:00Z',
    collected_at: null,
    returned_at: null,
    booking: {
      customer_confirmed_at: '2026-12-18T12:00:00Z',
    },
  }, {
    endDate: '2026-12-25',
  })

  assert.equal(timeline.statusLabel, 'Delivered')
  assert.equal(timeline.stages.length, 12)
  assert.equal(timeline.stages[0].state, 'complete')
  assert.equal(timeline.stages[1].date, '2026-12-19T07:00:00Z')
  assert.equal(timeline.stages[2].state, 'complete')
  assert.equal(timeline.stages[3].state, 'unrecorded')
  assert.equal(timeline.stages[4].state, 'complete')
  assert.equal(timeline.stages[5].date, '2026-12-20T07:45:00Z')
  assert.equal(timeline.stages[6].state, 'current')
  assert.equal(timeline.stages[7].state, 'scheduled')
  assert.equal(timeline.stages[7].planned, true)
  assert.equal(timeline.stages[8].date, '2026-12-25T10:00:00Z')
  assert.equal(timeline.stages[9].state, 'upcoming')
  assert.equal(timeline.stages[10].state, 'upcoming')
  assert.equal(timeline.stages[11].state, 'upcoming')
  assert.equal(timeline.message, '')
})

test('issues-found inspection does not present rental completion as complete', () => {
  const timeline = getBookingTrackingTimeline('active', {
    status: 'collected',
    collected_at: '2026-12-25T10:00:00Z',
    return_inspection: {
      result: 'issues_found',
      inspected_at: '2026-12-25T11:00:00Z',
    },
  })

  assert.equal(timeline.stages[9].state, 'complete')
  assert.equal(timeline.stages[10].state, 'current')
  assert.equal(timeline.stages[11].state, 'upcoming')
  assert.match(timeline.stages[10].detail, /Issues found/)
})
