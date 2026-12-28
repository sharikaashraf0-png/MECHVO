import assert from 'node:assert/strict'
import test from 'node:test'
import { getPasswordResetToken, passwordsMatch } from './passwordResetUtils.js'

test('reads a reset token from the URL fragment without exposing it in a request URL', () => {
  assert.equal(getPasswordResetToken('#token=signed-token%2Bvalue'), 'signed-token+value')
  assert.equal(getPasswordResetToken(''), '')
  assert.equal(getPasswordResetToken(null), '')
})

test('checks password confirmation before submitting a reset', () => {
  assert.equal(passwordsMatch('New-password-123', 'New-password-123'), true)
  assert.equal(passwordsMatch('New-password-123', 'Different-password'), false)
})
