import assert from 'node:assert/strict'
import test from 'node:test'
import {
  appendAssistantResponse,
  buildListingRecommendation,
  EQUIPMENT_ASSISTANT_FOLLOW_UP_PLACEHOLDER,
  EQUIPMENT_ASSISTANT_OPENING_PLACEHOLDER,
  EQUIPMENT_ASSISTANT_WELCOME_MESSAGE,
  getAssistantHistory,
  getEquipmentAssistantPlaceholder,
  shouldShowBrowseListings,
  toggleAssistantOpen,
} from './equipmentAssistant.js'

test('conversation history includes chat messages and excludes the welcome message', () => {
  const history = getAssistantHistory([
    { id: 'welcome', role: 'assistant', text: 'Welcome', includeInHistory: false },
    { role: 'customer', text: 'I want to build a house.' },
    { role: 'assistant', text: 'What size is the foundation?' },
  ])
  assert.deepEqual(history, [
    { role: 'user', content: 'I want to build a house.' },
    { role: 'assistant', content: 'What size is the foundation?' },
  ])
})

test('a new conversation uses one friendly welcome and keeps the composer prompt conversational', () => {
  assert.match(EQUIPMENT_ASSISTANT_WELCOME_MESSAGE.text, /^Hello!/)
  assert.equal(EQUIPMENT_ASSISTANT_WELCOME_MESSAGE.showSuggestions, true)
  assert.equal(getEquipmentAssistantPlaceholder([EQUIPMENT_ASSISTANT_WELCOME_MESSAGE]), EQUIPMENT_ASSISTANT_OPENING_PLACEHOLDER)
  assert.equal(
    getEquipmentAssistantPlaceholder([EQUIPMENT_ASSISTANT_WELCOME_MESSAGE, { role: 'customer', text: 'I need a Stump grinder.' }]),
    EQUIPMENT_ASSISTANT_FOLLOW_UP_PLACEHOLDER,
  )
  assert.notEqual(EQUIPMENT_ASSISTANT_OPENING_PLACEHOLDER, EQUIPMENT_ASSISTANT_FOLLOW_UP_PLACEHOLDER)
})

test('conversation history is bounded and ignores blank or non-chat messages', () => {
  const messages = [
    { role: 'assistant', text: 'Loading listings…' },
    { role: 'system', text: 'Private prompt' },
    { role: 'customer', text: '   ' },
    ...Array.from({ length: 14 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'customer', text: `Message ${index}` })),
  ]
  assert.deepEqual(getAssistantHistory(messages, 4).map(({ content }) => content), [
    'Message 10', 'Message 11', 'Message 12', 'Message 13',
  ])
})

test('conversation history stays within the backend character limit', () => {
  const history = getAssistantHistory(Array.from({ length: 12 }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'customer',
    text: `${index}:${'x'.repeat(1_200)}`,
  })))
  assert.ok(history.length < 12)
  assert.ok(history.reduce((total, turn) => total + turn.content.length, 0) <= 12_000)
  assert.equal(history.at(-1).content.startsWith('11:'), true)
})

test('listing presentation uses actual INR prices and shows enquiry-only stock states', () => {
  const available = buildListingRecommendation({
    name: 'Road roller',
    category: 'Road Construction Equipment',
    equipment_size: 'Large',
    daily_rate: 12000,
    physical_stock: 2,
    available_stock: 1,
    can_book: true,
  })
  assert.equal(available.dailyRateLabel, '₹12,000 / day')
  assert.equal(available.availabilityLabel, '1 available')
  assert.equal(available.canBook, true)

  const unlinked = buildListingRecommendation({
    name: 'Asphalt paver',
    daily_rate: null,
    physical_stock: 0,
    available_stock: 0,
    can_book: false,
  })
  assert.equal(unlinked.dailyRateLabel, 'Price on Request')
  assert.equal(unlinked.availabilityLabel, 'Enquiry only · no linked physical units')
  assert.equal(unlinked.canBook, false)

  const unavailable = buildListingRecommendation({
    name: 'Motor grader',
    daily_rate: 20000,
    physical_stock: 1,
    available_stock: 0,
    can_book: false,
  })
  assert.equal(unavailable.availabilityLabel, 'Enquiry only · no linked units currently available')
})

test('floating assistant panel toggles between open and minimized/closed states', () => {
  assert.equal(toggleAssistantOpen(false), true)
  assert.equal(toggleAssistantOpen(true), false)
})

test('clarifying questions do not show a generic rental listing link', () => {
  assert.equal(shouldShowBrowseListings({ listings: [], needsClarification: true }), false)
  assert.equal(shouldShowBrowseListings({ listings: [] }), true)
})

test('task switch keeps the visible transcript and appends the new task response', () => {
  const currentCustomerMessage = { id: 'current', role: 'customer', text: 'I need to compact a road surface.' }
  const nextAssistantMessage = { id: 'next', role: 'assistant', text: 'Road compaction listings are available.', listings: [{ id: 4, name: 'Road roller' }] }
  const messages = [
    { id: 'stump-question', role: 'customer', text: 'I need to remove a stump.' },
    { id: 'stump-answer', role: 'assistant', text: 'A Stump grinder may suit this work.', listings: [{ id: 3, name: 'Stump grinder' }] },
    currentCustomerMessage,
  ]

  assert.deepEqual(appendAssistantResponse(messages, nextAssistantMessage), [
    messages[0], messages[1], currentCustomerMessage, nextAssistantMessage,
  ])
})

test('temporary assistant errors append a retry message without losing customer history', () => {
  const transcript = [
    { id: 'question-1', role: 'customer', text: 'I need road compaction.' },
    { id: 'answer-1', role: 'assistant', text: 'A Road roller is listed.', listings: [{ id: 9, name: 'Road roller' }] },
    { id: 'question-2', role: 'customer', text: 'It is a small residential road.' },
  ]
  const errorMessage = {
    id: 'error',
    role: 'assistant',
    text: 'Gemini is temporarily unavailable. Please try again shortly.',
    isError: true,
    includeInHistory: false,
  }
  const visibleMessages = appendAssistantResponse(transcript, errorMessage)

  assert.equal(visibleMessages.length, 4)
  assert.equal(visibleMessages[0].text, 'I need road compaction.')
  assert.equal(visibleMessages[2].text, 'It is a small residential road.')
  assert.equal(visibleMessages[3].isError, true)
  assert.deepEqual(getAssistantHistory(visibleMessages).map(({ content }) => content), [
    'I need road compaction.',
    'A Road roller is listed.',
    'It is a small residential road.',
  ])
})
