
import { useState } from 'react'
import {
  estimateModes,
  calculateProjectEstimate,
} from './customerProjectEstimator.js'

export default function CustomerProjectEstimator({
  disabled,
  onAsk,
}) {
  const [mode, setMode] = useState('area')
  const [values, setValues] = useState({})
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  const config = estimateModes[mode]

  const inputStyle = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '9px',
    border: '1px solid #cbd5e1',
    borderRadius: '7px',
    marginTop: '4px',
    font: 'inherit',
  }

  function calculate(event) {
    event.preventDefault()

    try {
      setResult(calculateProjectEstimate(mode, values))
      setError('')
    } catch (problem) {
      setResult(null)
      setError(problem.message)
    }
  }

  function summary() {
    return [
      config.label,
      ...config.fields.map(([key, label]) =>
        `${label}: ${values[key]}`
      ),
      '',
      ...(result || []).map(([label, value]) =>
        `${label}: ${value}`
      ),
      '',
      'Planning estimate based on user-provided assumptions.',
      'Not a quotation, site survey or safety assessment.',
    ].join('\n')
  }

  function download() {
    const blob = new Blob(
      [summary()],
      { type: 'text/plain;charset=utf-8' }
    )

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'mechvo-project-estimate.txt'

    document.body.appendChild(link)
    link.click()
    link.remove()

    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <details style={{
      margin: 8,
      padding: 12,
      border: '1px solid #cbd5e1',
      borderRadius: 10,
    }}>
      <summary style={{
        cursor: 'pointer',
        fontWeight: 600,
      }}>
        Smart Project Estimator
      </summary>

      <form onSubmit={calculate}>
        <fieldset
          disabled={disabled}
          style={{
            border: 0,
            padding: 0,
            display: 'grid',
            gap: 10,
            marginTop: 12,
            minWidth: 0,
          }}
        >
          <label>
            What would you like to calculate?

            <select
              style={inputStyle}
              value={mode}
              onChange={event => {
                setMode(event.target.value)
                setValues({})
                setResult(null)
                setError('')
              }}
            >
              {Object.entries(estimateModes).map(
                ([key, item]) => (
                  <option key={key} value={key}>
                    {item.label}
                  </option>
                )
              )}
            </select>
          </label>

          {mode === 'area' && (
            <small>
              For rectangular land. Enter measured dimensions,
              not dimensions guessed from a photo.
            </small>
          )}

          {config.fields.map(([key, label]) => (
            <label key={key}>
              {label}

              <input
                type="number"
                min="0"
                max="10000000000"
                step="any"
                required
                style={inputStyle}
                value={values[key] ?? ''}
                onChange={event => {
                  setValues(current => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                  setResult(null)
                  setError('')
                }}
              />
            </label>
          ))}

          <button
            type="submit"
            style={{
              ...inputStyle,
              background: '#172554',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            Calculate estimate
          </button>
        </fieldset>
      </form>

      {error && (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}
        </p>
      )}

      {result && (
        <section style={{
          marginTop: 12,
          padding: 12,
          background: '#f1f5f9',
          color: '#172554',
          borderRadius: 8,
        }}>
          <strong>Project estimate</strong>

          <dl style={{ margin: '10px 0' }}>
            {result.map(([label, value]) => (
              <div key={label} style={{
                padding: '8px 0',
                borderBottom: '1px solid #cbd5e1',
              }}>
                <dt>{label}</dt>
                <dd style={{
                  margin: '4px 0 0',
                  fontWeight: 700,
                }}>{value}</dd>
              </div>
            ))}
          </dl>

          <small>
            Based on your inputs. Actual productivity,
            availability, charges and site conditions may differ.
            This is not a quotation or safety assessment.
          </small>

          <div style={{
            display: 'grid',
            gap: 8,
            marginTop: 12,
          }}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAsk(
                'Help me understand this project estimate and plan suitable rental equipment. Confirm any missing details and use current MECHVO listings where possible.\n\n' +
                summary()
              )}
            >
              Ask MECHVO AI about this estimate
            </button>

            <button
              type="button"
              onClick={download}
            >
              Download estimate
            </button>
          </div>
        </section>
      )}
    </details>
  )
}
