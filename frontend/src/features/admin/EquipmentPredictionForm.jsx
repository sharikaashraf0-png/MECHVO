
import { useEffect, useRef, useState } from 'react'
import {
  getEquipmentPrediction,
  getPredictionInputs,
  saveEquipmentPrediction,
} from '../../api/adminPredictiveMaintenance.js'

const fields = [
  ['manufactured_date', 'Manufactured date', 'date'],
  ['cumulative_operating_hours', 'Lifetime operating hours', 'number'],
  ['meter_reading_date', 'Meter reading date', 'date'],
  ['operating_hours_last_30d', 'Operating hours - last 30 days', 'number'],
  ['idle_hours_last_30d', 'Idle hours - last 30 days', 'number'],
  ['breakdown_hours_last_90d', 'Breakdown hours - last 90 days', 'number'],
  ['fuel_liters_last_30d', 'Fuel consumed - last 30 days (L)', 'number'],
  ['last_completed_maintenance_date', 'Last completed service', 'date'],
  ['maintenance_count_last_365d', 'Services - last 365 days', 'number'],
  ['breakdown_count_last_365d', 'Breakdowns - last 365 days', 'number'],
  ['observation_date', 'Observation date', 'date'],
]

const faults = [
  'None', 'Battery failure', 'Belt wear', 'Blade wear',
  'Brake system', 'Brake wear', 'Component wear',
  'Conveyor issue', 'Cooling system', 'Electrical issue',
  'Engine issue', 'Engine overheating', 'Engine wear',
  'Filter blockage', 'Fuel system', 'Hydraulic system',
  'Motor failure', 'Motor issue', 'Overheating',
  'Roller wear', 'Track wear', 'Transmission issue',
  'Tyre wear', 'Vibration system', 'Wire rope wear',
]

export default function EquipmentPredictionForm({ equipmentId }) {
  const [profile, setProfile] = useState({})
  const [prediction, setPrediction] = useState(null)
  const [editing, setEditing] = useState(false)
  const dialogRef = useRef(null)
  const [verified, setVerified] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [autoLoading, setAutoLoading] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true

    getEquipmentPrediction(equipmentId)
      .then((result) => {
        if (!active) return
        setProfile(result.profile || {})
        setPrediction(result.prediction)
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [equipmentId])

  useEffect(() => {
    if (!editing) return undefined

    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()

    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [editing])

  function closeProfile() {
    if (saving || autoLoading) return
    setEditing(false)
    setVerified(false)
  }

  function update(name, value) {
    setProfile((old) => ({ ...old, [name]: value }))
    setVerified(false)
    setPrediction(null)
  }


  async function loadRecordedData() {
    setAutoLoading(true)
    setError('')
    setNotice('')
    setVerified(false)
    setPrediction(null)

    try {
      const result = await getPredictionInputs(equipmentId)

      setProfile((old) => ({
        ...old,
        ...Object.fromEntries(
          Object.entries(result.inputs).map(
            ([key, value]) => [key, value ?? '']
          )
        ),
      }))

      setNotice(result.message)
    } catch (err) {
      setError(err.message || 'Unable to load equipment records.')
    } finally {
      setAutoLoading(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setPrediction(null)

    try {
      const payload = Object.fromEntries(
        fields.map(([name, , type]) => [
          name,
          type === 'number' ? Number(profile[name]) : profile[name],
        ])
      )

      payload.previous_fault_type = profile.previous_fault_type
      payload.verified = verified

      const result = await saveEquipmentPrediction(
        equipmentId, payload
      )

      setPrediction(result.prediction)
      setProfile(result.profile)
      setEditing(false)
      setVerified(false)
    } catch (err) {
      setError(err.message || 'Prediction failed.')
    } finally {
      setSaving(false)
    }
  }

  const available =
    prediction?.prediction_status === 'experimental_available' &&
    prediction?.experimental === true &&
    Number.isFinite(prediction?.risk_percent) &&
    prediction.risk_percent >= 0 &&
    prediction.risk_percent <= 100

  return (
    <div className="equipment-prediction-panel">
      <div className="asset-health-prediction">
        <span>30-DAY EXPERIMENTAL MODEL SCORE</span>

        {available ? (
          <>
            <strong>{prediction.risk_percent.toFixed(1)}%</strong>
            <progress
              max="100"
              value={prediction.risk_percent}
              aria-label="Experimental model score"
            />
            <p>
              {prediction.model_alert
                ? 'Model flag: inspection review suggested'
                : 'No model flag - not a safety clearance'}
            </p>
            <p>Model: {prediction.algorithm}</p>
          </>
        ) : (
          <strong>
            {loading ? 'Checking profile...' : (
            prediction?.prediction_status === 'invalid_or_stale_profile'
              ? 'Profile requires updated readings'
              : prediction?.prediction_status === 'model_unavailable'
                ? 'Model temporarily unavailable'
                : prediction?.prediction_status === 'invalid_profile'
                  ? 'Profile contains invalid values'
                  : 'Insufficient verified data'
          )}
          </strong>
        )}

        <p>
          Trained on simulated history. Not validated on real failures.
          Do not use this score alone for equipment safety decisions.
        </p>
      </div>

      <button
        type="button"
        disabled={loading || saving || autoLoading}
        className="prediction-profile-open"
        aria-haspopup="dialog"
        aria-expanded={editing}
        onClick={() => setEditing(true)}
      >
        Update prediction profile
      </button>

      {!editing && error && <p className="asset-health-error" role="alert">{error}</p>}

      {!editing && prediction?.missing_fields?.length > 0 && (
        <div className="asset-health-insights">
          <h4>Information required for prediction</h4>
          <ul>
            {prediction.missing_fields.map((name) => (
              <li key={name}>
                {fields.find(([key]) => key === name)?.[1]
                  || name.replaceAll('_', ' ')}
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing && (
        <dialog
          ref={dialogRef}
          className="prediction-profile-dialog"
          aria-labelledby="prediction-profile-title"
          onCancel={(event) => {
            event.preventDefault()
            closeProfile()
          }}
        >
        <header className="prediction-profile-heading">
          <div>
            <small>Equipment #{equipmentId}</small>
            <h2 id="prediction-profile-title">Update Prediction Profile</h2>
          </div>
          <button
            type="button"
            disabled={saving || autoLoading}
            onClick={closeProfile}
            aria-label="Close prediction profile"
          >
            Close
          </button>
        </header>

        <form className="equipment-prediction-form" onSubmit={submit}>
          <h4>Verified equipment information</h4>

          {error && (
            <p className="asset-health-error" role="alert">{error}</p>
          )}

          <button
            type="button"
            disabled={autoLoading || saving}
            onClick={loadRecordedData}
          >
            {autoLoading ? 'Loading records...' : 'Load recorded data'}
          </button>

          {notice && <p role="status">{notice}</p>}


          <p>
            Enter actual meter readings and complete historical totals.
            Enter zero only when verified. Both reading and observation
            dates must match the current server date.
          </p>

          <div className="equipment-prediction-fields">
            {fields.map(([name, label, type]) => (
              <label key={name}>
                {label}
                <input
                  type={type}
                  required
                  disabled={saving || autoLoading}
                  min={type === 'number' ? 0 : undefined}
                  step={type === 'number'
                    ? (name.includes('_count_') ? '1' : '0.01')
                    : undefined}
                  value={profile[name] ?? ''}
                  onChange={(event) => update(name, event.target.value)}
                />
              </label>
            ))}

            <label>
              Previous fault type
              <select
                required
                disabled={saving || autoLoading}
                value={profile.previous_fault_type || ''}
                onChange={(event) =>
                  update('previous_fault_type', event.target.value)}
              >
                <option value="">Select verified fault</option>
                {faults.map((fault) => (
                  <option key={fault} value={fault}>{fault}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="asset-health-check">
            <input
              type="checkbox"
              required
              disabled={saving || autoLoading}
              checked={verified}
              onChange={(event) => setVerified(event.target.checked)}
            />
            I confirm these readings and historical totals are verified.
          </label>

          <button type="submit" disabled={!verified || saving || autoLoading}>
            {saving ? 'Generating prediction...' : 'Save & Predict'}
          </button>
        </form>
        </dialog>
      )}
    </div>
  )
}
