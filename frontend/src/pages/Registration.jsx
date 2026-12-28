import { useState } from 'react'
import { registerAccount } from '../api/auth.js'
import './Registration.css'

const equipmentCategories = [
  { label: 'Earthmoving & Excavators', icon: 'front_loader' },
  { label: 'Aerial Work Platforms / Lifts', icon: 'vertical_align_top' },
  { label: 'Compaction & Paving', icon: 'road' },
  { label: 'Material Handling & Forklifts', icon: 'forklift' },
  { label: 'Power & Generators', icon: 'bolt' },
  { label: 'Concrete & Masonry', icon: 'foundation' },
]

const initialForm = {
  fullName: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
  terms: true,
}

function Field({ id, label, icon, error, children }) {
  return (
    <div className="registration-field">
      <label className="registration-label" htmlFor={id}>
        {label} <span className="required-mark" aria-hidden="true">*</span>
      </label>
      <div className="registration-input-wrap">
        <span className="material-symbols-outlined registration-input-icon" aria-hidden="true">{icon}</span>
        {children}
      </div>
      {error && <p className="registration-error" role="alert">{error}</p>}
    </div>
  )
}

export default function Registration() {
  const [form, setForm] = useState(initialForm)
  const [errors, setErrors] = useState({})
  const [visiblePasswords, setVisiblePasswords] = useState({ password: false, confirmPassword: false })
  const [selectedCategories, setSelectedCategories] = useState([])
  const [registeredName, setRegisteredName] = useState('')
  const [registeredEmail, setRegisteredEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [apiError, setApiError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function updateField(event) {
    const { name, value, checked, type } = event.target
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }))
    setErrors((current) => ({ ...current, [name]: '' }))
  }

  function togglePassword(field) {
    setVisiblePasswords((current) => ({ ...current, [field]: !current[field] }))
  }

  function toggleCategory(category) {
    setSelectedCategories((current) => current.includes(category)
      ? current.filter((item) => item !== category)
      : [...current, category])
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setApiError('')
    const nextErrors = {}
    const cleanName = form.fullName.trim()
    const cleanEmail = form.email.trim()
    const phoneDigits = form.phone.replace(/\D/g, '')

    if (!cleanName) nextErrors.fullName = 'Please enter your full name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) nextErrors.email = 'Please enter a valid email address.'
    if (phoneDigits.length < 7) nextErrors.phone = 'Please enter a valid phone number.'
    if (form.password.length < 8) nextErrors.password = 'Please create a password (minimum 8 characters).'
    if (!form.confirmPassword || form.confirmPassword !== form.password) nextErrors.confirmPassword = 'Passwords do not match.'
    if (!form.terms) nextErrors.terms = 'Please agree to continue.'

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      document.getElementById(Object.keys(nextErrors)[0])?.focus()
      return
    }

    setIsSubmitting(true)
    try {
      const user = await registerAccount({
        full_name: cleanName,
        email: cleanEmail,
        password: form.password,
        phone: form.phone.trim(),
        role: 'customer',
      })
      setRegisteredName(user.full_name)
      setRegisteredEmail(user.email)
      setSubmitted(true)
    } catch (error) {
      setApiError(error.message || 'Registration failed. Please check your details and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="registration-page">
      <div className="registration-shell">
        <header className="registration-heading">
          <img className="registration-logo" src="/mechvo-logo.png" alt="MECHVO Smart Equipment Rentals" />
          <div className="registration-badge"><span className="registration-badge-dot" />Customer Registration</div>
          <h1>{submitted ? 'Registration Complete' : 'Create Your Account'}</h1>
          <p>Join MECHVO to manage construction equipment rentals, telematics, and site requests.</p>
        </header>

        {submitted ? (
          <section className="registration-card registration-success" aria-live="polite">
            <div className="success-icon"><span className="material-symbols-outlined" aria-hidden="true">check_circle</span></div>
            <span className="registration-eyebrow">Account created</span>
            <h2>Registration complete</h2>
            <p>Your MECHVO customer account was created. You can now sign in with your email and password.</p>
            <div className="registration-summary">
              <span>Account holder</span><strong>{registeredName}<br />{registeredEmail}</strong>
            </div>
            <a className="registration-primary-button" href="/login">Go to Login Now <span aria-hidden="true">→</span></a>
          </section>
        ) : (
          <section className="registration-card">
            <form className="registration-form" noValidate onSubmit={handleSubmit}>
              <Field id="fullName" label="Full Name" icon="person" error={errors.fullName}>
                <input id="fullName" name="fullName" type="text" autoComplete="name" placeholder="Enter your full name" value={form.fullName} onChange={updateField} aria-invalid={Boolean(errors.fullName)} />
              </Field>

              <Field id="email" label="Email Address" icon="mail" error={errors.email}>
                <input id="email" name="email" type="email" autoComplete="email" placeholder="Enter your email" value={form.email} onChange={updateField} aria-invalid={Boolean(errors.email)} />
              </Field>

              <Field id="phone" label="Phone Number" icon="call" error={errors.phone}>
                <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="Enter your phone number" value={form.phone} onChange={updateField} aria-invalid={Boolean(errors.phone)} />
              </Field>

              <Field id="password" label="Password" icon="lock" error={errors.password}>
                <input id="password" name="password" type={visiblePasswords.password ? 'text' : 'password'} autoComplete="new-password" placeholder="Create a password" value={form.password} onChange={updateField} aria-invalid={Boolean(errors.password)} />
                <button className="registration-password-toggle" type="button" aria-label={visiblePasswords.password ? 'Hide password' : 'Show password'} onClick={() => togglePassword('password')}>
                  <span className="material-symbols-outlined" aria-hidden="true">{visiblePasswords.password ? 'visibility_off' : 'visibility'}</span>
                </button>
              </Field>

              <Field id="confirmPassword" label="Confirm Password" icon="lock_reset" error={errors.confirmPassword}>
                <input id="confirmPassword" name="confirmPassword" type={visiblePasswords.confirmPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Re-enter your password" value={form.confirmPassword} onChange={updateField} aria-invalid={Boolean(errors.confirmPassword)} />
                <button className="registration-password-toggle" type="button" aria-label={visiblePasswords.confirmPassword ? 'Hide confirm password' : 'Show confirm password'} onClick={() => togglePassword('confirmPassword')}>
                  <span className="material-symbols-outlined" aria-hidden="true">{visiblePasswords.confirmPassword ? 'visibility_off' : 'visibility'}</span>
                </button>
              </Field>

              <fieldset className="category-fieldset">
                <div className="category-heading-row">
                  <legend><span className="material-symbols-outlined" aria-hidden="true">category</span>Equipment Category Interests</legend>
                  <span className="optional-badge">Optional</span>
                </div>
                <p>Select equipment types you plan to rent or track:</p>
                <div className="category-grid">
                  {equipmentCategories.map(({ label, icon }) => {
                    const selected = selectedCategories.includes(label)
                    return (
                      <button key={label} className={selected ? 'category-option is-selected' : 'category-option'} type="button" aria-pressed={selected} onClick={() => toggleCategory(label)}>
                        <span className="category-option-copy"><span className="material-symbols-outlined" aria-hidden="true">{icon}</span>{label}</span>
                        {selected && <span className="material-symbols-outlined category-check" aria-hidden="true">check</span>}
                      </button>
                    )
                  })}
                </div>
              </fieldset>

              <div className="terms-row">
                <input id="terms" name="terms" type="checkbox" checked={form.terms} onChange={updateField} aria-invalid={Boolean(errors.terms)} />
                <label htmlFor="terms">I agree to the <span>Terms of Service</span> &amp; <span>Equipment Rental Policy</span></label>
              </div>
              {errors.terms && <p className="registration-error terms-error" role="alert">{errors.terms}</p>}

              {apiError && <p className="registration-api-error" role="alert">{apiError}</p>}

              <button className="registration-primary-button" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Creating Account…' : 'Create Account'} <span aria-hidden="true">→</span></button>
              <p className="registration-login-prompt">Already have an account? <a href="/login">Log in</a></p>
            </form>
          </section>
        )}

        <footer className="registration-trust-footer" aria-label="Security and support information">
          <span><span className="material-symbols-outlined" aria-hidden="true">verified_user</span>MECHVO Account</span>
          <i aria-hidden="true">•</i>
          <span><span className="material-symbols-outlined" aria-hidden="true">precision_manufacturing</span>Equipment Rentals</span>
          <i aria-hidden="true">•</i>
          <span><span className="material-symbols-outlined" aria-hidden="true">support_agent</span>MECHVO Support</span>
        </footer>
      </div>
    </main>
  )
}
