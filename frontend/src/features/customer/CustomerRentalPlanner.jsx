
import { useState } from 'react'

const tasks = [
  ['lawn_cutting', 'Lawn cutting'],
  ['lawn_aeration', 'Lawn aeration'],
  ['grass_removal', 'Grass removal'],
  ['weed_clearing', 'Land and weed clearing'],
  ['hedge_trimming', 'Hedge trimming'],
  ['stump_removal', 'Stump removal'],
  ['branch_cleanup', 'Branch cleanup'],
  ['excavation', 'Excavation'],
  ['trench_digging', 'Trench digging'],
  ['road_construction', 'Road construction'],
  ['road_compaction', 'Ground and road compaction'],
  ['road_patching', 'Road repair'],
  ['material_lifting', 'Material lifting'],
]

export default function CustomerRentalPlanner({ disabled, onPlan }) {

  const [selected, setSelected] = useState([])
  const [project, setProject] = useState('')
  const [days, setDays] = useState('1')
  const [budget, setBudget] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [error, setError] = useState('')

  function toggle(key) {
    setSelected(current => current.includes(key)
      ? current.filter(item => item !== key)
      : current.length < 4
        ? [...current, key]
        : current
    )
  }

  function submit(event) {
    event.preventDefault()
    setError('')

    if (!selected.length) {
      setError('Choose at least one project task.')
      return
    }

    if (Boolean(start) !== Boolean(end)) {
      setError('Choose both dates or leave both empty.')
      return
    }

    const duration = start && end
      ? (Date.parse(end) - Date.parse(start)) / 86400000
      : Number(days)

    if (!Number.isInteger(duration) || duration < 1 || duration > 90) {
      setError('Choose a rental period of 1 to 90 days.')
      return
    }

    const message = project.trim() || tasks
      .filter(([key]) => selected.includes(key))
      .map(([, label]) => label)
      .join(', ')

    onPlan(
      message,
      {
        tasks: selected,
        days: duration,
        budget: budget || null,
      },
      start && end
        ? { startDate: start, endDate: end }
        : undefined
    )
  }

  return (
    <details style={{
      margin: '8px',
      border: '1px solid #cbd5e1',
      borderRadius: 10,
      padding: 10,
    }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
        Smart Project Planner
      </summary>

      <form onSubmit={submit} style={{
        display: 'grid',
        gap: 10,
        marginTop: 10,
        maxHeight: 280,
        overflowY: 'auto',
      }}>

        <label>
          Describe your project
          <textarea
            rows={2}
            maxLength={1000}
            value={project}
            onChange={event => setProject(event.target.value)}
            placeholder="Example: Clear weeds and prepare my garden"
          />
        </label>

        <fieldset>
          <legend>Select up to 4 tasks</legend>

          {tasks.map(([key, label]) => (
            <label key={key} style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              marginBottom: 5,
            }}>
              <input
                type="checkbox"
                checked={selected.includes(key)}
                disabled={!selected.includes(key) && selected.length >= 4}
                onChange={() => toggle(key)}
              />
              {label}
            </label>
          ))}
        </fieldset>

        <label>
          Rental days
          <input
            type="number"
            min="1"
            max="90"
            value={days}
            disabled={Boolean(start && end)}
            onChange={event => setDays(event.target.value)}
          />
        </label>

        <label>
          Rental budget (INR, optional)
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={budget}
            onChange={event => setBudget(event.target.value)}
          />
        </label>

        <label>
          Start date (optional)
          <input
            type="date"
            value={start}
            onChange={event => setStart(event.target.value)}
          />
        </label>

        <label>
          End date (optional)
          <input
            type="date"
            value={end}
            onChange={event => setEnd(event.target.value)}
          />
        </label>

        {error && <p role="alert">{error}</p>}

        <button type="submit" disabled={disabled}>
          Find my equipment bundle
        </button>

        <small>
          Uses recorded equipment prices and stock.
          Rental estimates exclude delivery and other charges.
        </small>

      </form>
    </details>
  )
}
