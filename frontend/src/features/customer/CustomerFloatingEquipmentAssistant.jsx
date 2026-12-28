import { useEffect, useRef, useState } from 'react'
import { CustomerAccountMenu, CustomerAccountResult } from './CustomerAccountIntelligence.jsx'
import CustomerProjectVisualization from './CustomerProjectVisualization.jsx'
import CustomerRentalWorkspace from './CustomerRentalWorkspace.jsx'
import CustomerWeatherPlanner from './CustomerWeatherPlanner.jsx'
import CustomerProjectEstimator from './CustomerProjectEstimator.jsx'
import CustomerDocumentAnalyzer from './CustomerDocumentAnalyzer.jsx'
import CustomerVisualAnalyzer from './CustomerVisualAnalyzer.jsx'
import CustomerRentalPlanner from './CustomerRentalPlanner.jsx'
import { sendCustomerAssistantMessage } from '../../api/customerAssistant.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import { getRentalListingImage } from '../../api/rentalListingImages.js'
import { formatRentalAmount } from './rentalListingPrice.js'
import { getRentalListingBookingHref, getRentalListingDetailsHref } from './bookingRequestUtils.js'
import {
  ASSISTANT_IMAGE_ACCEPT,
  ASSISTANT_IMAGE_CAPTURE,
  captureAssistantPhoto,
  getAssistantCameraErrorMessage,
  readAssistantImage,
  supportsAssistantCameraCapture,
  stopAssistantCameraStream,
  updateAssistantImageAttachment,
  validateAssistantImage,
} from './equipmentAssistantImage.js'
import {
  createAssistantSpeechSession,
  getAssistantSpeechStartErrorMessage,
  getAssistantSpeechRecognitionConstructor,
  mergeAssistantTranscript,
} from './equipmentAssistantVoice.js'
import {
  appendAssistantResponse,
  buildListingRecommendation,
  EQUIPMENT_ASSISTANT_SUGGESTIONS,
  EQUIPMENT_ASSISTANT_WELCOME_MESSAGE,
  getEquipmentAssistantPlaceholder,
  getAssistantHistory,
  shouldShowBrowseListings,
  toggleAssistantOpen,
} from './equipmentAssistant.js'
import './CustomerFloatingEquipmentAssistant.css'

let messageSequence = 0
function nextMessageId() {
  messageSequence += 1
  return `equipment-assistant-${messageSequence}`
}

function listingHref(listing, availabilityDates) {
  if (listing.can_book) {
    return getRentalListingBookingHref(listing.id, availabilityDates || {})
  }
  return getRentalListingDetailsHref(listing.id)
}

function RecommendationCard({ listing, estimate, availabilityDates }) {
  const recommendation = buildListingRecommendation(listing)
  const actionLabel = recommendation.canBook ? 'Book Equipment' : 'View Equipment'
  const checkedForDates = Boolean(availabilityDates?.startDate && availabilityDates?.endDate)
  const availabilityLabel = checkedForDates
    ? recommendation.canBook
      ? `${Number(listing.available_stock) || 0} available for selected dates`
      : listing.availability_state === 'price_pending'
        ? 'Availability cannot be confirmed until a price is set'
        : Number(listing.physical_stock) > 0
          ? 'No linked units verified for selected dates'
          : 'No linked physical units'
    : recommendation.canBook
      ? 'Select rental dates to check availability'
      : recommendation.availabilityLabel

  return (
    <article className="equipment-assistant-listing">
      <EquipmentImage
        className="equipment-assistant-listing-image"
        src={getRentalListingImage(listing)}
        alt={listing.name}
        loading="lazy"
      />
      <div className="equipment-assistant-listing-content">
        <p className="equipment-assistant-listing-category">
          {recommendation.category}{recommendation.equipmentSize ? ` · ${recommendation.equipmentSize}` : ''}
        </p>
        <h3>{recommendation.name}</h3>
        {typeof listing.description === 'string' && listing.description.trim() && <p className="equipment-assistant-listing-description">{listing.description}</p>}
        <p className="equipment-assistant-listing-price">{recommendation.dailyRateLabel}</p>
        <p className={`equipment-assistant-listing-availability${recommendation.canBook ? ' is-available' : ' is-enquiry'}`}>
          {availabilityLabel}
        </p>
        {estimate && <p className="equipment-assistant-listing-estimate">
          Estimated rental: {formatRentalAmount(estimate.total_amount)} for {estimate.rental_days} {estimate.rental_days === 1 ? 'day' : 'days'}
          <small>Rental only; delivery and other charges are not calculated here.</small>
        </p>}
        <a href={listingHref(listing, availabilityDates)}>{actionLabel}</a>
      </div>
    </article>
  )
}

function AvailabilityDateForm({ onCheck, isLoading }) {
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')

  function submitDates(event) {
    event.preventDefault()
    if (!startDate || !endDate || endDate <= startDate) {
      setError('Choose an end date after the start date.')
      return
    }
    setError('')
    onCheck({ startDate, endDate })
  }

  return (
    <form className="equipment-assistant-availability-form" onSubmit={submitDates}>
      <label>Start date<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required /></label>
      <label>End date<input type="date" value={endDate} min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} required /></label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={isLoading}>Check Dates</button>
    </form>
  )
}

function AssistantIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v2M5.6 7.2 4.2 5.8M18.4 7.2l1.4-1.4M4 12h16" />
      <rect x="4" y="8" width="16" height="12" rx="4" />
      <path d="M9 13h.01M15 13h.01M9 17h6" />
    </svg>
  )
}

export default function CustomerFloatingEquipmentAssistant() {
  const [isOpen, setIsOpen] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)
  const [activePane, setActivePane] = useState('chat')
  const [messages, setMessages] = useState([EQUIPMENT_ASSISTANT_WELCOME_MESSAGE])
  const [draft, setDraft] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [imageAttachment, setImageAttachment] = useState(null)
  const [imageError, setImageError] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const imageInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const cameraStreamRef = useRef(null)
  const cameraVideoRef = useRef(null)
  const cameraIntentRef = useRef('preview')
  const speechSessionRef = useRef(null)
  const messagesEndRef = useRef(null)
  const inputRef = useRef(null)
  const launcherRef = useRef(null)
  const requestSequenceRef = useRef(0)
  const panelWasOpenRef = useRef(false)

  useEffect(() => {
    if (!cameraOpen) return undefined
    let cancelled = false
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' } },
    }).then((stream) => {
      if (cancelled) {
        stopAssistantCameraStream(stream)
        return
      }
      cameraStreamRef.current = stream
      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = stream
        cameraVideoRef.current.play().catch(() => {
          if (!cancelled) setImageError('The camera preview could not start. Check browser permissions, or choose Upload photo.')
        })
      }
    }).catch((error) => {
      if (cancelled) return
      setImageError(getAssistantCameraErrorMessage(error))
      setCameraOpen(false)
    })
    return () => {
      cancelled = true
      stopAssistantCameraStream(cameraStreamRef.current)
      cameraStreamRef.current = null
    }
  }, [cameraOpen])

  useEffect(() => {
    if (!isOpen) {
      if (panelWasOpenRef.current) {
        try { speechSessionRef.current?.stop() } catch { /* Recognition may already have stopped. */ }
        speechSessionRef.current = null
        launcherRef.current?.focus()
        panelWasOpenRef.current = false
      }
      return undefined
    }
    panelWasOpenRef.current = true
    inputRef.current?.focus()
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [isOpen])

  useEffect(() => () => {
    try {
      const session = speechSessionRef.current
      if (session?.dispose) session.dispose()
      else session?.stop()
    } catch { /* Recognition may already have stopped. */ }
    stopAssistantCameraStream(cameraStreamRef.current)
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ block: 'end' })
  }, [isLoading, messages, activePane, isOpen])

  async function answerQuestion(question, history, options = {}) {
    const requestSequence = ++requestSequenceRef.current
    setIsLoading(true)
    try {
      const response = await sendCustomerAssistantMessage(question, history, {
        image: options.image,
        planner: options.planner,
        document: options.document,
        accountTopic: options.accountTopic,
        images: options.images,
        visionMode: options.visionMode,
        availabilityStartDate: options.availabilityDates?.startDate,
        availabilityEndDate: options.availabilityDates?.endDate,
      })
      if (typeof response?.reply !== 'string' || !response.reply.trim()) {
        throw new Error('The assistant returned an invalid response. Please try again.')
      }
      if (requestSequence !== requestSequenceRef.current) return
      const responseMessage = {
        id: nextMessageId(),
        role: 'assistant',
        text: response.reply,
        accountInsight: response.account_insight || null,
        includeInHistory: !options.document,
        listings: Array.isArray(response.recommendations) ? response.recommendations : [],
        pricingEstimates: Array.isArray(response.pricing_estimates) ? response.pricing_estimates : [],
        availabilityDates: response.availability_start_date && response.availability_end_date
          ? { startDate: response.availability_start_date, endDate: response.availability_end_date }
          : null,
        needsClarification: response.needs_clarification === true,
        needsAvailabilityDates: response.needs_availability_dates === true,
      }
      setMessages((current) => appendAssistantResponse(
        current,
        responseMessage,
      ))
    } catch (error) {
      if (requestSequence !== requestSequenceRef.current) return
      const errorMessage = {
        id: nextMessageId(),
        role: 'assistant',
        text: error.message || 'I couldn’t load rental listings right now. Please try again.',
        retryQuestion: error.message?.includes('sign-in session has expired') ? null : question,
        retryHistory: history,
        retryOptions: options,
        isError: true,
        includeInHistory: false,
      }
      setMessages((current) => appendAssistantResponse(current, errorMessage))
    } finally {
      if (requestSequence === requestSequenceRef.current) setIsLoading(false)
    }
  }

  async function submitQuestion(value = draft, options = {}) {
    let question = String(value || '').trim()
    const attachment = options.image ? null : imageAttachment
    const image = options.image || attachment?.image
    const imagePreview = options.imagePreview || attachment?.dataUrl
    if ((!question && !image) || isLoading) return
    setActivePane('chat')
    stopAssistantVoice()
    if (!question && image) {
      question = 'Please analyze this photo. If it shows a land, garden or worksite, describe the visible conditions and suggest suitable equipment from current MECHVO listings. If it shows equipment, help identify it when possible. Explain your recommendations in simple language and ask about my project requirements when needed.'
    }
    const history = getAssistantHistory(messages)
    const customerMessage = {
      id: nextMessageId(),
      role: 'customer',
      text: question,
      includeInHistory: !options.document,
      imagePreview,
      imagePreviews: options.imagePreviews,
    }
    setMessages((current) => [...current, customerMessage])
    setDraft('')
    setImageAttachment(null)
    setImageError('')
    await answerQuestion(question, history, {
      ...options,
      image,
      imagePreview,
    })
  }

  async function attachAssistantImage(file, action = 'preview') {
    if (!file) return
    const validationError = validateAssistantImage(file)
    if (validationError) {
      setImageError(validationError)
      return
    }
    setImageError('')
    try {
      const attachment = { fileName: file.name, ...(await readAssistantImage(file)) }
      setImageAttachment((current) => updateAssistantImageAttachment(current, action, attachment))
    } catch (error) {
      setImageError(error.message || 'The selected photo could not be read.')
    }
  }

  async function selectAssistantImage(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    await attachAssistantImage(file, imageAttachment ? 'retake' : 'preview')
  }

  function openAssistantCamera() {
    if (!supportsAssistantCameraCapture(navigator, window.isSecureContext)) {
      setImageError('Live camera capture is not supported here. Choose Upload photo to use your camera or select a saved photo.')
      cameraInputRef.current?.click()
      return
    }
    setImageError('')
    cameraIntentRef.current = imageAttachment ? 'retake' : 'preview'
    setCameraOpen(true)
  }

  async function takeAssistantCameraPhoto() {
    try {
      const photo = await captureAssistantPhoto(cameraVideoRef.current)
      setCameraOpen(false)
      await attachAssistantImage(photo, cameraIntentRef.current)
    } catch (error) {
      setImageError(error.message || 'The camera photo could not be captured. Please try again.')
    }
  }

  function closeAssistantCamera() {
    setCameraOpen(false)
    stopAssistantCameraStream(cameraStreamRef.current)
    cameraStreamRef.current = null
  }

  function stopAssistantVoice() {
    try { speechSessionRef.current?.stop() } catch { /* Recognition may already have stopped. */ }
    speechSessionRef.current = null
    setIsListening(false)
  }

  function toggleAssistantVoice() {
    if (isListening) {
      stopAssistantVoice()
      return
    }
    if (!getAssistantSpeechRecognitionConstructor(window)) {
      setVoiceError('Voice typing is not supported in this browser. You can type your message instead.')
      return
    }
    setVoiceError('')
    let speechSession
    speechSession = createAssistantSpeechSession({
      browserWindow: window,
      language: navigator.language,
      onTranscript: (transcript) => {
        setDraft((current) => mergeAssistantTranscript(current, transcript))
        inputRef.current?.focus()
      },
      onStart: () => setIsListening(true),
      onEnd: () => {
        if (speechSessionRef.current !== speechSession) return
        setIsListening(false)
        speechSessionRef.current = null
      },
      onError: (message) => {
        if (speechSessionRef.current !== speechSession) return
        setVoiceError(message)
        setIsListening(false)
        speechSessionRef.current = null
      },
    })
    if (!speechSession) {
      setVoiceError('Voice typing is not supported in this browser. You can type your message instead.')
      return
    }
    speechSessionRef.current = speechSession
    try {
      speechSession.start()
    } catch (error) {
      speechSessionRef.current = null
      setIsListening(false)
      setVoiceError(getAssistantSpeechStartErrorMessage(error))
    }
  }

  function clearConversation() {
    if (isLoading) return
    setActivePane('chat')
    stopAssistantVoice()
    setMessages([EQUIPMENT_ASSISTANT_WELCOME_MESSAGE])
    setDraft('')
    setImageAttachment(null)
    setImageError('')
  }

  function closeConversation() {
    setIsExpanded(false)
    setActivePane('chat')
    stopAssistantVoice()
    requestSequenceRef.current += 1
    setIsOpen(false)
    setIsLoading(false)
    setMessages([EQUIPMENT_ASSISTANT_WELCOME_MESSAGE])
    setDraft('')
    setImageAttachment(null)
    setImageError('')
  }

  function minimizePanel() {
    stopAssistantVoice()
    setIsOpen(false)
  }

  function togglePanel() {
    if (isOpen) launcherRef.current?.focus()
    setIsOpen(toggleAssistantOpen)
  }

  return (
    <div className="customer-equipment-assistant">
      {isOpen && (
        <section id="customer-equipment-assistant-panel" className={`equipment-assistant-panel${isExpanded ? " is-expanded" : ""}`} role="dialog" aria-modal="false" aria-labelledby="equipment-assistant-title">
          <header className="equipment-assistant-header">
            <div className="equipment-assistant-brand-icon"><AssistantIcon /></div>
            <div className="equipment-assistant-heading">
              <h2 id="equipment-assistant-title">MECHVO AI</h2>
              <p>Live MECHVO rental data · Gemini AI</p>
            </div>
            <div className="equipment-assistant-header-actions">
              <button type="button" onClick={clearConversation} disabled={isLoading} aria-label="Start a new conversation" title="Start a new conversation">New chat</button>
              <button
                type="button"
                className="equipment-assistant-expand"
                aria-label={isExpanded ? 'Restore assistant size' : 'Expand assistant'}
                aria-pressed={isExpanded}
                title={isExpanded ? 'Restore size' : 'Expand assistant'}
                onClick={() => setIsExpanded(value => !value)}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  {isExpanded ? 'close_fullscreen' : 'open_in_full'}
                </span>
              </button>
              <button type="button" className="equipment-assistant-minimize" onClick={minimizePanel} aria-label="Minimize MECHVO AI assistant" title="Minimize">−</button>
              <button type="button" className="equipment-assistant-close" onClick={closeConversation} aria-label="Close MECHVO AI assistant" title="Close">×</button>
            </div>
          </header>

          <nav className="equipment-assistant-pane-switch" aria-label="AI assistant view">
            <button
              type="button"
              aria-pressed={activePane === 'chat'}
              onClick={() => setActivePane('chat')}
            >
              Chat
            </button>

            <button
              type="button"
              aria-pressed={activePane === 'tools'}
              onClick={() => setActivePane('tools')}
            >
              AI Tools
            </button>
          </nav>

          <div hidden={activePane !== 'chat'} className="equipment-assistant-messages" aria-live="polite" aria-relevant="additions text">
            {messages.map((message) => (
              <article key={message.id} className={`equipment-assistant-message is-${message.role}${message.isError ? ' is-error' : ''}`}>
                <div className="equipment-assistant-bubble">
                  <p>{message.text}</p>
                  {message.imagePreview && <img className="equipment-assistant-user-image" src={message.imagePreview} alt="Uploaded project or worksite photo" />}
                  {message.imagePreviews?.map((preview, index) => (
                    <img
                      key={index}
                      className="equipment-assistant-user-image"
                      src={preview}
                      alt={`Analysis photo ${index + 1}`}
                    />
                  ))}
                  {message.showSuggestions && (
                    <div className="equipment-assistant-suggestions" aria-label="Example tasks">
                      {EQUIPMENT_ASSISTANT_SUGGESTIONS.map((suggestion) => (
                        <button type="button" key={suggestion} onClick={() => submitQuestion(suggestion)} disabled={isLoading}>
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}
                  {message.accountInsight && (
                    <CustomerAccountResult data={message.accountInsight} />
                  )}

                  {message.listings?.length > 0 && (
                    <div className="equipment-assistant-recommendations">
                      {message.listings.map((listing) => <RecommendationCard
                        key={listing.id}
                        listing={listing}
                        estimate={message.pricingEstimates?.find((item) => String(item.listing_id) === String(listing.id))}
                        availabilityDates={message.availabilityDates}
                      />)}
                    </div>
                  )}
                  {message.needsAvailabilityDates && <AvailabilityDateForm
                    isLoading={isLoading}
                    onCheck={(availabilityDates) => submitQuestion('Check availability', { availabilityDates })}
                  />}
                  {shouldShowBrowseListings(message) && (
                    <a className="equipment-assistant-browse" href="/customer/equipment">Browse all rental listings</a>
                  )}
                  {message.retryQuestion && (
                    <button className="equipment-assistant-retry" type="button" onClick={() => answerQuestion(message.retryQuestion, message.retryHistory || [], message.retryOptions || {})} disabled={isLoading}>
                      Try again
                    </button>
                  )}
                  {message.isError && message.text?.includes('sign-in session has expired') && (
                    <a className="equipment-assistant-retry" href="/login">Sign in again</a>
                  )}
                </div>
              </article>
            ))}
            {isLoading && <p className="equipment-assistant-loading" role="status">Getting an answer from MECHVO…</p>}
            <div ref={messagesEndRef} />
          </div>

          <section
            className="equipment-assistant-tool-pane"
            aria-label="AI project and rental tools"
            hidden={activePane !== 'tools'}
          >
          <CustomerAccountMenu
            disabled={isLoading || Boolean(imageAttachment)}
            onSelect={(topic, label) =>
              submitQuestion(label, { accountTopic: topic })
            }
          />

          <CustomerProjectVisualization
            disabled={isLoading || Boolean(imageAttachment)}
          />

          <CustomerRentalWorkspace
            disabled={isLoading || Boolean(imageAttachment)}
            onAsk={message => submitQuestion(message)}
          />

          <CustomerWeatherPlanner
            disabled={isLoading || Boolean(imageAttachment)}
            onAsk={message => submitQuestion(message)}
          />

          <CustomerProjectEstimator
            disabled={isLoading || Boolean(imageAttachment)}
            onAsk={message => submitQuestion(message)}
          />

          <CustomerDocumentAnalyzer
            disabled={isLoading || Boolean(imageAttachment)}
            onAnalyze={(message, document) =>
              submitQuestion(message, { document })
            }
          />

          <CustomerVisualAnalyzer
            disabled={isLoading || Boolean(imageAttachment)}
            onAnalyze={(message, images, visionMode, imagePreviews) =>
              submitQuestion(message, {
                images,
                visionMode,
                imagePreviews
              })
            }
          />

          <CustomerRentalPlanner
            disabled={isLoading || Boolean(imageAttachment)}
            onPlan={(message, planner, availabilityDates) =>
              submitQuestion(message, {
                planner,
                availabilityDates
              })
            }
          />

          </section>

          {imageAttachment && <div className="equipment-assistant-image-preview">
            <img src={imageAttachment.dataUrl} alt="Selected project photo preview" />
            <span>{imageAttachment.fileName}</span>
            <button type="button" onClick={openAssistantCamera} disabled={isLoading} aria-label="Retake photo">Retake</button>
            <button type="button" onClick={() => setImageAttachment((current) => updateAssistantImageAttachment(current, 'remove'))} disabled={isLoading} aria-label="Remove selected photo">Remove</button>
          </div>}
          {imageError && <p className="equipment-assistant-upload-error" role="alert">{imageError}</p>}
          {isListening && <p className="equipment-assistant-voice-status" role="status">Listening… speak now. Your words will appear in the message field.</p>}
          {voiceError && <p className="equipment-assistant-upload-error" role="alert">{voiceError}</p>}
          {cameraOpen && <div className="equipment-assistant-camera" role="dialog" aria-modal="true" aria-label="Take a photo">
            <video ref={cameraVideoRef} autoPlay playsInline muted aria-label="Live camera preview" />
            <div className="equipment-assistant-camera-actions">
              <button type="button" onClick={takeAssistantCameraPhoto}>Capture photo</button>
              <button type="button" onClick={closeAssistantCamera}>Cancel</button>
            </div>
          </div>}
          <form className="equipment-assistant-composer" onSubmit={(event) => { event.preventDefault(); submitQuestion() }}>
            <label className="sr-only" htmlFor="equipment-assistant-input">Ask MECHVO AI about equipment or your rental</label>
            <div className="equipment-assistant-composer-row">
              <input
                ref={inputRef}
                id="equipment-assistant-input"
                type="text"
                maxLength={2000}
                autoComplete="off"
                placeholder={getEquipmentAssistantPlaceholder(messages)}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                disabled={isLoading}
              />
              <button
                type="button"
                className={`equipment-assistant-microphone${isListening ? ' is-listening' : ''}`}
                onClick={toggleAssistantVoice}
                disabled={isLoading}
                aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                title={isListening ? 'Stop listening' : 'Speak your message'}
              >
                <span className="material-symbols-outlined" aria-hidden="true">{isListening ? 'stop_circle' : 'mic'}</span>
              </button>
              <button type="submit" disabled={(!draft.trim() && !imageAttachment) || isLoading} aria-label="Send message">
                <span className="material-symbols-outlined" aria-hidden="true">send</span>
              </button>
            </div>
            <div className="equipment-assistant-image-tools" aria-label="Photo controls">
              <button type="button" onClick={openAssistantCamera} disabled={isLoading} aria-label="Take a photo" title="Take a photo">
                <span className="material-symbols-outlined" aria-hidden="true">photo_camera</span>
                <span>Camera</span>
              </button>
              <label className="equipment-assistant-upload" htmlFor="equipment-assistant-image-input" title="Upload a project photo" aria-label="Upload a project photo">
                <span className="material-symbols-outlined" aria-hidden="true">add_photo_alternate</span>
                <span>Analyze site photo</span>
              </label>
            </div>
            <small style={{
              display: 'block',
              fontSize: '11px',
              padding: '4px 8px'
            }}>
              Photos are sent to Gemini for analysis.
              Avoid faces, addresses and private documents.
            </small>
            <input
              ref={imageInputRef}
              id="equipment-assistant-image-input"
              className="equipment-assistant-file-input"
              type="file"
              accept={ASSISTANT_IMAGE_ACCEPT}
              onChange={selectAssistantImage}
              disabled={isLoading}
              aria-label="Upload a JPG, PNG, or WEBP photo up to 5 MB"
            />
            <input
              ref={cameraInputRef}
              className="equipment-assistant-file-input"
              type="file"
              accept={ASSISTANT_IMAGE_ACCEPT}
              capture={ASSISTANT_IMAGE_CAPTURE}
              onChange={selectAssistantImage}
              disabled={isLoading}
              aria-label="Take a photo with your device camera"
            />
          </form>
        </section>
      )}

      <button
        ref={launcherRef}
        type="button"
        className={`equipment-assistant-launcher${isOpen ? ' is-open' : ''}`}
        aria-expanded={isOpen}
        aria-controls="customer-equipment-assistant-panel"
        aria-label={isOpen ? 'Close MECHVO AI assistant' : 'Open MECHVO AI assistant'}
        onClick={togglePanel}
      >
        {isOpen ? <span className="equipment-assistant-launcher-close" aria-hidden="true">×</span> : <AssistantIcon />}
        <span>MECHVO AI</span>
      </button>
    </div>
  )
}
