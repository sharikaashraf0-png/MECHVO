import { authenticatedRequest } from './auth.js'

export async function listCatalogueEntries() {
  return authenticatedRequest('/catalogue')
}

export async function getCatalogueEntry(entryId) {
  return authenticatedRequest(`/catalogue/${encodeURIComponent(entryId)}`)
}