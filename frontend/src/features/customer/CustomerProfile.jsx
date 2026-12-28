import { useEffect, useState } from 'react'
import { fetchCustomerProfile, updateCustomerProfile } from '../../api/auth.js'
import { customerProfileUpdate, toCustomerProfileForm } from './customerProfileUtils.js'
import './CustomerProfile.css'

const emptyProfile = {
  full_name: '',
  email: '',
  phone: '',
  company_name: '',
  delivery_address: '',
}

function profileErrorMessage(error) {
  if (
    error.message.includes('Invalid or expired access token')
    || error.message.includes('sign in again')
  ) {
    return 'Your sign-in session has expired. Sign in again to continue.'
  }
  return error.message || 'Your profile could not be loaded.'
}

export default function CustomerProfile() {
  const [profile, setProfile] = useState(null)
  const [draft, setDraft] = useState(emptyProfile)
  const [isEditing, setIsEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let active = true
    fetchCustomerProfile()
      .then((record) => {
        if (!active) return
        const customerProfile = toCustomerProfileForm(record)
        setProfile(customerProfile)
        setDraft(customerProfile)
        setLoadError('')
      })
      .catch((error) => {
        if (active) setLoadError(profileErrorMessage(error))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [loadAttempt])

  function retryProfileLoad() {
    setLoadError('')
    setLoading(true)
    setLoadAttempt((current) => current + 1)
  }

  function updateDraft(event) {
    setDraft((current) => ({ ...current, [event.target.name]: event.target.value }))
    setSaveError('')
    setProfileMessage('')
  }

  async function handleProfileSave(event) {
    event.preventDefault()
    setSaving(true)
    setSaveError('')
    setProfileMessage('')
    try {
      const savedProfile = toCustomerProfileForm(
        await updateCustomerProfile(customerProfileUpdate(draft)),
      )
      setProfile(savedProfile)
      setDraft(savedProfile)
      setIsEditing(false)
      setProfileMessage('Your profile was saved to your MECHVO account.')
    } catch (error) {
      setSaveError(profileErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  function cancelProfileEdit() {
    setDraft(profile)
    setIsEditing(false)
    setSaveError('')
    setProfileMessage('')
  }

  const initials = (profile?.full_name || 'ME')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
  const sessionExpired = (message) => message.includes('sign-in session has expired')

  return (
    <section className="customer-profile-page" aria-labelledby="customer-profile-title">
      <div className="customer-profile-breadcrumb"><span>Portal</span><span>/</span><strong>Customer Profile</strong><span className="customer-profile-badge">Your account</span></div>
      <header className="customer-profile-heading">
        <div><h1 id="customer-profile-title">Customer Profile</h1><p>Manage your contact information and primary delivery address.</p></div>
      </header>

      {loading && <p className="customer-profile-state" role="status">Loading your profile…</p>}
      {!loading && loadError && (
        <div className="customer-profile-state customer-profile-state-error" role="alert">
          <p>{loadError}</p>
          {sessionExpired(loadError)
            ? <a href="/login">Sign in</a>
            : <button type="button" onClick={retryProfileLoad}>Retry</button>}
        </div>
      )}

      {!loading && profile && (
        <>
          <div className="customer-profile-hero">
            <div className="customer-profile-avatar" aria-label="Profile initials">{initials}</div>
            <div className="customer-profile-identity">
              <div className="customer-profile-name-row"><h2>{profile.full_name}</h2><span className="customer-profile-tier">Customer</span></div>
              <p>{profile.company_name || 'Company not provided'}</p>
              <div className="customer-profile-meta">
                <span><i className="material-symbols-outlined" aria-hidden="true">verified_user</i> {profile.email}</span>
                <span><i className="material-symbols-outlined" aria-hidden="true">call</i> {profile.phone || 'Mobile number not provided'}</span>
              </div>
            </div>
            <button
              className="customer-profile-edit-button"
              type="button"
              disabled={saving}
              onClick={() => {
                if (isEditing) cancelProfileEdit()
                else {
                  setIsEditing(true)
                  setProfileMessage('')
                  setSaveError('')
                }
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">edit</span>
              {isEditing ? 'Cancel Editing' : 'Edit Profile'}
            </button>
          </div>

          <div className="customer-profile-content-grid">
            <form className="customer-profile-form" onSubmit={handleProfileSave}>
              <section className="profile-panel" aria-labelledby="profile-identity-title">
                <div className="profile-panel-heading"><div><span className="material-symbols-outlined" aria-hidden="true">badge</span><h2 id="profile-identity-title">Identity &amp; Contact</h2></div><span className="profile-panel-label">Required details</span></div>
                <div className="profile-fields-grid">
                  <label>Full Name *<input name="full_name" type="text" value={draft.full_name} onChange={updateDraft} autoComplete="name" maxLength={150} required disabled={!isEditing || saving} /></label>
                  <label>Email Address *<input name="email" type="email" value={draft.email} onChange={updateDraft} autoComplete="email" maxLength={255} required disabled={!isEditing || saving} /></label>
                  <label>Mobile Number *<input name="phone" type="tel" value={draft.phone} onChange={updateDraft} autoComplete="tel" maxLength={30} required disabled={!isEditing || saving} /></label>
                  <label>Company Name <span>(Optional)</span><input name="company_name" type="text" value={draft.company_name} onChange={updateDraft} autoComplete="organization" maxLength={150} disabled={!isEditing || saving} /></label>
                </div>
              </section>

              <section className="profile-panel" aria-labelledby="profile-address-title">
                <div className="profile-panel-heading"><div><span className="material-symbols-outlined" aria-hidden="true">local_shipping</span><h2 id="profile-address-title">Primary Delivery Address</h2></div><span className="profile-panel-label">Rental location</span></div>
                <div className="profile-fields-grid">
                  <label className="profile-field-full">Full Delivery Address *<textarea name="delivery_address" value={draft.delivery_address} onChange={updateDraft} autoComplete="street-address" maxLength={4000} rows={3} required disabled={!isEditing || saving} /></label>
                </div>
              </section>

              <div className="customer-profile-save-row">
                <div className="customer-profile-feedback">
                  {saveError && <p className="customer-profile-error" role="alert">{saveError}{sessionExpired(saveError) && <> <a href="/login">Sign in again</a></>}</p>}
                  {profileMessage && <p className="customer-profile-success" role="status">{profileMessage}</p>}
                  {!saveError && !profileMessage && <p className="customer-profile-message" role="status">{isEditing ? 'Your edits are not saved until you select Save Changes.' : 'Select Edit Profile to update your details.'}</p>}
                </div>
                {isEditing && <button className="customer-profile-cancel" type="button" onClick={cancelProfileEdit} disabled={saving}>Cancel</button>}
                <button className="customer-profile-save" type="submit" disabled={!isEditing || saving}>
                  <span className="material-symbols-outlined" aria-hidden="true">save</span>
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>

            <aside className="customer-profile-security">
              <div className="profile-sample-note"><span className="material-symbols-outlined" aria-hidden="true">info</span><span>Your profile is linked to your signed-in account. Password changes are not available on this page.</span></div>
            </aside>
          </div>
        </>
      )}
    </section>
  )
}
