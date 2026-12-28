import { authenticatedRequest } from './auth.js'
export { toEquipmentPayload, toEquipmentUnitUpdatePayload, toEquipmentView } from './equipmentUtils.js'

// Keep backend field names in one place so all equipment screens use the same API.
export function listEquipment() {
  return authenticatedRequest('/equipment')
}

export function getEquipment(equipmentId) {
  return authenticatedRequest(`/equipment/${encodeURIComponent(equipmentId)}`)
}

export function createEquipment(details) {
  return authenticatedRequest('/equipment', {
    method: 'POST',
    body: JSON.stringify(details),
  })
}

export function createEquipmentBatch(details, quantity) {
  return authenticatedRequest('/equipment/bulk', {
    method: 'POST',
    body: JSON.stringify({ equipment: details, quantity: Number(quantity) }),
  })
}

export function updateEquipment(equipmentId, details) {
  return authenticatedRequest(`/equipment/${encodeURIComponent(equipmentId)}`, {
    method: 'PUT',
    body: JSON.stringify(details),
  })
}

export function deleteEquipment(equipmentId) {
  return authenticatedRequest(`/equipment/${encodeURIComponent(equipmentId)}`, {
    method: 'DELETE',
  })
}
