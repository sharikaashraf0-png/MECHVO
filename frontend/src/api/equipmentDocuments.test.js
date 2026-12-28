import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deleteEquipmentDocument,
  fetchEquipmentDocumentFile,
  filterEquipmentDocumentsForUnit,
  listAdminEquipmentDocuments,
  listApprovedEquipmentDocuments,
  updateEquipmentDocument,
} from './equipmentDocuments.js'

test('filters approved listing documents to the selected physical equipment', () => {
  const documents = [
    { id: 1, equipment_id: 2, original_filename: 'CAT 320 insurance sample.pdf' },
    { id: 2, equipment_id: 3, original_filename: 'Other excavator inspection.pdf' },
  ]

  assert.deepEqual(filterEquipmentDocumentsForUnit(documents, '2'), [documents[0]])
  assert.deepEqual(filterEquipmentDocumentsForUnit(documents, 3), [documents[1]])
  assert.deepEqual(filterEquipmentDocumentsForUnit(documents, null), [])
})

test('uses authenticated equipment document management and approved customer endpoints', async (t) => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.window = { sessionStorage: { getItem: () => 'document-session' } }
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return { ok: true, json: async () => ({ id: 9 }), blob: async () => new Blob(['sample']), headers: { get: () => 'application/pdf' } }
  }
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  })

  await listAdminEquipmentDocuments(7)
  await listApprovedEquipmentDocuments(4)
  await updateEquipmentDocument(9, { customer_visibility: 'customer_approved' })
  await deleteEquipmentDocument(9)
  const file = await fetchEquipmentDocumentFile(9, { audience: 'customer', disposition: 'download' })

  assert.deepEqual(requests.map(({ url, options }) => [url, options.method || 'GET']), [
    ['/api/equipment-documents/admin/7', 'GET'],
    ['/api/equipment-documents/listings/4', 'GET'],
    ['/api/equipment-documents/admin/documents/9', 'PATCH'],
    ['/api/equipment-documents/admin/documents/9', 'DELETE'],
    ['/api/equipment-documents/customer/documents/9/download', 'GET'],
  ])
  assert.ok(requests.every(({ options }) => options.headers.Authorization === 'Bearer document-session'))
  assert.equal(file.contentType, 'application/pdf')
  assert.equal(await file.blob.text(), 'sample')
})
