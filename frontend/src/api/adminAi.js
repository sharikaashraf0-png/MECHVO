import { authenticatedRequest, getAccessToken } from './auth.js'

const key = 'mechvo-admin-ai-thread-v1'
let listeners = new Set()
function initial() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(key) || 'null')
    if (saved && Array.isArray(saved.messages)) return { messages: saved.messages.slice(-20), busy: false, error: '', settings: saved.settings || {} }
  } catch { /* Storage is optional. */ }
  return { messages: [], busy: false, error: '', settings: {} }
}
let state = initial()
let generation = 0
let sequence = 0
function publish(next) {
  state = next
  try { window.sessionStorage.setItem(key, JSON.stringify({ messages: state.messages.slice(-20), settings: state.settings })) } catch { /* Keep in memory. */ }
  listeners.forEach((listener) => listener())
}
export function subscribeAI(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function getAIState() { return state }
export function clearAI() {
  generation += 1
  state = { messages: [], busy: false, error: '', settings: {} }
  try { window.sessionStorage.removeItem(key) } catch { /* Keep in memory. */ }
  listeners.forEach((listener) => listener())
}
window.addEventListener('mechvo-auth-changed', clearAI)
export function setAISettings(update) {
  publish({ ...state, settings: { ...state.settings, ...update } })
}
export async function askAI(message, options) {
  if (state.busy || (!message.trim() && !options.topic)) return
  const token = getAccessToken()
  if (!token) { clearAI(); publish({ ...state, error: 'Sign in again to continue.' }); return }
  const currentGeneration = generation
  const prior = [...state.messages].reverse().find((m) => m.result)
  const id = () => Date.now() + '-' + (++sequence)
  publish({ ...state, busy: true, error: '', messages: [...state.messages.slice(-18), { id: id(), role: 'user', text: message || options.topic }] })
  try {
    const result = await authenticatedRequest('/admin/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message, prior_topic: prior?.result.topic, ...options }),
    })
    if (generation !== currentGeneration || getAccessToken() !== token) return
    publish({ ...state, busy: false, messages: [...state.messages, { id: id(), role: 'assistant', result }] })
  } catch (error) {
    if (generation !== currentGeneration) return
    if (getAccessToken() !== token) { clearAI(); return }
    publish({ ...state, busy: false, error: error.message || 'MECHVO AI could not load the records.' })
  }
}

function csvCell(value) {
  const text = String(value ?? '')
  // Prevent spreadsheet formulas from executing when exported data is opened.
  const safe = /^[\s]*[=+@-]/.test(text) && typeof value !== 'number' ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}
function download(content, filename, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = filename
  document.body.appendChild(anchor); anchor.click(); anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function downloadAIReport(result) {
  const lines = [[result.title], [result.source], ['As of', result.as_of], [result.reply],
    ...result.cards.map((c) => [c.label, c.value, c.unit])]
  for (const t of result.tables) lines.push([], t.columns, ...t.rows)
  lines.push([], ['Limitations'], ...result.notes.map((n) => [n]))
  download('\uFEFF' + lines.map((line) => line.map(csvCell).join(',')).join('\r\n'), 'mechvo-ai-report.csv', 'text/csv;charset=utf-8')
}
export function downloadAIChat(messages) {
  const content = messages.map((m) => m.role === 'user' ? 'You: ' + m.text : 'MECHVO AI: ' + JSON.stringify(m.result, null, 2)).join('\n\n')
  download(content, 'mechvo-ai-chat.txt', 'text/plain;charset=utf-8')
}
