
import { useState } from 'react'

const modes = [
  ['project', 'Project specification'],
  ['quotation', 'Quotation'],
  ['contract', 'Rental contract'],
  ['general', 'General PDF'],
]

export default function CustomerDocumentAnalyzer({
  disabled,
  onAnalyze
}) {

  const [file, setFile] = useState(null)
  const [mode, setMode] = useState('project')
  const [question, setQuestion] = useState('')
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  function selectFile(event) {

    const selected = event.target.files?.[0]

    if (!selected) return

    setError('')
    setFile(null)
    setConsent(false)

    if (!selected.name.toLowerCase().endsWith('.pdf')) {
      setError('Choose a PDF document.')
      return
    }

    if (selected.size <= 0 || selected.size > 5 * 1024 * 1024) {
      setError('Choose a non-empty PDF up to 5 MB.')
      return
    }

    setFile(selected)
  }

  async function submit(event) {

    event.preventDefault()

    if (disabled || loading || !file) return

    setError('')
    setLoading(true)

    try {

      const data = await new Promise((resolve, reject) => {

        const reader = new FileReader()

        reader.onerror = () => reject(
          new Error('Could not read the PDF.')
        )

        reader.onload = () => {
          const value = String(reader.result || '')
          resolve(value.slice(value.indexOf(',') + 1))
        }

        reader.readAsDataURL(file)
      })

      onAnalyze(
        question.trim() ||
          'Summarize the relevant requirements in this document.',
        {
          data,
          mode,
          consent_to_provider: consent,
        }
      )

      setFile(null)
      setConsent(false)
      setQuestion('')

    } catch (problem) {

      setError(problem.message || 'Document could not be read.')

    } finally {

      setLoading(false)
    }
  }

  return (
    <details style={{
      margin: 8,
      padding: 10,
      border: '1px solid #cbd5e1',
      borderRadius: 10,
    }}>

      <summary style={{
        fontWeight: 600,
        cursor: 'pointer',
      }}>
        AI Document Analyzer
      </summary>

      <form onSubmit={submit} style={{
        display: 'grid',
        gap: 10,
        marginTop: 10,
      }}>

        <label>
          Document type

          <select
            value={mode}
            onChange={event => setMode(event.target.value)}
          >
            {modes.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>

        </label>

        <label>
          PDF file (max 5 MB, 20 pages)

          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={selectFile}
            disabled={disabled || loading}
          />

        </label>

        {file && <small>{file.name}</small>}

        <label>
          What would you like to know?

          <textarea
            rows={3}
            maxLength={1000}
            value={question}
            placeholder="Ask me about requirements, charges or terms..."
            onChange={event => setQuestion(event.target.value)}
          />
        </label>

        <label style={{
          display: 'flex',
          gap: 8,
          alignItems: 'flex-start',
        }}>

          <input
            type="checkbox"
            checked={consent}
            onChange={event => setConsent(event.target.checked)}
          />

          <small>
            Allow MECHVO to send selected PDF text excerpts
            to Gemini for AI analysis. Upload only documents
            you are authorized to share. Avoid confidential
            or personally identifying information.
          </small>

        </label>

        {!consent && (
          <small>
            Without consent, MECHVO uses local PDF text retrieval only.
          </small>
        )}

        {error && <p role="alert">{error}</p>}

        <button
          type="submit"
          disabled={disabled || loading || !file}
        >
          {loading
            ? 'Reading document...'
            : consent
              ? 'Analyze document with AI'
              : 'Retrieve PDF text locally'}
        </button>

      </form>
    </details>
  )
}
