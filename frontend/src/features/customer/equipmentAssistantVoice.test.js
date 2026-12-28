import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createAssistantSpeechSession,
  getAssistantSpeechErrorMessage,
  getAssistantSpeechStartErrorMessage,
  getAssistantSpeechRecognitionConstructor,
  mergeAssistantTranscript,
} from './equipmentAssistantVoice.js'

test('speech recognition detects standard and WebKit browser implementations', () => {
  class StandardRecognition {}
  class WebkitRecognition {}
  assert.equal(getAssistantSpeechRecognitionConstructor({ SpeechRecognition: StandardRecognition }), StandardRecognition)
  assert.equal(getAssistantSpeechRecognitionConstructor({ webkitSpeechRecognition: WebkitRecognition }), WebkitRecognition)
  assert.equal(getAssistantSpeechRecognitionConstructor({}), null)
})

test('spoken final transcripts populate editable text without submitting a message', () => {
  let recognition
  let draft = 'I need'
  let submitted = false
  class FakeRecognition {
    constructor() { recognition = this }
    start() { this.started = true }
    stop() { this.stopped = true }
  }
  const session = createAssistantSpeechSession({
    browserWindow: { SpeechRecognition: FakeRecognition },
    language: 'en-IN',
    onTranscript: (transcript) => { draft = mergeAssistantTranscript(draft, transcript) },
  })

  session.start()
  recognition.onresult({
    resultIndex: 0,
    results: [Object.assign([{ transcript: 'a sod cutter' }], { isFinal: true })],
  })

  assert.equal(recognition.lang, 'en-IN')
  assert.equal(recognition.started, true)
  assert.equal(draft, 'I need a sod cutter')
  assert.equal(submitted, false)
  session.stop()
  assert.equal(recognition.stopped, true)
})

test('unsupported browsers, microphone denial, and unavailable speech services have honest fallbacks', () => {
  assert.equal(createAssistantSpeechSession({ browserWindow: {} }), null)
  assert.match(getAssistantSpeechErrorMessage('not-allowed'), /Microphone access was denied/)
  assert.match(getAssistantSpeechErrorMessage('service-not-allowed'), /service is blocked/)
  assert.match(getAssistantSpeechErrorMessage('service-not-allowed'), /type your message/)
  assert.match(getAssistantSpeechErrorMessage('audio-capture'), /No microphone was found/)
  assert.match(getAssistantSpeechErrorMessage('no-speech'), /No speech was detected/)
  assert.match(getAssistantSpeechErrorMessage('network'), /could not connect to its speech recognition service/)
  assert.match(getAssistantSpeechErrorMessage('network'), /Check your internet connection or try again later/)
  assert.match(getAssistantSpeechErrorMessage('network'), /still type and send/)
  assert.match(getAssistantSpeechStartErrorMessage({ name: 'NotAllowedError' }), /Microphone access was denied/)
  assert.match(getAssistantSpeechStartErrorMessage({ name: 'InvalidStateError' }), /already starting or listening/)
  assert.match(getAssistantSpeechErrorMessage('unexpected'), /type your message/)
})

test('recognition exposes listening events, network errors, and safe lifecycle disposal', () => {
  let recognition
  const events = []
  class FakeRecognition {
    constructor() { recognition = this }
    start() { this.onstart?.() }
    stop() { this.onend?.() }
    abort() { this.aborted = true }
  }
  const session = createAssistantSpeechSession({
    browserWindow: { webkitSpeechRecognition: FakeRecognition },
    onStart: () => events.push('start'),
    onEnd: () => events.push('end'),
    onError: (message) => events.push(message),
  })
  session.start()
  recognition.onerror({ error: 'network' })
  session.stop()
  assert.deepEqual(events, [
    'start',
    getAssistantSpeechErrorMessage('network'),
    'end',
  ])
  session.dispose()
  assert.equal(recognition.aborted, true)
  assert.equal(recognition.onresult, null)
})

test('microphone permission and browser service failures reach the UI error callback', () => {
  let recognition
  const errors = []
  class FakeRecognition {
    constructor() { recognition = this }
    start() { this.onstart?.() }
    stop() { this.onend?.() }
  }
  const session = createAssistantSpeechSession({
    browserWindow: { SpeechRecognition: FakeRecognition },
    onError: (message) => errors.push(message),
  })

  session.start()
  recognition.onerror({ error: 'not-allowed' })
  recognition.onerror({ error: 'network' })
  recognition.onerror({ error: 'service-not-allowed' })

  assert.match(errors[0], /Microphone access was denied/)
  assert.match(errors[1], /could not connect to its speech recognition service/)
  assert.match(errors[2], /service is blocked/)
  session.stop()
})

test('speech text can be edited or cleared before the customer submits it', () => {
  assert.equal(mergeAssistantTranscript('  ', 'Find a roller'), 'Find a roller')
  assert.equal(mergeAssistantTranscript('Find a roller  ', 'for my road'), 'Find a roller for my road')
  assert.equal(mergeAssistantTranscript('Keep this', ''), 'Keep this')
})
