import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deleteAdminDocument,
  listAdminBookingDocuments,
  listCustomerDocuments,
} from './documents.js'
import {
  isCurrentBookingDocumentListRequest,
  removeBookingDocument,
  uploadAndAppendBookingDocument,
} from '../features/admin/adminBookingDocumentsUtils.js'

test('two booking uploads persist across a fresh list and deleting one preserves the other', async (t) => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const previousXhr = globalThis.XMLHttpRequest
  const requests = []
  const storedDocuments = []
  let nextId = 1
  let listRequestCount = 0
  let resolveInitialList
  globalThis.window = { sessionStorage: { getItem: () => 'booking-document-token' } }
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    if (url.includes('/documents/admin/bookings/41')) {
      const snapshot = [...storedDocuments]
      listRequestCount += 1
      if (listRequestCount === 1) {
        return new Promise((resolve) => {
          resolveInitialList = () => resolve({ ok: true, json: async () => snapshot })
        })
      }
      return { ok: true, json: async () => [...storedDocuments] }
    }
    if (url.endsWith('/documents')) return { ok: true, json: async () => [] }
    if (options.method === 'DELETE') {
      const documentId = Number(url.split('/').at(-1))
      const index = storedDocuments.findIndex((item) => item.id === documentId)
      if (index >= 0) storedDocuments.splice(index, 1)
    }
    return { ok: true, json: async () => ({}) }
  }
  globalThis.XMLHttpRequest = class MockXmlHttpRequest {
    constructor() {
      this.upload = { addEventListener() {} }
      this.listeners = {}
      this.status = 201
    }
    open(method, url) { this.method = method; this.url = url }
    setRequestHeader(name, value) { this.authorization = [name, value] }
    addEventListener(event, callback) { this.listeners[event] = callback }
    send(body) {
      this.body = body
      requests.push({ url: this.url, options: { method: this.method, Authorization: this.authorization, body } })
      const file = body.get('file')
      const document = {
        id: nextId++,
        booking_id: Number(body.get('booking_id')),
        document_type: body.get('document_type'),
        original_filename: file.name,
      }
      storedDocuments.unshift(document)
      this.responseText = JSON.stringify(document)
      this.listeners.load()
    }
  }
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
    if (previousXhr === undefined) delete globalThis.XMLHttpRequest
    else globalThis.XMLHttpRequest = previousXhr
  })

  let visibleDocuments = []
  const requestIdRef = { current: 1 }
  const setDocuments = (update) => { visibleDocuments = update(visibleDocuments) }
  const staleInitialRequestId = requestIdRef.current
  const initialListPromise = listAdminBookingDocuments(41)
  const first = await uploadAndAppendBookingDocument({
    bookingId: 41,
    documentType: 'booking_confirmation',
    file: new File(['pdf'], 'confirmation.pdf', { type: 'application/pdf' }),
    requestIdRef,
    setDocuments,
  })
  assert.equal(isCurrentBookingDocumentListRequest(staleInitialRequestId, requestIdRef.current), false)
  const second = await uploadAndAppendBookingDocument({
    bookingId: 41,
    documentType: 'invoice',
    file: new File(['pdf'], 'invoice.pdf', { type: 'application/pdf' }),
    requestIdRef,
    setDocuments,
  })
  assert.deepEqual(visibleDocuments.map((document) => document.id), [second.id, first.id])
  resolveInitialList()
  const staleInitialDocuments = await initialListPromise
  if (isCurrentBookingDocumentListRequest(staleInitialRequestId, requestIdRef.current)) {
    visibleDocuments = staleInitialDocuments
  }
  assert.deepEqual(visibleDocuments.map((document) => document.id), [second.id, first.id])
  const refreshedDocuments = await listAdminBookingDocuments(41)
  visibleDocuments = refreshedDocuments
  await deleteAdminDocument(first.id)
  visibleDocuments = removeBookingDocument(visibleDocuments, first.id)
  const afterDelete = await listAdminBookingDocuments(41)
  visibleDocuments = afterDelete
  await listCustomerDocuments()

  assert.deepEqual(refreshedDocuments.map((document) => [document.document_type, document.original_filename]), [
    ['invoice', 'invoice.pdf'],
    ['booking_confirmation', 'confirmation.pdf'],
  ])
  assert.deepEqual(afterDelete.map((document) => document.id), [second.id])
  assert.deepEqual(visibleDocuments.map((document) => document.id), [second.id])
  assert.deepEqual(requests.map(({ url, options }) => [url, options.method || 'GET']), [
    ['/api/documents/admin/bookings/41', 'GET'],
    ['/api/documents/admin', 'POST'],
    ['/api/documents/admin', 'POST'],
    ['/api/documents/admin/bookings/41', 'GET'],
    ['/api/documents/admin/1', 'DELETE'],
    ['/api/documents/admin/bookings/41', 'GET'],
    ['/api/documents', 'GET'],
  ])
  assert.equal(requests[1].options.body.get('booking_id'), '41')
  assert.equal(requests[1].options.body.get('document_type'), 'booking_confirmation')
  assert.equal(requests[2].options.body.get('booking_id'), '41')
  assert.equal(requests[2].options.body.get('document_type'), 'invoice')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer booking-document-token')
  assert.equal(requests[0].options.cache, 'no-store')
  assert.equal(requests[4].options.headers.Authorization, 'Bearer booking-document-token')
  assert.equal(requests[6].options.headers.Authorization, 'Bearer booking-document-token')
})
