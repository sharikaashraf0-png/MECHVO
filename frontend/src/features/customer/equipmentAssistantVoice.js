export function getAssistantSpeechRecognitionConstructor(browserWindow = globalThis.window) {
  return browserWindow?.SpeechRecognition || browserWindow?.webkitSpeechRecognition || null
}

export function getAssistantSpeechErrorMessage(errorCode) {
  const messages = {
    'not-allowed': 'Microphone access was denied. Check your browser permissions and try again.',
    'service-not-allowed': 'The browser speech recognition service is blocked. Check browser settings or type your message instead.',
    'audio-capture': 'No microphone was found. You can type your message instead.',
    'no-speech': 'No speech was detected. Try again or type your message.',
    network: 'Voice typing is unavailable because your browser could not connect to its speech recognition service. Check your internet connection or try again later. You can still type and send your message.',
    'language-not-supported': 'Voice input is unavailable for this language. You can type your message instead.',
  }
  return messages[errorCode] || 'Voice input stopped unexpectedly. You can type your message instead.'
}

export function getAssistantSpeechStartErrorMessage(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') {
    return getAssistantSpeechErrorMessage('not-allowed')
  }
  if (error?.name === 'InvalidStateError') {
    return 'Voice input is already starting or listening. Stop it before trying again, or type your message instead.'
  }
  return 'Voice input could not start. Check microphone access and whether your browser speech service is available, or type your message instead.'
}

export function mergeAssistantTranscript(draft, transcript) {
  const existingText = String(draft || '').trimEnd()
  const recognizedText = String(transcript || '').trim()
  if (!recognizedText) return existingText
  return existingText ? `${existingText} ${recognizedText}` : recognizedText
}

export function createAssistantSpeechSession({
  browserWindow = globalThis.window,
  language = globalThis.navigator?.language,
  onTranscript = () => {},
  onStart = () => {},
  onEnd = () => {},
  onError = () => {},
} = {}) {
  const Recognition = getAssistantSpeechRecognitionConstructor(browserWindow)
  if (!Recognition) return null

  const recognition = new Recognition()
  recognition.lang = language || 'en-IN'
  recognition.continuous = false
  recognition.interimResults = false
  recognition.maxAlternatives = 1
  recognition.onstart = onStart
  recognition.onend = onEnd
  recognition.onerror = (event) => onError(getAssistantSpeechErrorMessage(event?.error))
  recognition.onresult = (event) => {
    const transcripts = []
    const firstResult = Number.isInteger(event?.resultIndex) ? event.resultIndex : 0
    for (let index = firstResult; index < (event?.results?.length || 0); index += 1) {
      const result = event.results[index]
      if (result?.isFinal && typeof result[0]?.transcript === 'string') {
        transcripts.push(result[0].transcript)
      }
    }
    const transcript = transcripts.join(' ').trim()
    if (transcript) onTranscript(transcript)
  }

  return {
    start: () => recognition.start(),
    stop: () => recognition.stop(),
    dispose: () => {
      recognition.onstart = null
      recognition.onend = null
      recognition.onerror = null
      recognition.onresult = null
      try { recognition.abort?.() } catch { /* Recognition may already have ended. */ }
    },
  }
}
