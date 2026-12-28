import EquipmentPredictionForm from './EquipmentPredictionForm.jsx'
import { useEffect, useState } from 'react'
import { getEquipmentAssessments } from '../../api/adminPredictiveMaintenance.js'
import './AdminPredictiveMaintenance.css'

export default function AdminPredictiveMaintenance({ refreshVersion = 0 }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [search, setSearch] = useState('')
  const [reviewOnly, setReviewOnly] = useState(false)

  useEffect(() => {
    let active = true

    getEquipmentAssessments()
      .then((result) => {
        if (active) { setData(result); setError('') }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Equipment assessment unavailable.')
        }
      })

    return () => { active = false }
  }, [refresh, refreshVersion])

  function reload() {
    setData(null)
    setError('')
    setRefresh((value) => value + 1)
  }

  const items = data?.assessments || []

  const reviewCount = items.filter(
    (item) => item.requires_attention === true
  ).length

  const historyReviewCount = items.filter(
    (item) => item.assessment_status === 'history_review'
  ).length

  const usageCount = items.filter(
    (item) => item.usage_records > 0
  ).length

  const visible = items.filter((item) => {
    const matches = [
      item.equipment_name,
      item.equipment_category,
      item.equipment_id,
    ].join(' ').toLowerCase().includes(search.toLowerCase())

    return matches && (
      !reviewOnly ||
      item.requires_attention === true
    )
  }).sort((a, b) =>
    Number(b.requires_attention === true) -
    Number(a.requires_attention === true)
  )

  const selected = visible.find(
    (item) => String(item.equipment_id) === selectedId
  ) || visible[0]


  return (
    <section className="asset-health" aria-labelledby="asset-health-title">
      <header className="asset-health-heading">
        <div className="asset-health-brand">
          <div className="asset-health-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.8">
              <path d="M2 12h5l3-7 4 14 3-7h5" />
            </svg>
          </div>
          <div>
            <span className="asset-health-kicker">MECHVO INTELLIGENCE</span>
            <h2 id="asset-health-title">AI Predictive Maintenance</h2>
            <p>Equipment health and preventive maintenance insights.</p>
          </div>
        </div>

        <button type="button" onClick={reload}>
          Refresh
        </button>
      </header>

      {!data && !error && (
        <p role="status">Analyzing equipment records...</p>
      )}

      {error && (
        <p className="asset-health-error" role="alert">{error}</p>
      )}

      {data && (
        <>
          <div className="asset-health-summary">
            <article>
              <span>Fleet monitored</span>
              <strong>{items.length}</strong>
            </article>
            <article>
              <span>Service / incident alerts</span>
              <strong className="asset-health-orange">{reviewCount}</strong>
            </article>
            <article>
              <span>Recorded usage history</span>
              <strong>{usageCount}</strong>
            </article>
            <article>
              <span>History review</span>
              <strong>{historyReviewCount}</strong>
            </article>
          </div>

          <div className="asset-health-layout">
            <aside className="asset-health-selector">
              <h3>Equipment selection</h3>

              <label>
                Search equipment
                <input
                  placeholder="Name, category or ID"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>

              <label>
                Select equipment
                <select
                  value={selected ? String(selected.equipment_id) : ''}
                  onChange={(event) => setSelectedId(event.target.value)}
                >
                  {!visible.length && (
                    <option value="">No equipment found</option>
                  )}

                  {visible.map((item) => (
                    <option
                      key={item.equipment_id}
                      value={item.equipment_id}
                    >
                      {item.equipment_name} - #{item.equipment_id}
                    </option>
                  ))}
                </select>
              </label>

              <label className="asset-health-check">
                <input
                  type="checkbox"
                  checked={reviewOnly}
                  onChange={(event) => setReviewOnly(event.target.checked)}
                />
                Show service / incident alerts
              </label>

              <small>{visible.length} matching equipment</small>
            </aside>

            <div className="asset-health-result">
              {selected ? (
                <>
                  <header>
                    <div>
                      <small>{selected.equipment_category}</small>
                      <h3>{selected.equipment_name}</h3>
                    </div>

                    <span className={
                      selected.requires_attention === true
                        ? 'asset-health-review'
                        : 'asset-health-neutral'
                    }>
                      {({
                      immediate_attention: 'Immediate attention',
                      service_overdue: 'Service overdue',
                      service_due_soon: 'Service due soon',
                      history_review: 'History review',
                      insufficient_data: 'Insufficient data',
                      routine_monitoring: 'Routine monitoring',
                    })[selected.assessment_status] || 'Assessment pending'}
                    </span>
                  </header>

                  <div className="asset-health-history">
                    <div>
                      <strong>{selected.maintenance_records}</strong>
                      <span>Completed services</span>
                    </div>
                    <div>
                      <strong>{selected.usage_records}</strong>
                      <span>Usage logs</span>
                    </div>
                    <div>
                      <strong>{selected.breakdown_reports}</strong>
                      <span>Breakdowns</span>
                    </div>
                  </div>

                  <div className="asset-health-service-info">
                    <span>Next service</span>
                    <strong>
                      {selected.next_service_date || 'Not recorded'}
                    </strong>
                    <span>Active breakdowns</span>
                    <strong>{selected.active_breakdowns ?? 0}</strong>
                  </div>

                  <EquipmentPredictionForm
                    key={`${selected.equipment_id}-${refreshVersion}-${refresh}`}
                    equipmentId={selected.equipment_id}
                  />

                  <div className="asset-health-insights">
                    <h4>Recorded indicators</h4>

                    {selected.risk_factors.length ? (
                      <ul>
                        {selected.risk_factors.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p>No additional indicators recorded.</p>
                    )}

                    <h4>Recommended actions</h4>

                    <ul>
                      {selected.recommendations.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <p>No equipment matches your selection.</p>
              )}
            </div>
          </div>

          <footer className="asset-health-footer">
            Assessments and recommended actions are based on recorded
            maintenance, usage and breakdown history.
          </footer>
        </>
      )}
    </section>
  )
}
