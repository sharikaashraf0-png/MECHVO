import assert from 'node:assert/strict'
import test from 'node:test'
import { saveAccessToken } from './auth.js'
import { sendCustomerAssistantMessage } from './customerAssistant.js'

test('customer assistant sends conversation to the authenticated backend endpoint', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  let request

  globalThis.window = { sessionStorage: { getItem: () => 'customer-session-token' } }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return {
      ok: true,
      json: async () => ({ reply: 'Try a mini excavator.', recommendations: [] }),
    }
  }

  try {
    const response = await sendCustomerAssistantMessage('I need to dig a foundation.', [
      { role: 'user', content: 'I am building a house.' },
    ])
    assert.match(request.url, /\/customer-assistant\/chat$/)
    assert.equal(request.options.method, 'POST')
    assert.equal(request.options.headers.Authorization, 'Bearer customer-session-token')
    assert.deepEqual(JSON.parse(request.options.body), {
      message: 'I need to dig a foundation.',
      history: [{ role: 'user', content: 'I am building a house.' }],
    })
    assert.equal(response.reply, 'Try a mini excavator.')
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})

test('customer assistant sends optional image and date range without sending an amount', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  let request

  globalThis.window = { sessionStorage: { getItem: () => 'customer-session-token' } }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return { ok: true, json: async () => ({ reply: 'Checked the requested dates.', recommendations: [] }) }
  }

  try {
    await sendCustomerAssistantMessage('Check availability', [], {
      image: { mime_type: 'image/png', data: 'aGVsbG8=' },
      availabilityStartDate: '2027-01-01',
      availabilityEndDate: '2027-01-04',
    })
    assert.deepEqual(JSON.parse(request.options.body), {
      message: 'Check availability',
      history: [],
      image: { mime_type: 'image/png', data: 'aGVsbG8=' },
      availability_start_date: '2027-01-01',
      availability_end_date: '2027-01-04',
    })
    assert.equal(JSON.parse(request.options.body).amount, undefined)
    assert.equal(request.options.headers.Authorization, 'Bearer customer-session-token')
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})

test('expired assistant authentication clears the old token and does not retry', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const values = new Map([['mechvo.auth.accessToken', 'expired-token']])
  let requestCount = 0
  globalThis.window = { dispatchEvent: () => true, sessionStorage: {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  } }
  globalThis.fetch = async () => {
    requestCount += 1
    return { ok: false, status: 401, json: async () => ({ detail: 'Invalid or expired access token.' }) }
  }

  try {
    await assert.rejects(
      sendCustomerAssistantMessage('Identify this machine', [], { image: { mime_type: 'image/png', data: 'aGVsbG8=' } }),
      /sign-in session has expired.*sign in again/i,
    )
    assert.equal(requestCount, 1)
    assert.equal(values.has('mechvo.auth.accessToken'), false)
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})

test('assistant reads a newly saved token for subsequent image requests', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const values = new Map()
  const headers = []
  globalThis.window = { dispatchEvent: () => true, sessionStorage: {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  } }
  globalThis.fetch = async (_url, options) => {
    headers.push(options.headers.Authorization)
    return { ok: true, json: async () => ({ reply: 'Photo checked.', recommendations: [] }) }
  }

  try {
    saveAccessToken('first-valid-token')
    await sendCustomerAssistantMessage('Identify photo', [], { image: { mime_type: 'image/png', data: 'aGVsbG8=' } })
    saveAccessToken('new-login-token')
    await sendCustomerAssistantMessage('Identify another photo', [], { image: { mime_type: 'image/png', data: 'aGVsbG8=' } })
    assert.deepEqual(headers, ['Bearer first-valid-token', 'Bearer new-login-token'])
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})
