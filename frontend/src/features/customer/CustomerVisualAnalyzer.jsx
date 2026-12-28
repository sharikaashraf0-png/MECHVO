
import { useRef, useState } from 'react'

import {
  ASSISTANT_IMAGE_ACCEPT,
  validateAssistantImage,
  readAssistantImage,
} from './equipmentAssistantImage.js'

const modes = [
  ['site', 'Site Analyzer'],
  ['equipment', 'Identify Equipment'],
  ['damage', 'Before / After Damage Comparison'],
  ['progress', 'Project Progress Comparison'],
  ['problem', 'Equipment Problem Analysis'],
]

export default function CustomerVisualAnalyzer({
  disabled,
  onAnalyze
}) {

  const [mode, setMode] = useState('site')
  const [photos, setPhotos] = useState([])
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const sequence = useRef(0)

  const comparison = mode === 'damage' || mode === 'progress'

  async function selectPhotos(event) {

    const files = Array.from(event.target.files || [])
    event.target.value = ''

    if (!files.length) return

    setError('')

    if (photos.length + files.length > (comparison ? 2 : 3)) {
      setError(comparison ? 'Choose exactly two photos: Before and After.' : 'Choose a maximum of 3 photos.')
      return
    }

    if (photos.reduce((sum, photo) => sum + photo.sizeBytes, 0) + files.reduce((sum, file) => sum + file.size, 0) > 10 * 1024 * 1024) {
      setError('Total photo size must not exceed 10 MB.')
      return
    }

    for (const file of files) {

      const problem = validateAssistantImage(file)

      if (problem) {
        setError(problem)
        return
      }
    }

    const current = ++sequence.current

    setLoading(true)

    try {

      const records = await Promise.all(
        files.map(async file => ({
          ...await readAssistantImage(file),
          name: file.name,
          sizeBytes: file.size,
        }))
      )

      if (current === sequence.current) {
        setPhotos(previous => [...previous, ...records])
      }

    } catch (problem) {

      if (current === sequence.current) {
        setError(problem.message || 'Could not read photos.')
      }

    } finally {

      if (current === sequence.current) {
        setLoading(false)
      }
    }
  }

  function analyze(event) {

    event.preventDefault()

    if (disabled || loading || !photos.length) return

    if (comparison && photos.length !== 2) {
      setError('Select exactly two photos in before/after order.')
      return
    }

    setError('')

    const prompts = {
      site: 'Analyze my worksite and suggest suitable equipment.',
      equipment: 'Help me identify the equipment in these photos.',
      damage: 'Compare these before and after equipment photos.',
      progress: 'Compare the earlier and later project photos.',
      problem: 'Review visible equipment issues in these photos.',
    }

    onAnalyze(
      description.trim() || prompts[mode],
      photos.map(photo => photo.image),
      mode,
      photos.map(photo => photo.dataUrl)
    )

    setPhotos([])
    setDescription('')
  }

  return (
    <details style={{
      margin: '8px',
      border: '1px solid #0f766e',
      borderRadius: 12,
      padding: 10,
    }}>

      <summary style={{
        cursor: 'pointer',
        fontWeight: 600,
      }}>
        AI Visual Studio
      </summary>

      <form onSubmit={analyze} style={{
        display: 'grid',
        gap: 10,
        marginTop: 12,
        maxHeight: 300,
        overflowY: 'auto',
      }}>

        <label>
          What would you like me to analyze?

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
          Tell me about your project or equipment

          <textarea
            rows={3}
            maxLength={1000}
            value={description}
            onChange={event => setDescription(event.target.value)}
            placeholder="Describe what you need help with..."
          />
        </label>

        {comparison && (
          <small>
            Choose the BEFORE photo first and AFTER photo second.
          </small>
        )}

        <label>
          {comparison ? 'Add Before and After photos' : 'Add up to 3 photos'}

          <input
            type="file"
            multiple
            accept={ASSISTANT_IMAGE_ACCEPT}
            disabled={disabled || loading}
            onChange={selectPhotos}
          />
        </label>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 8,
        }}>

          {photos.map((photo, index) => (
            <div key={index} style={{
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              padding: 5,
            }}>

              <img
                src={photo.dataUrl}
                alt={`Selected photo ${index + 1}`}
                style={{
                  width: '100%',
                  height: 90,
                  objectFit: 'cover',
                  borderRadius: 5,
                }}
              />

              <small>
                {comparison
                  ? index === 0
                    ? 'Before'
                    : index === 1
                      ? 'After'
                      : 'Extra photo'
                  : `Photo ${index + 1}`}
              </small>

              <button
                type="button"
                onClick={() => setPhotos(current =>
                  current.filter((_, i) => i !== index)
                )}
              >
                Remove
              </button>

            </div>
          ))}

        </div>

        {error && <p role="alert">{error}</p>}

        <button
          type="submit"
          disabled={disabled || loading || !photos.length || (comparison && photos.length !== 2)}
        >
          {loading ? 'Reading photos...' : 'Analyze with MECHVO AI'}
        </button>

        <small>
          Photos are sent to Gemini with your request.
          Avoid faces, addresses and private documents.
          Visual analysis cannot establish equipment safety.
        </small>

      </form>

    </details>
  )
}
