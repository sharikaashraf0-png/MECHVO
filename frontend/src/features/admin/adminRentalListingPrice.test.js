import assert from 'node:assert/strict'
import test from 'node:test'
import { formatAdminDailyRate, parsePositiveAdminDailyRate } from './adminRentalListingPrice.js'

test('formats admin daily prices as INR per day', () => {
  assert.equal(formatAdminDailyRate(15000), '₹15,000 / day')
})

test('accepts a valid positive daily price', () => {
  assert.equal(parsePositiveAdminDailyRate('15000'), 15000)
  assert.equal(parsePositiveAdminDailyRate(15000), 15000)
  assert.equal(parsePositiveAdminDailyRate('12.50'), 12.5)
  assert.equal(parsePositiveAdminDailyRate('.50'), 0.5)
})

test('rejects empty and nonnumeric daily prices', () => {
  assert.throws(() => parsePositiveAdminDailyRate(''), /Enter a daily rental price/)
  assert.throws(() => parsePositiveAdminDailyRate('  '), /Enter a daily rental price/)
  assert.throws(() => parsePositiveAdminDailyRate('abc'), /valid numeric price/)
  assert.throws(() => parsePositiveAdminDailyRate('1.234'), /valid numeric price/)
})

test('rejects zero and negative daily prices', () => {
  assert.throws(() => parsePositiveAdminDailyRate('0'), /greater than zero/)
  assert.throws(() => parsePositiveAdminDailyRate('-5'), /greater than zero/)
})
