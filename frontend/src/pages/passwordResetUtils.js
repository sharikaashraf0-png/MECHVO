export function getPasswordResetToken(hash) {
  if (typeof hash !== 'string') return ''
  return new URLSearchParams(hash.replace(/^#/, '')).get('token') || ''
}

export function passwordsMatch(password, confirmation) {
  return password === confirmation
}
