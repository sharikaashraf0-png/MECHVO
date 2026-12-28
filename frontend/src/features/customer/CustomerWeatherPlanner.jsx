
import { useState } from 'react'
import { authenticatedRequest } from '../../api/auth.js'

const fieldStyle = {
  width: '100%',
  padding: 9,
  border: '1px solid #cbd5e1',
  borderRadius: 8,
  boxSizing: 'border-box',
  font: 'inherit',
}

const display = (value, unit = '') =>
  value == null ? 'Unavailable' : `${value}${unit}`

export default function CustomerWeatherPlanner({
  disabled,
  onAsk,
}) {
  const [city, setCity] = useState('')
  const [locations, setLocations] = useState([])
  const [selected, setSelected] = useState('')
  const [forecast, setForecast] = useState(null)
  const [task, setTask] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function searchLocations(event) {
    event.preventDefault()

    if (!city.trim() || disabled || busy) return

    setBusy(true)
    setError('')
    setLocations([])
    setSelected('')
    setForecast(null)

    try {
      const result = await authenticatedRequest(
        `/customer-assistant/weather/locations?${new URLSearchParams({
          city: city.trim(),
        })}`
      )

      const items = result.locations || []

      setLocations(items)

      if (items.length === 1) setSelected('0')

      if (!items.length) {
        setError('City not found. Try a nearby town or a different spelling.')
      }
    } catch (problem) {
      setError(problem.message || 'Location search failed.')
    } finally {
      setBusy(false)
    }
  }

  async function loadForecast() {
    if (selected === '' || busy || disabled) return

    const location = locations[Number(selected)]

    if (!location) return

    setBusy(true)
    setError('')
    setForecast(null)

    try {
      const data = await authenticatedRequest(
        `/customer-assistant/weather/forecast?${new URLSearchParams({
          latitude: location.latitude,
          longitude: location.longitude,
        })}`
      )

      setForecast({
        ...data,
        location: location.label,
      })
    } catch (problem) {
      setError(problem.message || 'Forecast unavailable.')
    } finally {
      setBusy(false)
    }
  }

  const days = forecast?.forecast || []

  const comparison = [...days]
    .filter(day => day.precipitation_probability_max != null)
    .sort(
      (a, b) =>
        a.precipitation_probability_max -
        b.precipitation_probability_max
    )
    .slice(0, 3)

  function askAssistant() {
    const data = days.map(day => [
      day.date,
      `rain chance ${display(day.precipitation_probability_max, '%')}`,
      `rain total ${display(day.precipitation_sum, ' mm')}`,
      `max temp ${display(day.temperature_2m_max, ' C')}`,
      `gusts ${display(day.wind_gusts_10m_max, ' km/h')}`,
    ].join(', ')).join('\n')

    onAsk(
      `Help plan equipment rental for ${task.trim() || 'my outdoor project'}.\n` +
      `City: ${forecast.location}\n` +
      `Open-Meteo forecast retrieved ${forecast.retrieved_at}.\n` +
      `${data}\n` +
      'Discuss scheduling considerations using these forecast values. ' +
      'Do not declare any date safe for machinery use. ' +
      'Availability and site safety must be verified separately.'
    )
  }

  return (
    <details style={{
      margin: 8,
      padding: 12,
      border: '1px solid #cbd5e1',
      borderRadius: 10,
    }}>
      <summary style={{
        fontWeight: 600,
        cursor: 'pointer',
      }}>
        Weather & Project Scheduling
      </summary>

      <form
        onSubmit={searchLocations}
        style={{
          display: 'grid',
          gap: 10,
          marginTop: 12,
        }}
      >
        <label>
          Project city or town

          <input
            style={fieldStyle}
            value={city}
            maxLength={100}
            required
            placeholder="e.g. Kozhikode"
            disabled={disabled || busy}
            onChange={event => {
              setCity(event.target.value)
              setLocations([])
              setSelected('')
              setForecast(null)
            }}
          />
        </label>

        <small>
          Only your entered location is sent to the weather service.
          Academic demonstration; not for commercial use.
        </small>

        <button
          type="submit"
          disabled={disabled || busy}
        >
          Search locations
        </button>
      </form>

      {locations.length > 0 && (
        <div style={{
          display: 'grid',
          gap: 8,
          marginTop: 10,
        }}>
          <label>
            Select project location

            <select
              style={fieldStyle}
              value={selected}
              disabled={busy || disabled}
              onChange={event => {
                setSelected(event.target.value)
                setForecast(null)
              }}
            >
              <option value="">Choose a location</option>

              {locations.map((item, i) => (
                <option key={i} value={String(i)}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={busy || disabled || selected === ''}
            onClick={loadForecast}
          >
            Get 7-day forecast
          </button>
        </div>
      )}

      {busy && <p role="status">Loading weather information...</p>}

      {error && <p role="alert">{error}</p>}

      {forecast && (
        <section style={{
          marginTop: 12,
          display: 'grid',
          gap: 9,
        }}>
          <strong>{forecast.location}</strong>

          <small>
            Timezone: {forecast.timezone || 'Unavailable'}
          </small>

          {days.map(day => (
            <div key={day.date} style={{
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              padding: 10,
            }}>
              <strong>{day.date}</strong>

              <p>
                Temperature: {
                  display(day.temperature_2m_min, ' C')
                } to {
                  display(day.temperature_2m_max, ' C')
                }
              </p>

              <p>
                Precipitation chance: {
                  display(day.precipitation_probability_max, '%')
                }
              </p>

              <div
                role="meter"
                aria-label="Maximum daily precipitation probability"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={
                  day.precipitation_probability_max ?? undefined
                }
                style={{
                  display: day.precipitation_probability_max == null
                    ? 'none' : 'block',
                  background: '#e2e8f0',
                  borderRadius: 8,
                  height: 8,
                  overflow: 'hidden',
                }}
              >
                <div style={{
                  background: '#2563eb',
                  height: 8,
                  width: `${Math.max(
                    0,
                    Math.min(
                      100,
                      day.precipitation_probability_max || 0
                    )
                  )}%`,
                }} />
              </div>

              <p>
                Precipitation total: {
                  display(day.precipitation_sum, ' mm')
                }
              </p>

              <p>
                Maximum gusts: {
                  display(day.wind_gusts_10m_max, ' km/h')
                }
              </p>
            </div>
          ))}

          {comparison.length > 0 && (
            <div style={{
              padding: 10,
              background: '#eff6ff',
              color: '#172554',
              borderRadius: 8,
            }}>
              <strong>Lower precipitation probability days</strong>

              <ul>
                {comparison.map(day => (
                  <li key={day.date}>
                    {day.date}: {
                      display(day.precipitation_probability_max, '%')
                    }
                  </li>
                ))}
              </ul>

              <small>
                This comparison is not an equipment safety clearance.
              </small>
            </div>
          )}

          <label>
            Describe your planned work

            <textarea
              maxLength={180}
              rows={2}
              style={fieldStyle}
              value={task}
              onChange={event => setTask(event.target.value)}
              placeholder="e.g. Garden clearing"
            />
          </label>

          <button
            type="button"
            disabled={disabled || busy || !days.length}
            onClick={askAssistant}
          >
            Discuss project schedule with MECHVO AI
          </button>

          <small>
            Forecasts may change. Verify local warnings, site
            conditions and manufacturer operating limits.
            Do not rely on this forecast for equipment safety.
          </small>

          <small>
            Weather data: {' '}
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noreferrer"
            >Open-Meteo</a>
            {' '} / {' '}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
            >CC BY 4.0</a>.
            Locations: GeoNames.
            Display adapted for MECHVO.
          </small>
        </section>
      )}
    </details>
  )
}
