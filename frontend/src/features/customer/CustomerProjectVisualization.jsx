
import { useState } from 'react'

import { authenticatedRequest } from '../../api/auth.js'

import {
  ASSISTANT_IMAGE_ACCEPT,
  validateAssistantImage,
  readAssistantImage,
} from './equipmentAssistantImage.js'

export default function CustomerProjectVisualization({
  disabled,
}) {
  const [status, setStatus] = useState(null)
  const [photo, setPhoto] = useState(null)
  const [description, setDescription] = useState('')
  const [consent, setConsent] = useState(false)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function checkStatus() {
    setBusy(true)
    setError('')

    try {
      setStatus(await authenticatedRequest(
        '/customer-assistant/visualize/status'
      ))
    } catch (problem) {
      setError(problem.message || 'Service status unavailable.')
    } finally {
      setBusy(false)
    }
  }

  async function selectPhoto(event) {
    const file = event.target.files?.[0]

    event.target.value = ''

    if (!file) return

    setError('')
    setPhoto(null)
    setResult(null)
    setConsent(false)

    const problem = validateAssistantImage(file)

    if (problem) {
      setError(problem)
      return
    }

    setBusy(true)

    try {
      setPhoto(await readAssistantImage(file))
    } catch (failure) {
      setError(failure.message || 'Could not read the photo.')
    } finally {
      setBusy(false)
    }
  }

  async function generate(event) {
    event.preventDefault()

    if (
      busy ||
      disabled ||
      !status?.configured ||
      !photo ||
      !consent ||
      description.trim().length < 5
    ) return

    setBusy(true)
    setResult(null)
    setError('')

    try {
      const response = await authenticatedRequest(
        '/customer-assistant/visualize',
        {
          method: 'POST',
          body: JSON.stringify({
            image: photo.image,
            description: description.trim(),
            consent: true,
          }),
        }
      )

      if (
        !response.ai_generated ||
        !response.image?.data ||
        !['image/jpeg', 'image/png', 'image/webp']
          .includes(response.image.mime_type)
      ) {
        throw new Error('No valid generated image was returned.')
      }

      setResult(response)

    } catch (problem) {
      setError(problem.message || 'Image generation failed.')
    } finally {
      setBusy(false)
    }
  }

  const imageUrl = result
    ? `data:${result.image.mime_type};base64,${result.image.data}`
    : ''

  const extension = result?.image.mime_type === 'image/jpeg'
    ? 'jpg'
    : result?.image.mime_type === 'image/webp'
      ? 'webp'
      : 'png'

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
        AI Before & After Visualization
      </summary>

      <div style={{
        display: 'grid',
        gap: 10,
        marginTop: 12,
      }}>
        <p>
          Explore a visual concept of your outdoor project
          before renting equipment.
        </p>

        <button
          type="button"
          disabled={disabled || busy}
          onClick={checkStatus}
        >
          Check visualization service
        </button>

        {status && !status.configured && (
          <p role="status">
            Image generation requires configured paid Gemini
            model access. You can still use the Site Analyzer
            to get photo-based equipment recommendations.
          </p>
        )}

        {status?.configured && (
          <form
            onSubmit={generate}
            style={{ display: 'grid', gap: 10 }}
          >
            <label>
              Upload original site photo

              <input
                type="file"
                accept={ASSISTANT_IMAGE_ACCEPT}
                disabled={busy || disabled}
                onChange={selectPhoto}
              />
            </label>

            {photo && (
              <figure style={{ margin: 0 }}>
                <figcaption>Before - original photo</figcaption>

                <img
                  src={photo.dataUrl}
                  alt="Original uploaded worksite"
                  style={{
                    width: '100%',
                    borderRadius: 8,
                  }}
                />
              </figure>
            )}

            <label>
              Describe the planned result

              <textarea
                required
                minLength={5}
                maxLength={500}
                rows={3}
                disabled={busy || disabled}
                value={description}
                placeholder="Clear weeds and create a neat lawn..."
                onChange={event => {
                  setDescription(event.target.value)
                  setResult(null)
                }}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                }}
              />
            </label>

            <label style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
            }}>
              <input
                type="checkbox"
                checked={consent}
                disabled={busy || disabled}
                onChange={event => setConsent(event.target.checked)}
              />

              I have permission to use this photo and consent
              to sending it and my description to Google Gemini
              for paid image generation.
            </label>

            <button
              type="submit"
              disabled={
                busy ||
                disabled ||
                !photo ||
                !consent ||
                description.trim().length < 5
              }
            >
              Generate after concept
            </button>
          </form>
        )}

        {busy && (
          <p role="status">
            Processing request. Image generation may take a minute...
          </p>
        )}

        {error && <p role="alert">{error}</p>}

        {result && (
          <figure style={{ margin: 0 }}>
            <figcaption style={{ fontWeight: 700 }}>
              After - AI-generated concept
            </figcaption>

            <img
              src={imageUrl}
              alt="AI-generated conceptual future worksite"
              style={{
                width: '100%',
                borderRadius: 8,
              }}
            />

            <p>{result.disclaimer}</p>

            <a
              href={imageUrl}
              download={`mechvo-ai-concept.${extension}`}
            >
              Download concept image
            </a>
          </figure>
        )}
      </div>
    </details>
  )
}
