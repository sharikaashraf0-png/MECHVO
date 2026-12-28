import { useEffect, useRef, useState } from 'react'
import { authenticatedRequest, clearAuthSession } from '../../api/auth.js'
import './AdminProfile.css'

const emptyPasswords = {
  current_password: '',
  new_password: '',
  confirm_password: '',
}

function formatDate(value) {
  if (!value) return 'Not available'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not available'
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date)
}

function PasswordField({ label, name, value, onChange, disabled }) {
  const [visible, setVisible] = useState(false)

  return (
    <label className="ap-field">
      {label}
      <div className="ap-password-input">
        <input
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          disabled={disabled}
          required
          minLength={name === 'current_password' ? 1 : 8}
          maxLength={128}
          autoComplete={name === 'current_password'
            ? 'current-password'
            : 'new-password'}
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={`${visible ? 'Hide' : 'Show'} ${label}`}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
    </label>
  )
}

export default function AdminProfile() {
  const [profile, setProfile] = useState(null)
  const [draft, setDraft] = useState({ full_name: '', phone: '' })
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [profileError, setProfileError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const [passwords, setPasswords] = useState(emptyPasswords)
  const [passwordChanged, setPasswordChanged] = useState(false)
  const busyRef = useRef(false)

  useEffect(() => {
    let active = true

    async function loadProfile() {
      try {
        const result = await authenticatedRequest('/auth/admin/profile')
        if (!active) return

        setProfile(result)
        setDraft({
          full_name: result.full_name,
          phone: result.phone || '',
        })
        setLoadError('')
      } catch (error) {
        if (active) setLoadError(error.message)
      } finally {
        if (active) setLoading(false)
      }
    }

    loadProfile()

    return () => { active = false }
  }, [version])

  function refresh() {
    setLoading(true)
    setLoadError('')
    setNotice('')
    setProfileError('')
    setEditing(false)
    setVersion((current) => current + 1)
  }

  function startEditing() {
    setDraft({
      full_name: profile.full_name,
      phone: profile.phone || '',
    })
    setNotice('')
    setProfileError('')
    setEditing(true)
  }

  function cancelEditing() {
    setDraft({
      full_name: profile.full_name,
      phone: profile.phone || '',
    })
    setEditing(false)
    setProfileError('')
  }

  function updateDraft(event) {
    const { name, value } = event.target
    setDraft((current) => ({ ...current, [name]: value }))
  }

  async function saveProfile(event) {
    event.preventDefault()
    if (busyRef.current) return

    const fullName = draft.full_name.trim()

    if (!fullName) {
      setProfileError('Full name is required.')
      return
    }

    busyRef.current = true
    setBusy(true)
    setProfileError('')
    setNotice('')

    try {
      const updated = await authenticatedRequest('/auth/admin/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName,
          phone: draft.phone.trim() || null,
        }),
      })

      setProfile(updated)
      setDraft({
        full_name: updated.full_name,
        phone: updated.phone || '',
      })
      setEditing(false)
      setNotice('Profile updated successfully.')
    } catch (error) {
      setProfileError(error.message)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function updatePassword(event) {
    const { name, value } = event.target
    setPasswords((current) => ({ ...current, [name]: value }))
  }

  function logout() {
    clearAuthSession()
    window.location.assign('/login')
  }

  async function changePassword(event) {
    event.preventDefault()
    if (busyRef.current || passwordChanged) return

    setPasswordError('')

    if (passwords.new_password.length < 8) {
      setPasswordError('Use at least 8 characters.')
      return
    }

    if (passwords.new_password !== passwords.confirm_password) {
      setPasswordError('New passwords do not match.')
      return
    }

    if (passwords.current_password === passwords.new_password) {
      setPasswordError('Choose a different new password.')
      return
    }

    busyRef.current = true
    setBusy(true)

    try {
      await authenticatedRequest('/auth/admin/change-password', {
        method: 'POST',
        body: JSON.stringify(passwords),
      })

      setPasswords(emptyPasswords)
      setPasswordChanged(true)
      clearAuthSession()
    } catch (error) {
      setPasswordError(error.message)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const initials = (profile?.full_name || 'Admin')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  return (
    <main className="ap-page">
      <header className="ap-heading">
        <div>
          <span className="ap-eyebrow">MECHVO / ACCOUNT SETTINGS</span>
          <h1>Admin Profile</h1>
          <p>Manage your administrator account and security settings.</p>
        </div>
        <button
          className="ap-secondary"
          onClick={refresh}
          disabled={loading || busy || passwordChanged}
        >
          Refresh
        </button>
      </header>

      {loading && <div className="ap-card">Loading your profile...</div>}

      {loadError && !loading && (
        <div className="ap-card">
          <p className="ap-error" role="alert">{loadError}</p>
          <button className="ap-primary" onClick={refresh}>Retry</button>
        </div>
      )}

      {passwordChanged && (
        <div className="ap-card">
          <h2>Password changed successfully</h2>
          <p>Sign in using your new password to continue.</p>
          <button className="ap-primary" onClick={logout}>Sign in again</button>
        </div>
      )}

      {profile && !loading && !loadError && !passwordChanged && (
        <div className="ap-layout">
          <aside className="ap-sidebar">
            <section className="ap-card ap-identity">
              <div className="ap-avatar">{initials}</div>
              <h2>{profile.full_name}</h2>
              <span className="ap-role">Administrator</span>
              <div className="ap-details">
                <div>
                  <span>Email address</span>
                  <strong>{profile.email}</strong>
                </div>
                <div>
                  <span>Phone number</span>
                  <strong>{profile.phone || 'Not provided'}</strong>
                </div>
                <div>
                  <span>Admin ID</span>
                  <strong>ADM-{String(profile.id).padStart(4, '0')}</strong>
                </div>
                <div>
                  <span>Member since</span>
                  <strong>{formatDate(profile.created_at)}</strong>
                </div>
              </div>
              <button
                className="ap-primary"
                onClick={editing ? cancelEditing : startEditing}
                disabled={busy}
              >
                {editing ? 'Cancel editing' : 'Edit profile'}
              </button>
            </section>

            <section className="ap-card">
              <h2>Account Security</h2>
              <div className="ap-security-row">
                <span>Account status</span>
                <strong>{profile.is_active ? 'Active' : 'Inactive'}</strong>
              </div>
              <div className="ap-security-row">
                <span>Access level</span>
                <strong>Administrator</strong>
              </div>
              <div className="ap-security-row">
                <span>Authentication</span>
                <strong>Verified session</strong>
              </div>
              <p className="ap-muted">
                Keep your account credentials private.
              </p>
              <button
                className="ap-logout"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Sign out of MECHVO?')) logout()
                }}
              >
                Log out
              </button>
            </section>
          </aside>

          <div className="ap-main">
            <form className="ap-card" onSubmit={saveProfile}>
              <span className="ap-eyebrow">01 / PERSONAL INFORMATION</span>
              <h2>Account Details</h2>
              <p className="ap-muted">
                Update your contact information.
              </p>

              {notice && <p className="ap-success" role="status">{notice}</p>}
              {profileError && <p className="ap-error" role="alert">{profileError}</p>}

              <div className="ap-fields">
                <label className="ap-field">
                  Full name *
                  <input
                    name="full_name"
                    value={draft.full_name}
                    onChange={updateDraft}
                    disabled={!editing || busy}
                    maxLength={150}
                    required
                    autoComplete="name"
                  />
                </label>

                <label className="ap-field">
                  Email address
                  <input type="email" value={profile.email} readOnly />
                </label>

                <label className="ap-field">
                  Phone number
                  <input
                    type="tel"
                    name="phone"
                    value={draft.phone}
                    onChange={updateDraft}
                    disabled={!editing || busy}
                    maxLength={30}
                    autoComplete="tel"
                  />
                </label>

                <label className="ap-field">
                  Role
                  <input value="Administrator" readOnly />
                </label>

                <label className="ap-field">
                  Admin ID
                  <input value={`ADM-${String(profile.id).padStart(4, '0')}`} readOnly />
                </label>

                <label className="ap-field">
                  Joining date
                  <input value={formatDate(profile.created_at)} readOnly />
                </label>
              </div>

              {editing && (
                <div className="ap-actions">
                  <button type="button" className="ap-secondary" onClick={cancelEditing} disabled={busy}>
                    Cancel
                  </button>
                  <button type="submit" className="ap-primary" disabled={busy}>
                    {busy ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              )}
            </form>

            <form className="ap-card" onSubmit={changePassword}>
              <span className="ap-eyebrow">02 / ACCOUNT SECURITY</span>
              <h2>Change Password</h2>
              <p className="ap-muted">
                Verify your current password before setting a new password.
              </p>

              {passwordError && (
                <p className="ap-error" role="alert">{passwordError}</p>
              )}

              <div className="ap-password-fields">
                <PasswordField
                  label="Current password"
                  name="current_password"
                  value={passwords.current_password}
                  onChange={updatePassword}
                  disabled={busy}
                />
                <PasswordField
                  label="New password"
                  name="new_password"
                  value={passwords.new_password}
                  onChange={updatePassword}
                  disabled={busy}
                />
                <PasswordField
                  label="Confirm new password"
                  name="confirm_password"
                  value={passwords.confirm_password}
                  onChange={updatePassword}
                  disabled={busy}
                />
              </div>

              <div className="ap-security-note">
                <strong>Password requirements</strong>
                <p>Use 8 to 128 characters and choose a password different from your current one. You will need to sign in again after changing it.</p>
              </div>

              <button type="submit" className="ap-primary" disabled={busy}>
                {busy ? 'Please wait...' : 'Update password'}
              </button>
            </form>
          </div>
        </div>
      )}

      <p className="ap-footer">
        MECHVO account settings / Profile information is stored in the database.
      </p>
    </main>
  )
}
