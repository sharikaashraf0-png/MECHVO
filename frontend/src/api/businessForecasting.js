import { authenticatedRequest } from './auth.js'

export function getBusinessForecast(assumptions = {}) {
  const query = new URLSearchParams(assumptions)

  return authenticatedRequest(
    `/admin/forecasting?${query}`
  )
}
