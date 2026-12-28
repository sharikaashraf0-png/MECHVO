import { useState } from 'react'
import { clearAuthSession, fetchCurrentUser, loginWithEmail, saveAccessToken } from '../api/auth.js'
import { getLoginDestination, shouldShowCustomerRegistration } from './loginDestinations.js'
import './Login.css'

const LOGO_URL = '/mechvo-logo.png'

export default function Login() {
  const [role, setRole] = useState('customer')
  const [showPassword, setShowPassword] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [apiError, setApiError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setApiError('')
    setIsSubmitting(true)

    try {
      const tokenResponse = await loginWithEmail(email.trim(), password)
      saveAccessToken(tokenResponse.access_token)
      const user = await fetchCurrentUser(tokenResponse.access_token)

      if (user.role !== role) {
        clearAuthSession()
        const accountNames = {
          admin: 'Admin',
          customer: 'Customer',
        }
        throw new Error(`This account is registered as ${accountNames[user.role] || 'another account type'}. Choose ${accountNames[role]} and sign in again.`)
      }

      window.location.assign(getLoginDestination(user.role))
    } catch (error) {
      clearAuthSession()
      setApiError(error.message || 'Sign in failed. Please check your details and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-brand" aria-hidden="true" />
      <main className="login-main">
        <div className="login-layout">
          <section className="login-card" aria-label="Sign in">
            <div className="login-aura login-aura-top" />
            <div className="login-aura login-aura-bottom" />
            <div className="login-card-logo"><img src={LOGO_URL} alt="MECHVO Logo" /></div>

            <div className="role-switcher" aria-label="Choose account type" role="group">
              <button type="button" className={role === 'customer' ? 'role-option active' : 'role-option'} aria-pressed={role === 'customer'} onClick={() => setRole('customer')}>
                <span className="material-symbols-outlined" aria-hidden="true">domain</span><span>Customer</span>
              </button>
              <button type="button" className={role === 'admin' ? 'role-option active' : 'role-option'} aria-pressed={role === 'admin'} onClick={() => setRole('admin')}>
                <span className="material-symbols-outlined" aria-hidden="true">engineering</span><span>Admin</span>
              </button>
            </div>

            <div className="login-heading">
              <h1>Welcome Back!</h1>
              <p>{role === 'customer' ? 'Sign in to manage your equipment rentals.' : 'Sign in to manage MECHVO operations.'}</p>
            </div>

            <form className="login-form" onSubmit={handleSubmit}>
              <div className="field-group">
                <label htmlFor="mechvo-email">Email Address</label>
                <div className="input-wrap">
                  <span className="material-symbols-outlined field-icon" aria-hidden="true">mail</span>
                  <input id="mechvo-email" type="email" autoComplete="email" inputMode="email" placeholder="name@company.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
                </div>
              </div>
              <div className="field-group">
                <label htmlFor="mechvo-password">Password</label>
                <div className="input-wrap">
                  <span className="material-symbols-outlined field-icon" aria-hidden="true">lock</span>
                  <input id="mechvo-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={password} onChange={(event) => setPassword(event.target.value)} required />
                  <button className="password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>
                    <span className="material-symbols-outlined" aria-hidden="true">{showPassword ? 'visibility_off' : 'visibility'}</span>
                  </button>
                </div>
              </div>
              <div className="login-utilities">
                <div className="remember-control" aria-label="Sign-in session is stored for this browser tab"><span className="custom-checkbox" aria-hidden="true"><span className="material-symbols-outlined">check</span></span><span>Sign-in stays active for this tab</span></div>
                <a href="/forgot-password">Forgot Password?</a>
              </div>
              {apiError && <p className="login-api-message" role="alert">{apiError}</p>}
              <button className="sign-in-button" type="submit" disabled={isSubmitting}><span>{isSubmitting ? 'Signing In…' : 'Sign In to MECHVO'}</span><span className="material-symbols-outlined" aria-hidden="true">{isSubmitting ? 'hourglass_top' : 'arrow_forward'}</span></button>
            </form>

            {shouldShowCustomerRegistration(role) && <div className="create-account"><span>Don't have an account?</span><a href="/register">Create Account</a></div>}
          </section>

          <aside className="security-card" aria-label="Security status">
            <div className="security-details">
              <div className="security-icon"><span className="material-symbols-outlined" aria-hidden="true">verified_user</span></div>
              <div className="security-copy"><span className="security-title">MECHVO Account Access</span><span className="security-subtitle">Equipment rentals and operations</span></div>
            </div>
            <div className="online-status"><span className="online-dot" /><span>ONLINE</span></div>
          </aside>
        </div>
      </main>

      <footer className="login-footer">
        <nav className="footer-links" aria-label="Footer">
          <a href="#privacy">Privacy Policy</a><span>•</span><a href="#terms">Terms of Service</a><span>•</span><a href="#support">Contact Us</a>
        </nav>
        <a className="operations-link" href="tel:18005550199"><span className="material-symbols-outlined" aria-hidden="true">support_agent</span>24/7 Operations Desk</a>
      </footer>
    </div>
  )
}
