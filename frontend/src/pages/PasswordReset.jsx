import { useState } from 'react'
import { confirmPasswordReset, requestPasswordReset } from '../api/auth.js'
import { getPasswordResetToken, passwordsMatch } from './passwordResetUtils.js'
import './Login.css'
import './PasswordReset.css'

const LOGO_URL = '/mechvo-logo.png'

export default function PasswordReset({ mode }) {
  const isRequest = mode === 'request'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const resetToken = getPasswordResetToken(window.location.hash)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!isRequest && !passwordsMatch(password, confirmation)) {
      setError('The passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      const result = isRequest
        ? await requestPasswordReset(email.trim())
        : await confirmPasswordReset(resetToken, password, confirmation)
      setMessage(result.message)
      setPassword('')
      setConfirmation('')
    } catch (requestError) {
      setError(requestError.message || 'The request could not be completed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="login-page password-reset-page">
      <main className="login-main">
        <div className="login-layout">
          <section className="login-card" aria-labelledby="password-reset-title">
            <div className="login-card-logo"><img src={LOGO_URL} alt="MECHVO" /></div>
            <header className="login-heading">
              <h1 id="password-reset-title">{isRequest ? 'Forgot Password?' : 'Choose a New Password'}</h1>
              <p>{isRequest
                ? 'Enter your email address to request a password reset link.'
                : 'Enter and confirm your new password.'}</p>
            </header>

            {isRequest && message && <p className="password-reset-success" role="status">{message}</p>}
            {!isRequest && !resetToken && <p className="login-api-message" role="alert">This reset link is missing or invalid. Request a new link to continue.</p>}
            {!isRequest && message && <p className="password-reset-success" role="status">{message}</p>}

            {(!message || isRequest) && (isRequest || resetToken) && (
              <form className="login-form" onSubmit={handleSubmit}>
                {isRequest ? (
                  <div className="field-group">
                    <label htmlFor="reset-email">Email Address</label>
                    <input className="password-reset-input" id="reset-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
                  </div>
                ) : (
                  <>
                    <div className="field-group">
                      <label htmlFor="new-password">New Password</label>
                      <input className="password-reset-input" id="new-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} required />
                    </div>
                    <div className="field-group">
                      <label htmlFor="confirm-password">Confirm New Password</label>
                      <input className="password-reset-input" id="confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
                    </div>
                  </>
                )}
                {error && <p className="login-api-message" role="alert">{error}</p>}
                <button className="sign-in-button" type="submit" disabled={submitting}>
                  <span>{submitting ? 'Please wait…' : isRequest ? 'Send Reset Link' : 'Save New Password'}</span>
                </button>
              </form>
            )}

            <a className="password-reset-back" href="/login">Back to Sign In</a>
          </section>
        </div>
      </main>
      <footer className="login-footer"><a className="operations-link" href="#support">Contact Us</a></footer>
    </div>
  )
}
