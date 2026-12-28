const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || '/api'
const ACCESS_TOKEN_KEY = 'mechvo.auth.accessToken'

function getErrorMessage(payload, fallback) {
  if (typeof payload?.detail === 'string') return payload.detail
  if (Array.isArray(payload?.detail)) {
    return payload.detail
      .map((item) => {
        if (!item?.msg) return ''
        const field = item.loc?.at(-1)
        return field && field !== 'body' ? `${String(field).replaceAll('_', ' ')}: ${item.msg}` : item.msg
      })
      .filter(Boolean)
      .join(' ')
  }
  return fallback
}

function parseJsonResponse(responseText) {
  try {
    return JSON.parse(responseText || '{}')
  } catch {
    return {}
  }
}

async function request(path, options = {}) {
  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    })
  } catch {
    throw new Error('Cannot reach the MECHVO server. Make sure FastAPI is running.')
  }

  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && /^Bearer\s+\S+/i.test(options.headers?.Authorization || '')) {
      clearAuthSession()
      throw new Error('Your sign-in session has expired. Please sign in again.')
    }
    throw new Error(getErrorMessage(payload, 'The request could not be completed.'))
  }
  return payload
}

// Equipment endpoints require the access token returned by login.
export function getAccessToken() {
  try {
    return window.sessionStorage.getItem(ACCESS_TOKEN_KEY)
  } catch {
    return null
  }
}

export function authenticatedRequest(path, options = {}) {
  const accessToken = getAccessToken()
  if (!accessToken) {
    throw new Error('Please sign in again to continue.')
  }
  return request(path, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${accessToken}` },
  })
}

export async function authenticatedFetch(path, options = {}) {
  const accessToken = getAccessToken()
  if (!accessToken) {
    throw new Error('Please sign in again to continue.')
  }

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    throw new Error('Cannot reach the MECHVO server. Make sure FastAPI is running.')
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    if (response.status === 401) {
      clearAuthSession()
      throw new Error('Your sign-in session has expired. Please sign in again.')
    }
    throw new Error(getErrorMessage(payload, 'The request could not be completed.'))
  }
  return response
}

export function uploadAuthenticated(path, formData, onProgress) {
  const accessToken = getAccessToken()
  if (!accessToken) {
    return Promise.reject(new Error('Please sign in again to continue.'))
  }

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', `${API_BASE_URL}${path}`)
    request.setRequestHeader('Authorization', `Bearer ${accessToken}`)
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    })
    request.addEventListener('error', () => {
      reject(new Error('Cannot reach the MECHVO server. Make sure FastAPI is running.'))
    })
    request.addEventListener('load', () => {
      const payload = parseJsonResponse(request.responseText)
      if (request.status < 200 || request.status >= 300) {
        if (request.status === 401) {
          clearAuthSession()
          reject(new Error('Your sign-in session has expired. Please sign in again.'))
          return
        }
        reject(new Error(getErrorMessage(payload, 'The upload could not be completed.')))
        return
      }
      resolve(payload)
    })
    request.send(formData)
  })
}

export function registerAccount(details) {
  return request('/auth/register', { method: 'POST', body: JSON.stringify(details) })
}

export function loginWithEmail(email, password) {
  return request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
}

export function requestPasswordReset(email) {
  return request('/auth/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export function confirmPasswordReset(token, password, confirmPassword) {
  return request('/auth/password-reset/confirm', {
    method: 'POST',
    body: JSON.stringify({ token, password, confirm_password: confirmPassword }),
  })
}

export function fetchCurrentUser(accessToken) {
  return request('/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  })
}

export function fetchCustomerProfile() {
  return authenticatedRequest('/auth/profile')
}

export function updateCustomerProfile(profile) {
  return authenticatedRequest('/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(profile),
  })
}

export function saveAccessToken(accessToken) {
  try {
    window.sessionStorage.removeItem('mechvo-admin-ai-thread-v1')
    window.sessionStorage.removeItem('mechvo-admin-chat-session')
    window.sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken)
    window.dispatchEvent(new Event('mechvo-auth-changed'))
  } catch {
    throw new Error('This browser could not save your sign-in session. Check its storage settings and try again.')
  }
}

export function clearAuthSession() {
  try {
    window.sessionStorage.removeItem(ACCESS_TOKEN_KEY)
    window.sessionStorage.removeItem('mechvo-admin-ai-thread-v1')
    window.sessionStorage.removeItem('mechvo-admin-chat-session')
    window.dispatchEvent(new Event('mechvo-auth-changed'))
  } catch {
    // Continue to login even if browser storage is unavailable.
  }
}
