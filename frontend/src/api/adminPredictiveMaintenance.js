import { authenticatedRequest } from './auth.js'

export function getEquipmentAssessments() {
  return authenticatedRequest('/admin/predictive-maintenance/equipment')
}


export function getEquipmentPrediction(id) {
  return authenticatedRequest(
    `/admin/predictive-maintenance/equipment/${id}/prediction`
  )
}

export function saveEquipmentPrediction(id, profile) {
  return authenticatedRequest(
    `/admin/predictive-maintenance/equipment/${id}/prediction`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    }
  )
}


export function getPredictionInputs(id) {
  return authenticatedRequest(
    `/admin/predictive-maintenance/equipment/${id}/prediction-inputs`
  )
}
